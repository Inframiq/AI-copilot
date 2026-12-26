"""Premium for a payment - the one place a payment changes a plan.

A payment adds Premium only when Razorpay itself says it was captured, for
this order, for exactly the amount and currency this server asked for
(settle). Whatever path reports it first - the checkout's handler through
POST /billing/verify, a webhook, or a status poll - the grant happens once:
one conditional UPDATE sets granted_at only where it is still NULL, and only
the request that wins it touches the subscription. All of it is one
transaction.

A payment adds to what the account has (the user, 2026-12-08): its
PLAN_CREDITS["premium"] go on top of the credits left - Free's included -
and its 30 days go on top of the Premium still to run, so renewing early
loses nothing. Premium starts at the payment when none is running. It
doesn't renew; at the end app.core.credits.resolve_subscription moves the
account to Free and Premium's unused credits expire. Premium's credits are
used first, and the free ones never used stay (the user, 2026-12-22;
Subscription.free_credits). A full refund takes back what that payment
added (revoke_for_refund).

Both are single UPDATEs computed by Postgres from the row as it stands, so
a credit being spent at the same moment is never overwritten.

Nobody in India pays in dollars (the user, 2026-12-18). Location picks the
currency (app.core.region), and a dollar payment must also come from a
card issued outside India (Razorpay's `international`). One that doesn't
is never captured, so the bank releases the hold; if Razorpay captured it
anyway, it waits on Admin for a refund like a double payment. Either way
it adds nothing, and nothing here moves money.
"""
from __future__ import annotations

import logging
import uuid
from datetime import datetime, timedelta

from sqlalchemy import and_, case, exists, func, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import invoicing, region
from app.core.config import settings
from app.core.credits import BILLING_PERIOD, PAUSED, PLAN_CREDITS, resolve_subscription
from app.db.models import DuplicatePayment, Payment, Subscription, utcnow
from app.services import razorpay

logger = logging.getLogger("app")

PAID = "paid"
# A dollar order a card issued in India tried to pay (refuse_indian_card).
INDIAN_CARD = "indian_card"


def _indian_card_on_dollars(row: Payment, rp: dict) -> bool:
    """A dollar payment not from a card issued abroad. Anything but an
    explicit True counts as India: a missing flag never sells in dollars."""
    return row.currency == "USD" and rp.get("international") is not True


def _inr_value(row: Payment, rp: dict) -> int | None:
    """The rupees Razorpay converted a foreign-currency payment at."""
    value = rp.get("base_amount")
    if row.currency != "INR" and rp.get("base_currency") == "INR" and isinstance(value, int) and value > 0:
        return value
    return None


def test_purchase_allowed(email: str | None) -> bool:
    """Whether a TEST-mode payment may add Premium for this sign-in email.

    A test payment moves no money (Razorpay's test card always succeeds),
    so on a server running test keys it would hand out real Premium for
    nothing. Only the addresses in RAZORPAY_TEST_BUYERS may, which is how
    checkout is tried out before going live; empty, nobody may."""
    allowed = {e.strip().lower() for e in settings.razorpay_test_buyers.split(",") if e.strip()}
    return "*" in allowed or (bool(email) and email.strip().lower() in allowed)


def _matches(row: Payment, rp: dict) -> bool:
    """Razorpay's payment is for this order, this amount and currency."""
    return (
        rp.get("order_id") == row.order_id
        and rp.get("amount") == row.amount
        and rp.get("currency") == row.currency
    )


