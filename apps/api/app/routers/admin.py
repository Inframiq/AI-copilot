import logging
import uuid
from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import func, select
from app.db.session import get_db, read_from_one_snapshot
from app.db.models import AdminLog, AiRun, AiUsageEvent, DuplicatePayment, Payment, Subscription, utcnow
from app.core.admin_log import india_day, log_action
from app.core.ai_budget import WEB_SEARCH_MODEL, price_of
from app.core import region
from app.core.billing import extend_premium
from app.core.security import require_admin
from app.core.credits import PLAN_CREDITS, BILLING_PERIOD, kept_free, resolve_subscription
from app.core.invoicing import IST
from app.core.supabase_admin import get_supabase_admin, extract_name, list_all_auth_users
from app.schemas.admin import AdminLogOut, AdminUserOut, PlanUpdateIn, PremiumExtendIn

router = APIRouter(prefix="/admin", tags=["admin"])
logger = logging.getLogger("app")


def _default_free_fields() -> dict:
    return {
        "plan": "free",
        "status": "active",
        "credits_remaining": PLAN_CREDITS["free"],
        "credits_allotment": PLAN_CREDITS["free"],
        "current_period_end": None,
        "paid": False,
    }


def _to_admin_user_out(auth_user, sub: Subscription | None) -> AdminUserOut:
    # A paid period that is over, on an account not opened since: its row
    # moves to Free the next time it is used (credits.resolve_subscription).
    ended = (
        sub is not None and sub.provider == "razorpay"
        and sub.current_period_end is not None and sub.current_period_end <= utcnow()
    )
    fields = (
        _default_free_fields() | {"status": sub.status, "credits_remaining": kept_free(sub)}
        if ended
        else {
            "plan": sub.plan,
            "status": sub.status,
            "credits_remaining": sub.credits_remaining,
            "credits_allotment": sub.credits_allotment,
            "current_period_end": sub.current_period_end,
            "paid": sub.plan == "premium" and sub.provider == "razorpay" and sub.current_period_end is not None,
        }
        if sub
        else _default_free_fields()
    )
    if ended:
        change, changed_at = "premium_ended", sub.current_period_end
    elif sub is not None and sub.last_change_at is not None:
        change, changed_at = sub.last_change, sub.last_change_at
    else:
        change, changed_at = "joined", auth_user.created_at
    return AdminUserOut(
        id=uuid.UUID(str(auth_user.id)),
        email=auth_user.email,
        name=extract_name(auth_user),
        created_at=auth_user.created_at,
        last_sign_in_at=auth_user.last_sign_in_at,
        last_change=change,
        last_change_at=changed_at,
        **fields,
    )


def _get_auth_user_or_404(user_id: uuid.UUID):
    try:
        return get_supabase_admin().auth.admin.get_user_by_id(str(user_id)).user
    except Exception:
        raise HTTPException(status_code=404, detail="User not found")


@router.get("/access", status_code=204)
async def admin_access(user=Depends(require_admin)):
    """204 for an admin, 403 for anyone else. The web server asks before
    it sends /admin, so nobody else sees the page or downloads its code."""
    return Response(status_code=204)


@router.get("/users", response_model=list[AdminUserOut])
async def list_users(user=Depends(require_admin), db: AsyncSession = Depends(get_db)):
    """Every Supabase auth user joined with their subscriptions row — users
    who've never hit a metered endpoint have no row yet, so they're shown
    with the free plan's defaults without creating one. The account that
    changed last comes first (the user, 2026-12-22); joining counts as a
    change, spending credits doesn't."""
    auth_users = list_all_auth_users()

    subs_result = await db.execute(select(Subscription))
    subs_by_user = {sub.user_id: sub for sub in subs_result.scalars().all()}

    users = [_to_admin_user_out(au, subs_by_user.get(uuid.UUID(str(au.id)))) for au in auth_users]
    return sorted(users, key=lambda u: u.last_change_at.timestamp() if u.last_change_at else 0, reverse=True)


