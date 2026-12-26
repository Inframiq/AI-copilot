"""Per-user credit balance — the cost cap behind a paid plan.

`spend_credits(db, user_id, action)` runs before every model call. It
resolves (and lazily creates) the user's `subscriptions` row, rolls a paid
plan's credits over when its cycle has ended, then deducts the action's
cost or raises HTTP 402. Work that may turn out free (a cached analysis,
questions that already exist) spends first and `refund_credits` if no
model ran.

Safe under concurrency — two tabs, a double tap, a script firing requests
at once. Every change to the balance is one atomic UPDATE, never a read
then a write: a spend is `... SET credits = credits - cost WHERE credits >=
cost`, so Postgres itself refuses an overdraw however requests interleave.
The first-touch insert and the period refill are conditional the same way.
tests/test_credits_concurrency.py proves this against a real Postgres.
"""
import logging
from datetime import timedelta

from fastapi import HTTPException
from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Subscription, utcnow

logger = logging.getLogger("app")


# Credits charged per user-initiated action - every action that calls a
# model is metered (2026-10-09). One credit is worth ~$0.0083 on the old US$5 /
# 600-credit plan. Back to the prices from before 2026-12-07 with gpt-6-luna
# on every step (the user, 2026-12-09), measured that day at $0.10 / $0.50
# per 1M tokens (see app.core.ai_budget):
#   tailor     ~$0.010 for a 23-point résumé with a fresh JD read; the
#              first run for a company adds its web research, cached after.
#   analyze    ~$0.001.
#   questions  ~$0.003 a set.
# Every price below cleared its action's cost many times over on Luna. A
# trial on gpt-6.1-terra ($1 / $5 per 1M, ten times Luna, 2026-12-17) put a
# long tailor at ~$0.08, about what its 10 credits are worth; it ended
# 2026-12-19 and every step is back on gpt-6-luna (the user).
CREDIT_COSTS: dict[str, int] = {
    # 10 credits = $0.083.
    "tailor": 10,
    # A job outside the person's field (JD match under 30%): only skills and
    # the headline, or those plus new points they place themselves
    # (services/outside_field.py). Priced by the user, 2026-12-17.
    "tailor_basics": 3,
    "tailor_new_points": 10,
    # Three model calls: relevance filter, writer, compressor (light model).
    "generate_resume": 3,
    "cover_letter": 3,
    # Two calls: the main model writes up to 15 questions, then each one's
    # likely answer and first follow-up. Was 5 until 2026-12-26 (the user).
    "prep_questions": 10,
    # The likely answer to one follow-up, on request, with the next
    # follow-up.
    "followup_answer": 3,
    "rewrite_bullet": 1,
    # The Builder's "Write summary": one main-model call (a second only when
    # the first draft fails the checks), priced by the user (2026-11-23).
    "write_summary": 3,
    # The notes canvas: one light-model call that tidies what the user typed
    # into points for the profile's Miscellaneous section.
    "restructure_notes": 1,
    # Charged only when a model actually runs - a repeat analysis of the
    # same JD and résumé is served from cache, and pages re-run it on view.
    # Two main-model calls: reading the JD, then checking its terms against
    # the résumé.
    "analyze": 1,
    # Reading an uploaded PDF into résumé fields.
    "parse_resume": 1,
    # A whole résumé reworded with no job (services/resume_improve.py), its
    # ATS score before and after included. Priced by the user, 2026-12-22.
    "improve_resume": 10,
    # The ATS Checker. The one priced action that runs no model: the user's
    # decision (2026-12-14), on every plan (services/ats_access.py).
    "ats_check": 3,
}

# What each action is called in an out-of-credits message.
ACTION_LABELS: dict[str, str] = {
    "tailor": "Tailoring a résumé",
    "tailor_basics": "Updating skills and headline",
    "tailor_new_points": "Writing new points",
    "generate_resume": "Generating a résumé",
    "cover_letter": "A cover letter",
    "prep_questions": "Interview questions",
    "followup_answer": "A follow-up answer",
    "rewrite_bullet": "A rewrite",
    "write_summary": "Writing a summary",
    "restructure_notes": "Tidying your notes",
    "analyze": "Analyzing a job description",
    "parse_resume": "Reading an uploaded résumé",
    "ats_check": "An ATS check",
    "improve_resume": "Improving a résumé",
}

# Starting balance per plan. "free" is a ONE-TIME grant (current_period_end
# stays NULL -> never refills). Paid "premium" lasts 30 days and ends
# (provider "razorpay"); Premium set by hand refills every 30 days.
# Free was 50 until 2026-12-18 (the user); accounts made before keep the
# balance they had.
# Premium was 600 until 2026-12-26 (the user); accounts on it then got 400
# more (migration 077).
PLAN_CREDITS: dict[str, int] = {"free": 25, "premium": 1000}