async def grant_premium(db: AsyncSession, row: Payment, payment_id: str, inr_value: int | None = None) -> bool:
    """Premium for *row*, once. True if this call granted it. Commits."""
    now = utcnow()
    added = PLAN_CREDITS["premium"]
    won = (
        await db.execute(
            update(Payment)
            .where(Payment.id == row.id, Payment.granted_at.is_(None))
            .values(
                status=PAID, payment_id=payment_id, granted_at=now, updated_at=now, inr_value=inr_value,
                credits=added,
            )
            .returning(Payment.id)
            .execution_options(synchronize_session=False)
        )
    ).first()
    if won is None:
        await db.rollback()
        return False
    # Ends a period that is over first (paid Premium to Free, its credits
    # gone), so nothing expired is carried.
    await resolve_subscription(db, row.user_id)
    running = (Subscription.plan == "premium") & (Subscription.current_period_end > func.now())
    await db.execute(
        update(Subscription)
        .where(Subscription.user_id == row.user_id)
        .values(
            plan="premium",
            # A payment never lifts a pause for an open chargeback.
            status=case((Subscription.status == PAUSED, PAUSED), else_="active"),
            credits_remaining=Subscription.credits_remaining + added,
            credits_allotment=Subscription.credits_remaining + added,
            free_credits=case(
                (Subscription.plan == "free", Subscription.credits_remaining),
                else_=func.least(Subscription.free_credits, Subscription.credits_remaining),
            ),
            current_period_start=case((running, Subscription.current_period_start), else_=now),
            current_period_end=case(
                (running, Subscription.current_period_end + BILLING_PERIOD), else_=now + BILLING_PERIOD
            ),
            provider="razorpay",
            provider_subscription_id=payment_id,
            last_change=case((running & (Subscription.provider == "razorpay"), "premium_renewed"), else_="premium_bought"),
            last_change_at=now,
        )
        .execution_options(synchronize_session=False)
    )
    await db.commit()
    logger.info("premium_granted user_id=%s payment=%s", row.user_id, row.id)
    return True


async def settle(db: AsyncSession, row: Payment, rp: dict) -> str:
    """Act on Razorpay's own record of a payment for *row*: grant Premium
    if it is captured and matches. Returns the row's status afterwards:
    "paid", "created" (not captured yet) or "failed".

    An order whose Premium is already added is never captured or granted
    again: another captured payment on it is recorded (note_duplicate)."""
    if row.granted_at is not None:
        await note_duplicate(db, row, rp)
        return row.status
    if row.mode != "live" and not test_purchase_allowed(row.billing_email):
        # No real money was paid: nothing is added, whoever reports it.
        logger.warning("test_payment_not_granted payment=%s", row.id)
        return row.status
    if not _matches(row, rp) or not razorpay.PAYMENT_ID.match(str(rp.get("id", ""))):
        logger.warning("payment_mismatch payment=%s", row.id)
        return row.status
    status = rp.get("status")
    if status in ("authorized", "captured") and _indian_card_on_dollars(row, rp):
        # Checked before capturing: an authorized one is never taken.
        await refuse_indian_card(db, row, rp)
        return row.status
    if status == "authorized" and invoicing.is_export(row.currency) and not region.lut_covers(region.today_ist()):
        # A dollar sale is an export only under a LUT that covers the day
        # it is taken (an order made just before the LUT's last day ended,
        # paid after): never captured, so the bank releases the hold.
        logger.error("dollar_payment_without_lut payment=%s", row.id)
        return row.status
    if status == "authorized":
        # Auto-capture is the Dashboard setting to use; without it, capture
        # here for exactly the order's amount, then read the result.
        try:
            rp = await razorpay.capture_payment(rp["id"], row.amount, row.currency)
        except razorpay.RazorpayError:
            logger.warning("capture_failed payment=%s", row.id)
            return row.status
        if not _matches(row, rp):
            return row.status
        status = rp.get("status")
    if status == "captured":
        if await grant_premium(db, row, rp["id"], _inr_value(row, rp)):
            # The tax invoice, once Premium is safely granted; a failure
            # there never undoes the grant (the next listing issues it).
            await invoicing.settle_documents(db, row.id)
        else:
            # Another report got there first. If it was another payment,
            # this one was taken as well.
            await db.refresh(row)
            await note_duplicate(db, row, rp)
        await db.refresh(row)
        return row.status
    if status == "failed":
        await mark_failed(db, row)
    return row.status


