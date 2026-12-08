"""Premium for a payment - the one place a payment changes a plan.

A payment adds Premium only when Razorpay itself says it was captured, for
this order, for exactly the amount and currency this server asked for
(settle). Whatever path reports it first - the checkout's handler through
POST /billing/verify, a webhook, or a status poll - the grant happens once:
one conditional UPDATE sets granted_at only where it is still NULL, and only
the request that wins it touches the subscription. All of it is one
transaction.

A paid period is 30 days and doesn't renew (Terms, Refund policy): it starts
when the payment is granted, with a fresh PLAN_CREDITS["premium"]; buying
again while Premium starts a new period now, its credits replacing what was
left. At the period's end app.core.credits.resolve_subscription moves the
account to Free. A full refund ends it at once (revoke_for_refund).
"""
from __future__ import annotations

import logging
import uuid

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.credits import BILLING_PERIOD, PLAN_CREDITS, resolve_subscription
from app.db.models import Payment, Subscription, utcnow
from app.services import razorpay

logger = logging.getLogger("app")

PAID = "paid"


def _matches(row: Payment, rp: dict) -> bool:
    """Razorpay's payment is for this order, this amount and currency."""
    return (
        rp.get("order_id") == row.order_id
        and rp.get("amount") == row.amount
        and rp.get("currency") == row.currency
    )


async def grant_premium(db: AsyncSession, row: Payment, payment_id: str) -> bool:
    """Premium for *row*, once. True if this call granted it. Commits."""
    now = utcnow()
    won = (
        await db.execute(
            update(Payment)
            .where(Payment.id == row.id, Payment.granted_at.is_(None))
            .values(status=PAID, payment_id=payment_id, granted_at=now, updated_at=now)
            .returning(Payment.id)
            .execution_options(synchronize_session=False)
        )
    ).first()
    if won is None:
        await db.rollback()
        return False
    await resolve_subscription(db, row.user_id)
    await db.execute(
        update(Subscription)
        .where(Subscription.user_id == row.user_id)
        .values(
            plan="premium",
            status="active",
            credits_allotment=PLAN_CREDITS["premium"],
            credits_remaining=PLAN_CREDITS["premium"],
            current_period_start=now,
            current_period_end=now + BILLING_PERIOD,
            provider="razorpay",
            provider_subscription_id=payment_id,
        )
        .execution_options(synchronize_session=False)
    )
    await db.commit()
    logger.info("premium_granted user_id=%s payment=%s", row.user_id, row.id)
    return True


async def settle(db: AsyncSession, row: Payment, rp: dict) -> str:
    """Act on Razorpay's own record of a payment for *row*: grant Premium
    if it is captured and matches. Returns the row's status afterwards:
    "paid", "created" (not captured yet) or "failed"."""
    if row.granted_at is not None:
        return row.status
    if not _matches(row, rp) or not razorpay.PAYMENT_ID.match(str(rp.get("id", ""))):
        logger.warning("payment_mismatch payment=%s", row.id)
        return row.status
    status = rp.get("status")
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
        await grant_premium(db, row, rp["id"])
        await db.refresh(row)
        return row.status
    if status == "failed":
        await mark_failed(db, row)
    return row.status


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
    """Record a refund of *row*. A full refund ends the Premium period it
    paid for, at once, its credits removed (Refund policy, Section 3); a
    partial one (unused days) leaves the plan as it is."""
    now = utcnow()
    full = amount_refunded >= row.amount
    await db.execute(
        update(Payment)
        .where(Payment.id == row.id)
        .values(refunded_amount=amount_refunded, status="refunded" if full else row.status, updated_at=now)
        .execution_options(synchronize_session=False)
    )
    if full and row.payment_id:
        await db.execute(
            update(Subscription)
            .where(
                Subscription.user_id == row.user_id,
                Subscription.provider == "razorpay",
                Subscription.provider_subscription_id == row.payment_id,
            )
            .values(
                plan="free",
                credits_allotment=PLAN_CREDITS["free"],
                credits_remaining=0,
                current_period_start=now,
                current_period_end=None,
            )
            .execution_options(synchronize_session=False)
        )
        logger.info("premium_refunded user_id=%s payment=%s", row.user_id, row.id)
    await db.commit()


async def payment_for_order(db: AsyncSession, order_id: str, user_id: uuid.UUID | None = None) -> Payment | None:
    query = select(Payment).where(Payment.order_id == order_id)
    if user_id is not None:
        query = query.where(Payment.user_id == user_id)
    return (await db.execute(query.execution_options(populate_existing=True))).scalar_one_or_none()