def _all_in(base: int, fee_percent: int, gst_percent: int) -> int:
    """A price in the smallest unit (paise, cents) with the payment
    processing fee added, then GST on the whole (GST is due on everything
    the customer pays, the fee included). Each step rounds to the unit."""
    with_fee = base + (base * fee_percent + 50) // 100
    return with_fee + (with_fee * gst_percent + 50) // 100


# Premium, all-in, in the smallest unit: what checkout charges (pages show
# the base and say what is added; apps/web/lib/pricing.ts must agree - a
# test checks).
# India: Rs 399 + 2% processing (Rs 7.98) + 18% GST (Rs 73.26) = Rs 480.24
# (the user, 2026-12-20; was Rs 499 = Rs 600.60).
# Outside India: US$6.99 + 3% international processing (US$0.21) = US$7.20.
# What makes up the INR price: the base, the processing fee on it, and GST
# on both (app.core.invoicing prints each line).
PREMIUM_INR_BASE_PAISE = 39_900
PREMIUM_INR_FEE_PERCENT = 2
GST_PERCENT = 18
PREMIUM_INR_PAISE = _all_in(PREMIUM_INR_BASE_PAISE, PREMIUM_INR_FEE_PERCENT, GST_PERCENT)
PREMIUM_USD_BASE_CENTS = 699
# app.core.invoicing reads the fee percentages too.
PREMIUM_USD_FEE_PERCENT = 3
# No GST: a sale to a customer outside India is an export of services,
# zero-rated under a Letter of Undertaking (the user, 2026-12-18).
PREMIUM_USD_CENTS = _all_in(PREMIUM_USD_BASE_CENTS, PREMIUM_USD_FEE_PERCENT, 0)
# The struck-through price the plan cards and checkout show beside the price
# (the user, 2026-12-19: US$11.99 struck, US$6.99; 2026-12-20: Rs 499
# struck, Rs 399).
# Display only: nothing is ever charged at it, and invoices never print it.
PREMIUM_INR_WAS_PAISE = 49_900
PREMIUM_USD_WAS_CENTS = 1_199


def was_base(currency: str) -> int:
    """The struck-through price in *currency*, in the smallest unit."""
    return PREMIUM_USD_WAS_CENTS if currency == "USD" else PREMIUM_INR_WAS_PAISE


def inr_breakdown(base: int) -> dict[str, int]:
    """What an INR price is made of, for a base in paise: the base, the
    processing fee on it, GST on both, and the total - the same rounding
    as _all_in (checkout shows these lines; a coupon lowers the base)."""
    fee = (base * PREMIUM_INR_FEE_PERCENT + 50) // 100
    gst = ((base + fee) * GST_PERCENT + 50) // 100
    return {"base": base, "fee": fee, "gst": gst, "total": base + fee + gst}


def usd_breakdown(base: int) -> dict[str, int]:
    """The same for a US dollar price, in cents: the base, the processing
    fee on it, no GST, and the total."""
    fee = (base * PREMIUM_USD_FEE_PERCENT + 50) // 100
    return {"base": base, "fee": fee, "gst": 0, "total": base + fee}


def breakdown(base: int, currency: str) -> dict[str, int]:
    return usd_breakdown(base) if currency == "USD" else inr_breakdown(base)


def _covers(credits: int) -> list[str]:
    """What a credit allowance covers, per action on its own — worked out
    from CREDIT_COSTS so a price change can never leave the page wrong."""
    return [
        f"{credits // CREDIT_COSTS['tailor']} résumé tailoring runs",
        f"{credits // CREDIT_COSTS['cover_letter']} cover letters",
        f"{credits // CREDIT_COSTS['analyze']} job description analyses",
    ]