async def refuse_indian_card(db: AsyncSession, row: Payment, rp: dict) -> None:
    """A card issued in India paid *row*'s dollar order: nothing is added.
    Authorized only, it is left uncaptured and Razorpay returns it on its
    own. Captured (auto-capture on in the Dashboard), it is recorded for
    the owner to refund from the Razorpay Dashboard, once per payment. The
    order is marked so the customer is told to pay in rupees; a card from
    abroad can still pay it while Razorpay keeps it open. Commits."""
    pid = str(rp.get("id", ""))
    if rp.get("status") == "captured":
        added = (
            await db.execute(
                pg_insert(DuplicatePayment)
                .values(
                    id=uuid.uuid4(), order_row_id=row.id, user_id=row.user_id, order_id=row.order_id,
                    payment_id=pid, amount=row.amount, currency=row.currency, mode=row.mode,
                    detected_at=utcnow(), reason=INDIAN_CARD,
                )
                .on_conflict_do_nothing(index_elements=[DuplicatePayment.payment_id])
                .returning(DuplicatePayment.id)
            )
        ).first()
        if added is not None:
            logger.error(
                "indian_card_on_dollars_captured duplicate=%s payment=%s user_id=%s: refund it from the Razorpay Dashboard",
                added[0], row.id, row.user_id,
            )
    else:
        logger.warning("indian_card_on_dollars_not_captured payment=%s", row.id)
    await db.execute(
        update(Payment)
        .where(Payment.id == row.id, Payment.granted_at.is_(None), Payment.status.in_(("created", "failed")))
        .values(status=INDIAN_CARD, updated_at=utcnow())
        .execution_options(synchronize_session=False)
    )
    await db.commit()
    await db.refresh(row)


async def note_duplicate(db: AsyncSession, row: Payment, rp: dict) -> bool:
    """Record a payment Razorpay captured on *row*'s order when another
    payment already added its Premium (a bank confirming an earlier attempt
    late): the customer has paid twice for one period. Shown on Admin for
    the owner to refund from the Razorpay Dashboard; nothing here moves
    money (the user, 2026-12-09). Once per payment. True if recorded now.
    Commits."""
    pid = str(rp.get("id", ""))
    if (
        row.granted_at is None
        or row.payment_id is None
        or pid == row.payment_id
        or rp.get("status") != "captured"
        or not _matches(row, rp)
        or not razorpay.PAYMENT_ID.match(pid)
    ):
        return False
    added = (
        await db.execute(
            pg_insert(DuplicatePayment)
            .values(
                id=uuid.uuid4(), order_row_id=row.id, user_id=row.user_id, order_id=row.order_id,
                payment_id=pid, amount=row.amount, currency=row.currency, mode=row.mode, detected_at=utcnow(),
            )
            .on_conflict_do_nothing(index_elements=[DuplicatePayment.payment_id])
            .returning(DuplicatePayment.id)
        )
    ).first()
    await db.commit()
    if added is not None:
        logger.error(
            "duplicate_payment duplicate=%s payment=%s user_id=%s: refund it from the Razorpay Dashboard",
            added[0], row.id, row.user_id,
        )
    return added is not None


async def record_duplicate_refund(db: AsyncSession, payment_id: str, currency: str, amount_refunded: int) -> bool:
    """A refund of a payment note_duplicate recorded: refunded in full, it
    is resolved. True if *payment_id* is one. Commits."""
    full = DuplicatePayment.amount <= amount_refunded
    done = (
        await db.execute(
            update(DuplicatePayment)
            .where(DuplicatePayment.payment_id == payment_id, DuplicatePayment.currency == currency)
            .values(
                refunded_amount=func.greatest(DuplicatePayment.refunded_amount, amount_refunded),
                resolved_at=case(
                    (and_(full, DuplicatePayment.resolved_at.is_(None)), utcnow()), else_=DuplicatePayment.resolved_at
                ),
                resolution_note=case(
                    (and_(full, DuplicatePayment.resolution_note.is_(None)), "Refunded in full."),
                    else_=DuplicatePayment.resolution_note,
                ),
            )
            .returning(DuplicatePayment.id)
            .execution_options(synchronize_session=False)
        )
    ).first()
    await db.commit()
    if done is not None:
        logger.info("duplicate_payment_refunded duplicate=%s", done[0])
    return done is not None


async def mark_failed(db: AsyncSession, row: Payment) -> None:
    """A failed attempt. The order stays payable (Checkout retries on the
    same order), so only a never-paid row is marked."""
    await db.execute(
        update(Payment)
        .where(Payment.id == row.id, Payment.status == "created", Payment.granted_at.is_(None))
        .values(status="failed", updated_at=utcnow())
        .execution_options(synchronize_session=False)
    )
    await db.commit()
    await db.refresh(row)