# The newest this many, whole: the route takes no paging.
LOGS_SHOWN = 500


@router.get("/logs", response_model=list[AdminLogOut])
async def list_logs(user=Depends(require_admin), db: AsyncSession = Depends(get_db)):
    """What admins did, newest first (app.core.admin_log)."""
    rows = (
        await db.execute(select(AdminLog).order_by(AdminLog.created_at.desc()).limit(LOGS_SHOWN))
    ).scalars().all()
    accounts = {uuid.UUID(str(au.id)): au for au in list_all_auth_users()} if any(r.account_id for r in rows) else {}
    out = []
    for r in rows:
        au = accounts.get(r.account_id)
        out.append(AdminLogOut(
            id=r.id, created_at=r.created_at, admin_email=r.admin_email, action=r.action, detail=r.detail,
            account_id=r.account_id, account_name=extract_name(au) if au else None, account_email=au.email if au else None,
        ))
    return out


@router.patch("/users/{user_id}/plan", response_model=AdminUserOut)
async def update_user_plan(
    user_id: uuid.UUID,
    body: PlanUpdateIn,
    user=Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Manual plan override for emergencies — automatic upgrades/downgrades
    from billing go through a separate webhook (not built yet). Always
    grants the target plan's full credit allotment and resets billing
    status, same as a fresh subscription."""
    auth_user = _get_auth_user_or_404(user_id)
    sub = await resolve_subscription(db, user_id)
    credits_before = sub.credits_remaining
    # Kept through Premium given here; a move to Free grants them afresh.
    sub.free_credits = kept_free(sub) if body.plan == "premium" else 0
    sub.plan = body.plan
    sub.status = "active"
    sub.credits_allotment = PLAN_CREDITS[body.plan]
    sub.credits_remaining = PLAN_CREDITS[body.plan]
    if body.plan == "premium":
        sub.current_period_start = utcnow()
        sub.current_period_end = utcnow() + BILLING_PERIOD
    else:
        sub.current_period_end = None
    # Set by hand, not paid for: it refills like the hand-set Premium before
    # billing (app.core.credits), and no payment's refund can end it.
    sub.provider = None
    sub.provider_subscription_id = None
    sub.last_change = "premium_given" if body.plan == "premium" else "premium_removed"
    sub.last_change_at = utcnow()
    log_action(db, user, sub.last_change, user_id, f"Credits {credits_before} to {sub.credits_remaining}")
    await db.commit()

    return _to_admin_user_out(auth_user, sub)


@router.post("/users/{user_id}/credits/refresh", response_model=AdminUserOut)
async def refresh_user_credits(
    user_id: uuid.UUID, user=Depends(require_admin), db: AsyncSession = Depends(get_db)
):
    """Manually tops the user's credits back up to their plan's full
    allotment — for support emergencies, not a substitute for the billing
    refill that already happens automatically each cycle."""
    auth_user = _get_auth_user_or_404(user_id)
    sub = await resolve_subscription(db, user_id)
    credits_before = sub.credits_remaining
    sub.credits_remaining = sub.credits_allotment
    sub.last_change, sub.last_change_at = "credits_refilled", utcnow()
    log_action(db, user, "credits_refilled", user_id, f"Credits {credits_before} to {sub.credits_remaining}")
    await db.commit()

    return _to_admin_user_out(auth_user, sub)


@router.post("/users/{user_id}/premium/extend", response_model=AdminUserOut)
async def extend_user_premium(
    user_id: uuid.UUID,
    body: PremiumExtendIn,
    user=Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Days added to a paid Premium for time lost to an outage (Terms,
    Section 1). Credits and the payment behind it are not touched."""
    auth_user = _get_auth_user_or_404(user_id)
    added = await extend_premium(db, user_id, body.days, body.current_period_end)
    sub = (
        await db.execute(
            select(Subscription).where(Subscription.user_id == user_id).execution_options(populate_existing=True)
        )
    ).scalar_one_or_none()
    if not added:
        if sub is None or sub.plan != "premium" or sub.provider != "razorpay" or sub.current_period_end is None:
            detail = "This account has no paid Premium to extend."
        elif sub.current_period_end <= utcnow():
            detail = "This Premium period has ended, so it can't be extended."
        else:
            detail = "The end date changed since this page loaded. Check it before adding days."
        raise HTTPException(status_code=409, detail=detail)
    log_action(
        db, user, "premium_extended", user_id,
        f"{body.days} {'day' if body.days == 1 else 'days'}, now ends {india_day(sub.current_period_end)}",
    )
    await db.commit()
    logger.info("premium_extended user_id=%s days=%s by=%s", user_id, body.days, user["sub"])
    return _to_admin_user_out(auth_user, sub)


# ── the LUT behind dollar checkout (app.core.region.lut_alert) ──────────────

class LutAlertOut(BaseModel):
    # None, "warning" (the LUT's last 30 days) or "error" (dollar checkout
    # switched on but closed).
    level: str | None = None
    message: str | None = None


@router.get("/lut-alert", response_model=LutAlertOut)
async def lut_alert(user=Depends(require_admin)):
    alert = region.lut_alert()
    return LutAlertOut(level=alert[0], message=alert[1]) if alert else LutAlertOut()


# ── second payments on an order already paid (app.core.billing.note_duplicate)

class DuplicatePaymentOut(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    email: str | None
    order_id: str
    payment_id: str
    amount: int
    currency: str
    mode: str
    detected_at: datetime
    refunded_amount: int
    resolved_at: datetime | None
    resolution_note: str | None
    # "duplicate" or "indian_card" (a card issued in India paid a dollar order).
    reason: str = "duplicate"


class DuplicatePaymentUpdate(BaseModel):
    resolved: bool
    note: str | None = Field(default=None, max_length=2000)


async def _duplicate_out(db: AsyncSession, dup: DuplicatePayment) -> DuplicatePaymentOut:
    email = (
        await db.execute(select(Payment.billing_email).where(Payment.id == dup.order_row_id))
    ).scalar_one_or_none()
    return DuplicatePaymentOut(
        id=dup.id, user_id=dup.user_id, email=email, order_id=dup.order_id, payment_id=dup.payment_id,
        amount=dup.amount, currency=dup.currency, mode=dup.mode, detected_at=dup.detected_at,
        refunded_amount=dup.refunded_amount, resolved_at=dup.resolved_at, resolution_note=dup.resolution_note,
        reason=dup.reason or "duplicate",
    )



@router.get("/duplicate-payments", response_model=list[DuplicatePaymentOut])
async def list_duplicate_payments(user=Depends(require_admin), db: AsyncSession = Depends(get_db)):
    """Customers charged twice for one order: open ones first, newest first.
    Each is refunded from the Razorpay Dashboard; a full refund closes it."""
    rows = (
        await db.execute(
            select(DuplicatePayment).order_by(
                DuplicatePayment.resolved_at.is_not(None), DuplicatePayment.detected_at.desc()
            )
        )
    ).scalars().all()
    return [await _duplicate_out(db, dup) for dup in rows]


@router.patch("/duplicate-payments/{duplicate_id}", response_model=DuplicatePaymentOut)
async def update_duplicate_payment(
    duplicate_id: uuid.UUID, body: DuplicatePaymentUpdate,
    user=Depends(require_admin), db: AsyncSession = Depends(get_db),
):
    """Close one by hand (refunded some other way, or not a double charge
    after all), with a note kept as the record; or reopen it."""
    dup = await db.get(DuplicatePayment, duplicate_id)
    if dup is None:
        raise HTTPException(status_code=404, detail="Not found.")
    dup.resolved_at = utcnow() if body.resolved else None
    dup.resolution_note = (body.note or "").strip() or None
    log_action(db, user, "refund_closed" if body.resolved else "refund_reopened", dup.user_id, f"Payment {dup.payment_id}")
    await db.commit()
    await db.refresh(dup)
    return await _duplicate_out(db, dup)


# ── Analytics: how many AI results were made, and what they used ─────────
# Two records. ai_runs (from 2026-12-09) has one row per AI action: delivered
# or failed, and nobody's name. ai_usage_events (from 2026-09-03) has one row
# per model call, with its model, tokens and account: every token and dollar
# here comes from it, priced as it is read, so the totals, the models, the
# accounts and the days always add up to the same figure (the user,
# 2026-12-17: input and output tokens, cost, per model and per account).
# Its rows are deleted with the account they belong to.
# Days are India's calendar (a fixed +05:30, no daylight saving: needs no
# time zone database).
_IST_OFFSET = timedelta(hours=5, minutes=30)


class AnalyticsUse(BaseModel):
    """What model calls used. Output includes the model's reasoning, as it is
    billed. Cost is USD at list prices, web searches included."""
    calls: int = 0
    input_tokens: int = 0
    output_tokens: int = 0
    cost_usd: float = 0

    def add(self, model: str, calls: int, tokens_in: int, tokens_out: int) -> None:
        self.cost_usd += price_of(model, tokens_in, tokens_out)
        self.calls += calls
        # A web search's row holds the number of searches where a model's
        # holds tokens (ai_budget.WEB_SEARCH_MODEL): money, but no tokens.
        if model != WEB_SEARCH_MODEL:
            self.input_tokens += tokens_in
            self.output_tokens += tokens_out


class AnalyticsActionOut(AnalyticsUse):
    action: str
    delivered: int = 0
    failed: int = 0


class AnalyticsDayOut(BaseModel):
    day: str  # YYYY-MM-DD, India time
    action: str
    delivered: int
    failed: int


class AnalyticsDayUseOut(AnalyticsUse):
    day: str


class AnalyticsModelOut(AnalyticsUse):
    model: str
    searches: int = 0  # web searches, for the web-search row alone


class AnalyticsUserOut(AnalyticsUse):
    user_id: uuid.UUID


class AnalyticsOut(BaseModel):
    days: int  # 0 = everything on record, or the period was given another way
    since: str | None  # first day with a run counted, India time
    usage_since: str | None  # first day with tokens on record, India time
    total: AnalyticsUse
    actions: list[AnalyticsActionOut]
    by_day: list[AnalyticsDayOut]
    usage_by_day: list[AnalyticsDayUseOut]
    by_model: list[AnalyticsModelOut]
    by_user: list[AnalyticsUserOut]


def _period(days: int, hours: int | None, start: date | None, end: date | None) -> tuple[datetime | None, datetime | None]:
    """The moments a request covers: from the first, up to but not including
    the second. None is open."""
    now = datetime.now(IST)
    if (start is None) != (end is None):
        raise HTTPException(status_code=422, detail="Give both a first and a last day.")
    if start is not None and end is not None:
        if start > end:
            raise HTTPException(status_code=422, detail="The first day is after the last day.")
        first, until = (datetime(d.year, d.month, d.day, tzinfo=IST) for d in (start, end + timedelta(days=1)))
        return first, until
    if hours is not None:
        return now - timedelta(hours=hours), None
    if days:
        # Midnight in India `days - 1` days ago: days=1 is today alone.
        return now.replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=days - 1), None
    return None, None


@router.get("/analytics", response_model=AnalyticsOut)
async def analytics(
    days: int = Query(30, ge=0, le=3660),
    hours: int | None = Query(None, ge=1, le=72),
    start: date | None = Query(None, ge=date(2026, 1, 1), le=date(2100, 1, 1)),
    end: date | None = Query(None, ge=date(2026, 1, 1), le=date(2100, 1, 1)),
    user=Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """AI runs per action - delivered, and failed (refunded: the model was
    paid for, nothing was delivered) - and the tokens and money they used,
    per action, day, model and account.

    The period is `start` to `end` (India days, both included) when given,
    else the last `hours` hours to the minute, else the last `days` days
    counting today, or everything with days=0."""
    first, until = _period(days, hours, start, end)

    def within(column):
        return [c for c in (
            column >= first if first is not None else None,
            column < until if until is not None else None,
        ) if c is not None]

    run_day = func.to_char(func.timezone(_IST_OFFSET, AiRun.created_at), "YYYY-MM-DD")
    use_day = func.to_char(func.timezone(_IST_OFFSET, AiUsageEvent.created_at), "YYYY-MM-DD")
    tokens = (func.count(), func.sum(AiUsageEvent.input_tokens), func.sum(AiUsageEvent.output_tokens))

    await read_from_one_snapshot(db)
    runs = (
        await db.execute(
            select(
                run_day, AiRun.action,
                func.count().filter(AiRun.outcome == "delivered"),
                func.count().filter(AiRun.outcome == "failed"),
            )
            .where(*within(AiRun.created_at))
            .group_by(run_day, AiRun.action).order_by(run_day.desc(), AiRun.action)
        )
    ).all()
    used = (
        await db.execute(
            select(use_day, AiUsageEvent.action, AiUsageEvent.model, *tokens)
            .where(*within(AiUsageEvent.created_at))
            .group_by(use_day, AiUsageEvent.action, AiUsageEvent.model)
        )
    ).all()
    used_by_user = (
        await db.execute(
            select(AiUsageEvent.user_id, AiUsageEvent.model, *tokens)
            .where(*within(AiUsageEvent.created_at))
            .group_by(AiUsageEvent.user_id, AiUsageEvent.model)
        )
    ).all()
    since = (await db.execute(select(func.min(run_day)))).scalar_one_or_none()
    usage_since = (await db.execute(select(func.min(use_day)))).scalar_one_or_none()

    actions: dict[str, AnalyticsActionOut] = {}
    for _, action, delivered, failed in runs:
        row = actions.setdefault(action, AnalyticsActionOut(action=action))
        row.delivered += delivered
        row.failed += failed

    total = AnalyticsUse()
    use_days: dict[str, AnalyticsDayUseOut] = {}
    models: dict[str, AnalyticsModelOut] = {}
    for day, action, model, calls, tokens_in, tokens_out in used:
        by_model = models.setdefault(model, AnalyticsModelOut(model=model))
        for row in (
            total,
            actions.setdefault(action, AnalyticsActionOut(action=action)),
            use_days.setdefault(day, AnalyticsDayUseOut(day=day)),
            by_model,
        ):
            row.add(model, calls, tokens_in, tokens_out)
        if model == WEB_SEARCH_MODEL:
            by_model.searches += tokens_in

    users: dict[uuid.UUID, AnalyticsUserOut] = {}
    for user_id, model, calls, tokens_in, tokens_out in used_by_user:
        users.setdefault(user_id, AnalyticsUserOut(user_id=user_id)).add(model, calls, tokens_in, tokens_out)

    return AnalyticsOut(
        days=0 if start or hours else days,
        since=since,
        usage_since=usage_since,
        total=total,
        actions=sorted(actions.values(), key=lambda a: (-a.delivered, a.action)),
        by_day=[AnalyticsDayOut(day=d, action=a, delivered=n, failed=f) for d, a, n, f in runs],
        usage_by_day=sorted(use_days.values(), key=lambda d: d.day, reverse=True),
        by_model=sorted(models.values(), key=lambda m: (-m.cost_usd, m.model)),
        by_user=sorted(users.values(), key=lambda u: (-u.cost_usd, str(u.user_id))),
    )