# Static catalog served by GET /plans and rendered by the pricing UI.
# Credit amounts come from PLAN_CREDITS above so there's one number to change.
# A feature ending in ":" is a section heading over the items after it
# (rendered without a tick), so each card reads in labelled sections.
PLANS: list[dict] = [
    {
        "id": "free",
        "name": "Free",
        "tagline": "Get started with résumé tailoring.",
        "price_usd": 0,
        "price_inr": 0,
        "period": None,
        "credits": PLAN_CREDITS["free"],
        "refills": False,
        "features": [
            "Includes:",
            "Résumé tailoring with an ATS match score",
            "Cover letters and bullet rewrites",
            "ATS score for any résumé",
            "Credits cover up to:",
            *_covers(PLAN_CREDITS["free"]),
        ],
    },
    {
        "id": "premium",
        "name": "Premium",
        "tagline": "For an active, ongoing job search.",
        # Prices as shown, before the processing fee and GST that checkout
        # adds (the user, 2026-12-11). Customers in India pay in rupees;
        # everyone else in US dollars.
        "price_usd": PREMIUM_USD_BASE_CENTS / 100,
        "price_inr": PREMIUM_INR_BASE_PAISE / 100,
        # Struck through beside the price; never charged.
        "was_usd": PREMIUM_USD_WAS_CENTS / 100,
        "was_inr": PREMIUM_INR_WAS_PAISE / 100,
        # One payment buys 30 days; it doesn't renew.
        "period": "30 days",
        "credits": PLAN_CREDITS["premium"],
        "refills": False,
        "features": [
            "Everything in Free, plus:",
            "Interview Center: questions for each job, with how to answer them",
            "Full ATS Checker report: what to fix and where",
            "30 days of Premium per payment",
            "No automatic renewal",
            "Priority support",
            "Credits cover up to:",
            *_covers(PLAN_CREDITS["premium"]),
        ],
    },
]

BILLING_PERIOD = timedelta(days=30)

# A subscription's status while a chargeback against one of its payments is
# open (app.core.billing.settle_dispute): every metered action is refused.
PAUSED = "paused"
PAUSED_DETAIL = "Paid features are paused while a payment dispute on this account is open."

# Every priced action is enforced: anything that calls a model is metered,
# and the ATS Checker.
ENFORCED_ACTIONS = set(CREDIT_COSTS)


def _out_of_credits(action: str, cost: int, remaining: int) -> HTTPException:
    label = ACTION_LABELS.get(action, action)
    unit = "credit" if cost == 1 else "credits"
    return HTTPException(
        status_code=402,
        detail=f"Out of credits: {label} costs {cost} {unit} and you have {remaining}.",
    )


async def _load(db: AsyncSession, user_id) -> Subscription | None:
    """The row as it is in the database now — never a stale copy from this
    session's identity map."""
    return (
        await db.execute(
            select(Subscription)
            .where(Subscription.user_id == user_id)
            .execution_options(populate_existing=True)
        )
    ).scalar_one_or_none()


async def resolve_subscription(db: AsyncSession, user_id, email: str | None = None) -> Subscription:
    """Return the user's subscription, creating a default free row on first
    touch and rolling a paid plan's credits over if its period has elapsed.

    The first-touch row's balance is the free grant for *email*: the full
    grant, or what that address had left when an earlier account of theirs
    was deleted (app.core.free_grant), so deleting and re-registering never
    hands out the free credits twice.

    The first-touch insert is ON CONFLICT DO NOTHING, so a new user's first
    requests arriving together make one row (it used to be two inserts and a
    crash). The refill applies only if the period it ends is still the
    current one, so a second refill — or a spend in between — is never
    overwritten with the full allotment again."""
    sub = await _load(db, user_id)
    if sub is None:
        now = utcnow()
        from app.core.free_grant import free_grant_for

        await db.execute(
            pg_insert(Subscription)
            .values(
                user_id=user_id,
                plan="free",
                status="active",
                credits_remaining=await free_grant_for(db, email, PLAN_CREDITS["free"]),
                credits_allotment=PLAN_CREDITS["free"],
                current_period_start=now,
                current_period_end=None,
            )
            .on_conflict_do_nothing(index_elements=[Subscription.user_id])
        )
        return await _load(db, user_id)

    if sub.current_period_end is not None and sub.provider == "razorpay":
        # A paid period doesn't renew (Terms, Refund policy): at its end the
        # account moves to Free and Premium's unused credits expire. The free
        # credits never used stay (kept_free; the user, 2026-12-22).
        # Conditional on the period it ends, like the refill below.
        now = utcnow()
        if now >= sub.current_period_end:
            kept = func.least(Subscription.free_credits, Subscription.credits_remaining)
            await db.execute(
                update(Subscription)
                .where(Subscription.user_id == user_id, Subscription.current_period_end == sub.current_period_end)
                .values(
                    plan="free",
                    credits_allotment=func.greatest(PLAN_CREDITS["free"], kept),
                    credits_remaining=kept,
                    free_credits=0,
                    current_period_start=now,
                    current_period_end=None,
                    last_change="premium_ended",
                    last_change_at=sub.current_period_end,
                )
                .execution_options(synchronize_session=False)
            )
            sub = await _load(db, user_id)
    elif sub.current_period_end is not None:
        # Premium set by hand (provider NULL) refills every 30 days, as it
        # always has (the user's choice, 2026-12-08).
        now = utcnow()
        if now >= sub.current_period_end:
            ended = sub.current_period_end
            start_at, end_at = sub.current_period_start, sub.current_period_end
            while end_at <= now:
                start_at, end_at = end_at, end_at + BILLING_PERIOD
            await db.execute(
                update(Subscription)
                .where(Subscription.user_id == user_id, Subscription.current_period_end == ended)
                .values(
                    current_period_start=start_at,
                    current_period_end=end_at,
                    credits_remaining=Subscription.credits_allotment,
                )
                .execution_options(synchronize_session=False)
            )
            sub = await _load(db, user_id)
    return sub