async def revoke_for_refund(db: AsyncSession, row: Payment, amount_refunded: int) -> None:
    """Record a refund of *row*. A full refund takes back what the payment
    added - its credits (those left, down to none) and its 30 days - from
    the Premium still running; with no paid days left after that, the
    account is on Free with only the free credits it never used (Refund
    policy, Section 3). Days
    added for an outage (extend_premium) go with the last payment: they
    never keep Premium open for someone who has been paid back. A
    partial one (unused days) leaves the plan as it is. Once only: a
    payment already marked refunded changes nothing more."""
    now = utcnow()
    full = amount_refunded >= row.amount
    first_full = (
        await db.execute(
            update(Payment)
            .where(Payment.id == row.id, Payment.status != "refunded")
            # Never less than already recorded: two partial refunds' events
            # can land in either order, each carrying the total so far.
            .values(
                refunded_amount=func.greatest(Payment.refunded_amount, amount_refunded),
                status="refunded" if full else row.status,
                updated_at=now,
            )
            .returning(Payment.id)
            .execution_options(synchronize_session=False)
        )
    ).first() is not None and full
    if first_full and row.granted_at is not None:
        # Only Premium this payment is part of: paid, still running, and
        # begun no later than the payment (an earlier, finished stretch of
        # Premium isn't touched).
        # What it added, not today's allowance. Empty only if the release
        # before 2026-12-26 granted it while that one was going out: 600.
        added = row.credits if row.credits is not None else 600
        left = Subscription.current_period_end - BILLING_PERIOD
        # Wait for a payment or refund landing at the same moment, so the
        # check below sees what it did.
        await db.execute(
            select(Subscription.id).where(Subscription.user_id == row.user_id).with_for_update()
        )
        # Begun by a payment (grant_premium gives both the same instant), not
        # on top of Premium set by hand, and no payment of it still stands.
        begun_by_payment = exists().where(
            Payment.user_id == row.user_id, Payment.granted_at == Subscription.current_period_start
        )
        still_paid = exists().where(
            Payment.user_id == row.user_id,
            Payment.granted_at >= Subscription.current_period_start,
            Payment.status != "refunded",
        )
        kept = func.least(Subscription.free_credits, Subscription.credits_remaining)
        ends_now = (left <= func.now()) | (begun_by_payment & ~still_paid)
        await db.execute(
            update(Subscription)
            .where(
                Subscription.user_id == row.user_id,
                Subscription.provider == "razorpay",
                Subscription.current_period_end > func.now(),
                Subscription.current_period_start <= row.granted_at,
            )
            .values(
                plan=case((ends_now, "free"), else_="premium"),
                credits_remaining=case(
                    (ends_now, kept), else_=func.greatest(Subscription.credits_remaining - added, kept)
                ),
                credits_allotment=case(
                    (ends_now, func.greatest(PLAN_CREDITS["free"], kept)),
                    else_=func.greatest(Subscription.credits_allotment - added, kept),
                ),
                free_credits=case((ends_now, 0), else_=Subscription.free_credits),
                current_period_start=case((ends_now, now), else_=Subscription.current_period_start),
                current_period_end=case((ends_now, None), else_=left),
                last_change="payment_refunded",
                last_change_at=now,
            )
            .execution_options(synchronize_session=False)
        )
        logger.info("premium_refunded user_id=%s payment=%s", row.user_id, row.id)
    await db.commit()
    # A credit note for what was refunded, against the payment's invoice.
    await invoicing.settle_documents(db, row.id)


async def extend_premium(db: AsyncSession, user_id: uuid.UUID, days: int, ends_at: datetime) -> bool:
    """Add *days* to a paid Premium that is still running, for time lost to
    an outage (Terms, Section 1). Only the end moves: credits, status and
    the payment behind it stay as they are. The caller commits.

    *ends_at* is the end the admin was looking at. The days are added only
    if it is still the end, so a second click, or two admins at once, add
    them once. False if nothing was added."""
    done = (
        await db.execute(
            update(Subscription)
            .where(
                Subscription.user_id == user_id,
                Subscription.plan == "premium",
                Subscription.provider == "razorpay",
                Subscription.current_period_end == ends_at,
                Subscription.current_period_end > func.now(),
            )
            .values(
                current_period_end=Subscription.current_period_end + timedelta(days=days),
                last_change="premium_extended",
                last_change_at=utcnow(),
            )
            .returning(Subscription.id)
            .execution_options(synchronize_session=False)
        )
    ).first()
    return done is not None


