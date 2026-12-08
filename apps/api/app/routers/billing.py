"""Premium payments through Razorpay Standard Checkout.

  POST /billing/orders            an order for Premium, at the server's price
  POST /billing/verify            the checkout's success handler reports back
  GET  /billing/orders/{order_id} the order's status, asking Razorpay if open
  POST /billing/webhook           Razorpay's own events (signed)

Premium is added in one place (app.core.billing.settle → grant_premium) and
only on Razorpay's word that the payment was captured for this order's
amount and currency. The checkout's signature is checked first, against the
order id stored here; a bad signature is refused outright and delivers
nothing. The browser never chooses the price, the currency or the plan.

Payments are in Indian rupees for now; international cards come later
(the user, 2026-12-08), and Razorpay declines them on this account until
then.
"""
import json
import logging
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import billing
from app.core.config import settings
from app.core.credits import PLAN_CREDITS, PREMIUM_INR_PAISE, resolve_subscription, subscription_public
from app.core.rate_limit import limiter
from app.core.security import get_current_user
from app.db.models import Payment
from app.db.session import get_db
from app.services import razorpay

logger = logging.getLogger("app")
router = APIRouter(prefix="/billing", tags=["billing"])

CURRENCY = "INR"
BUSINESS_NAME = "KripaX"
DESCRIPTION = f"Premium - 30 days, {PLAN_CREDITS['premium']} credits"


def _require_configured() -> None:
    if not razorpay.configured():
        raise HTTPException(status_code=503, detail="Payments are not available right now. Please try again later.")


class OrderOut(BaseModel):
    key_id: str
    order_id: str
    amount: int
    currency: str
    name: str
    description: str
    email: str | None = None


class VerifyIn(BaseModel):
    razorpay_order_id: str = Field(pattern=razorpay.ORDER_ID.pattern)
    razorpay_payment_id: str = Field(pattern=razorpay.PAYMENT_ID.pattern)
    razorpay_signature: str = Field(pattern=razorpay.SIGNATURE.pattern)


class PaymentStatusOut(BaseModel):
    status: str  # "paid" | "created" (not confirmed yet) | "failed" | "refunded"
    subscription: dict


async def _status(db: AsyncSession, row: Payment, user: dict) -> PaymentStatusOut:
    sub = await resolve_subscription(db, row.user_id, user.get("email"))
    await db.commit()
    return PaymentStatusOut(status=row.status, subscription=subscription_public(sub))