def kept_free(sub: Subscription) -> int:
    """The free credits on the account: all it has on Free, and on Premium
    those that stay when it ends. Premium's are used first."""
    if sub.plan == "free":
        return sub.credits_remaining
    return min(sub.free_credits or 0, sub.credits_remaining)


def _unmetered(action: str, cost: int) -> bool:
    """By action only, never by account: everyone pays the same credits."""
    return cost <= 0 or action not in ENFORCED_ACTIONS


async def spend_credits(db: AsyncSession, user_id, action: str, email: str | None = None) -> Subscription:
    """Deduct `action`'s cost from the user's balance, or raise 402.

    One conditional UPDATE: it only takes the credits if the subscription is
    active and the balance still covers the cost at that instant, so
    simultaneous requests can't both spend the same credits — the row lock
    makes the second wait, then re-check against the new balance.

    No deduction for un-metered actions (cost 0) or actions not in
    ENFORCED_ACTIONS — but the subscription row is still resolved/created
    so a first metered call always has a balance to read. `email` is only
    for that first row (app.core.free_grant); no account is exempt.

    The deduction is part of the caller's transaction: commit it before a
    long model call (and refund_credits if that fails), or the row stays
    locked — and the user's other paid requests wait — until it ends.
    """
    sub = await resolve_subscription(db, user_id, email)
    cost = CREDIT_COSTS.get(action, 0)
    if _unmetered(action, cost):
        return sub

    taken = (
        await db.execute(
            update(Subscription)
            .where(
                Subscription.user_id == user_id,
                Subscription.status == "active",
                Subscription.credits_remaining >= cost,
            )
            .values(credits_remaining=Subscription.credits_remaining - cost)
            .returning(Subscription.id)
            .execution_options(synchronize_session=False)
        )
    ).first()
    sub = await _load(db, user_id)
    if taken is None:
        if sub.status == PAUSED:
            raise HTTPException(status_code=402, detail=PAUSED_DETAIL)
        if sub.status != "active":
            raise HTTPException(status_code=402, detail="Your subscription is not active.")
        raise _out_of_credits(action, cost, sub.credits_remaining)
    return sub


async def refund_credits(db: AsyncSession, user_id, action: str) -> None:
    """Give back `action`'s cost when spend_credits charged it but nothing was
    delivered — the model call failed, or (for work that may be free) no
    model ran after all. One atomic UPDATE, so it can't erase a spend
    happening at the same moment. Capped at credits_allotment so repeated
    refunds can't drift a balance above the plan's actual grant.

    Every refund means the action delivered nothing, so the run it was for
    counts as failed in Admin's Analytics (whoever the account is)."""
    from app.core.usage import mark_run_failed

    await mark_run_failed(action)
    cost = CREDIT_COSTS.get(action, 0)
    if _unmetered(action, cost):
        return
    await db.execute(
        update(Subscription)
        .where(Subscription.user_id == user_id)
        .values(
            credits_remaining=func.least(
                Subscription.credits_remaining + cost, Subscription.credits_allotment
            )
        )
        .execution_options(synchronize_session=False)
    )


def has_premium(sub: Subscription) -> bool:
    """Running Premium: what opens the features that are Premium's alone.
    *sub* must come from resolve_subscription or spend_credits, which move
    an ended period back to Free."""
    return sub.plan == "premium" and sub.status == "active"


def subscription_public(sub: Subscription) -> dict:
    """Shape returned by GET /me/subscription."""
    return {
        "plan": sub.plan,
        "status": sub.status,
        "credits_remaining": sub.credits_remaining,
        "credits_allotment": sub.credits_allotment,
        "current_period_end": (
            sub.current_period_end.isoformat() if sub.current_period_end else None
        ),
        # Refills by itself only when set by hand; a paid period ends.
        "renews": sub.current_period_end is not None and sub.provider != "razorpay",
        "paid": sub.provider == "razorpay" and sub.current_period_end is not None,
        "costs": CREDIT_COSTS,
    }