async def payment_for_order(db: AsyncSession, order_id: str, user_id: uuid.UUID | None = None) -> Payment | None:
    query = select(Payment).where(Payment.order_id == order_id)
    if user_id is not None:
        query = query.where(Payment.user_id == user_id)
    return (await db.execute(query.execution_options(populate_existing=True))).scalar_one_or_none()


# ── chargebacks ──────────────────────────────────────────────────────────────
# The user, 2026-12-09 ("do the chargeback handling"), as the Refund Policy
# (Section 6) says: while a customer's bank looks into a chargeback, the
# account's paid features are paused; won, they come back; lost, the money
# has gone back to the customer, so the payment counts as refunded - its
# credits and days are taken back and a credit note issued, exactly as for
# a refund (revoke_for_refund). Razorpay takes the money only when a
# dispute is lost.

_DISPUTE_STATES = {"open": "open", "under_review": "open", "won": "won", "lost": "lost", "closed": "closed"}


def _dispute_state(dispute: dict) -> str | None:
    """Razorpay's dispute status as this payment's dispute_status. A
    "closed" dispute (fraud cases) that took money counts as lost."""
    state = _DISPUTE_STATES.get(str(dispute.get("status") or ""))
    deducted = dispute.get("amount_deducted")
    if state == "closed" and isinstance(deducted, int) and deducted > 0:
        return "lost"
    return state


async def _pause_while_disputed(db: AsyncSession, user_id: uuid.UUID) -> None:
    """The account is paused while any payment that added Premium has an
    open dispute, and active otherwise. Part of the caller's transaction."""
    open_dispute = (
        select(Payment.id)
        .where(Payment.user_id == user_id, Payment.dispute_status == "open", Payment.granted_at.is_not(None))
        .exists()
    )
    pauses = open_dispute & (Subscription.status == "active")
    resumes = ~open_dispute & (Subscription.status == PAUSED)
    await db.execute(
        update(Subscription)
        .where(Subscription.user_id == user_id, Subscription.status.in_(("active", PAUSED)))
        .values(
            status=case((open_dispute, PAUSED), else_="active"),
            last_change=case((pauses, "premium_paused"), (resumes, "premium_resumed"), else_=Subscription.last_change),
            last_change_at=case((pauses | resumes, utcnow()), else_=Subscription.last_change_at),
        )
        .execution_options(synchronize_session=False)
    )


async def settle_dispute(db: AsyncSession, row: Payment, dispute: dict) -> None:
    """Act on a chargeback against *row*'s payment, from Razorpay's record
    of it as it stands now. Lost is final: nothing after it changes the
    payment again (a replayed or late event included). Commits."""
    state = _dispute_state(dispute)
    if state is None:
        logger.warning("dispute_status_unknown payment=%s", row.id)
        return
    locked = (
        await db.execute(
            select(Payment).where(Payment.id == row.id).with_for_update().execution_options(populate_existing=True)
        )
    ).scalar_one()
    if locked.dispute_status == "lost" or locked.dispute_status == state:
        await db.rollback()
        return
    await db.execute(
        update(Payment)
        .where(Payment.id == locked.id)
        .values(dispute_status=state, updated_at=utcnow())
        .execution_options(synchronize_session=False)
    )
    await _pause_while_disputed(db, locked.user_id)
    logger.info("payment_dispute payment=%s state=%s", locked.id, state)
    if state != "lost":
        await db.commit()
        return
    # What the bank took back, on top of anything already refunded; the
    # dispute's own amount if Razorpay didn't say. Never more than was paid.
    taken = dispute.get("amount_deducted")
    if not isinstance(taken, int) or taken <= 0:
        taken = dispute.get("amount") if isinstance(dispute.get("amount"), int) else locked.amount
    total = min(locked.amount, locked.refunded_amount + taken)
    # One transaction with the status change above: revoke_for_refund commits.
    await revoke_for_refund(db, locked, total)