@router.post("/orders", response_model=OrderOut, status_code=status.HTTP_201_CREATED)
@limiter.limit("10/minute")
async def create_order(request: Request, user=Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """A Razorpay order for one Premium period, at the price set here."""
    _require_configured()
    uid = uuid.UUID(user["sub"])
    row_id = uuid.uuid4()
    try:
        order = await razorpay.create_order(
            PREMIUM_INR_PAISE, CURRENCY, receipt=row_id.hex,
            notes={"user_id": str(uid), "plan": "premium"},
        )
    except razorpay.RazorpayError as exc:
        logger.warning("order_create_failed user_id=%s: %s", uid, exc)
        raise HTTPException(status_code=502, detail="Could not start the payment. Please try again.") from None
    db.add(Payment(
        id=row_id, user_id=uid, provider="razorpay",
        amount=PREMIUM_INR_PAISE, currency=CURRENCY, order_id=order["id"], status="created",
    ))
    await db.commit()
    return OrderOut(
        key_id=settings.razorpay_key_id, order_id=order["id"], amount=PREMIUM_INR_PAISE,
        currency=CURRENCY, name=BUSINESS_NAME, description=DESCRIPTION, email=user.get("email"),
    )


@router.post("/verify", response_model=PaymentStatusOut)
@limiter.limit("20/minute")
async def verify_payment(
    request: Request, body: VerifyIn, user=Depends(get_current_user), db: AsyncSession = Depends(get_db),
):
    """The checkout's success handler. Signature first, against the order id
    stored for this user; then Razorpay's own record of the payment."""
    row = await billing.payment_for_order(db, body.razorpay_order_id, uuid.UUID(user["sub"]))
    if row is None:
        raise HTTPException(status_code=404, detail="Order not found.")
    if row.granted_at is not None:
        return await _status(db, row, user)
    _require_configured()
    if not razorpay.payment_signature_ok(row.order_id, body.razorpay_payment_id, body.razorpay_signature):
        logger.warning("payment_signature_invalid payment=%s", row.id)
        raise HTTPException(status_code=400, detail="This payment could not be verified. Nothing was added.")
    try:
        rp = await razorpay.fetch_payment(body.razorpay_payment_id)
    except razorpay.RazorpayError as exc:
        # Verified but unconfirmed: the webhook or the status poll finishes it.
        logger.warning("payment_fetch_failed payment=%s: %s", row.id, exc)
        return await _status(db, row, user)
    await billing.settle(db, row, rp)
    return await _status(db, row, user)


@router.get("/orders/{order_id}", response_model=PaymentStatusOut)
@limiter.limit("30/minute")
async def order_status(request: Request, order_id: str, user=Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Where an order stands. Still open, Razorpay is asked directly (the
    docs' "poll APIs"), so a late webhook doesn't keep Premium waiting."""
    if not razorpay.ORDER_ID.match(order_id):
        raise HTTPException(status_code=404, detail="Order not found.")
    row = await billing.payment_for_order(db, order_id, uuid.UUID(user["sub"]))
    if row is None:
        raise HTTPException(status_code=404, detail="Order not found.")
    if row.granted_at is None and razorpay.configured():
        try:
            attempts = await razorpay.order_payments(row.order_id)
        except razorpay.RazorpayError as exc:
            logger.warning("order_poll_failed payment=%s: %s", row.id, exc)
            attempts = []
        captured = [p for p in attempts if p.get("status") in ("captured", "authorized")]
        for attempt in captured or attempts[:1]:
            await billing.settle(db, row, attempt)
            if row.granted_at is not None:
                break
    return await _status(db, row, user)


# Razorpay sends events at once and retries a failed delivery for a day:
# well under this.
@router.post("/webhook", status_code=status.HTTP_200_OK)
@limiter.limit("300/minute")
async def webhook(request: Request, db: AsyncSession = Depends(get_db)):
    """Razorpay's events, signed with the webhook secret over the raw body.
    A bad signature is refused; an event for an order this server didn't
    make is acknowledged and ignored."""
    if not settings.razorpay_webhook_secret:
        raise HTTPException(status_code=503, detail="Webhook not configured.")
    body = await request.body()
    if not razorpay.webhook_signature_ok(body, request.headers.get("X-Razorpay-Signature")):
        logger.warning("webhook_signature_invalid")
        raise HTTPException(status_code=400, detail="Invalid signature.")
    try:
        event = json.loads(body)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid body.") from None
    name = event.get("event", "")
    entity = (((event.get("payload") or {}).get("payment") or {}).get("entity")) or {}
    order_id = str(entity.get("order_id") or "")
    if not razorpay.ORDER_ID.match(order_id):
        return {"ok": True}
    row = await billing.payment_for_order(db, order_id)
    if row is None:
        return {"ok": True}

    if name in ("payment.captured", "order.paid", "payment.authorized"):
        # The event is Razorpay's, but it may be late or out of order: read
        # the payment as it stands now (a refunded one no longer says
        # captured). Razorpay unreachable, the signed event stands in.
        current = entity
        if razorpay.PAYMENT_ID.match(str(entity.get("id", ""))):
            try:
                current = await razorpay.fetch_payment(entity["id"])
            except razorpay.RazorpayError as exc:
                logger.warning("webhook_fetch_failed payment=%s: %s", row.id, exc)
        await billing.settle(db, row, current)
    elif name == "payment.failed":
        if entity.get("order_id") == row.order_id:
            await billing.mark_failed(db, row)
    elif name in ("refund.processed", "payment.refunded"):
        # The payment the refund is against must be the one that paid this
        # order, for this order's currency.
        if entity.get("id") == row.payment_id and entity.get("currency") == row.currency:
            refunded = entity.get("amount_refunded")
            if isinstance(refunded, int) and refunded > 0:
                await billing.revoke_for_refund(db, row, refunded)
    return {"ok": True}
