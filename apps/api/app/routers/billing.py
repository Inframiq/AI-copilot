"""Premium payments through Razorpay Standard Checkout.

  GET  /billing/price             Premium's price where the visitor is (public)
  POST /billing/coupon            the price with a coupon code, before paying
  POST /billing/orders            an order for Premium, at the server's price
  POST /billing/verify            the checkout's success handler reports back
  GET  /billing/orders/{order_id} the order's status, asking Razorpay if open
  POST /billing/reconcile         finish the account's unreported payments
  POST /billing/webhook           Razorpay's own events (signed)
  GET  /billing/invoices          the account's tax invoices and credit notes
  GET  /billing/invoices/{id}/pdf one of them as a PDF

Premium is added in one place (app.core.billing.settle → grant_premium) and
only on Razorpay's word that the payment was captured for this order's
amount and currency. The checkout's signature is checked first, against the
order id stored here; a bad signature is refused outright and delivers
nothing. The browser never chooses the price, the currency or the plan.

Buyers in India pay in rupees, everyone else in US dollars, by location
and never a toggle (app.core.region, the user 2026-12-18); dollars stay
off until settings.usd_checkout and the LUT's ARN are set. A card issued
in India never pays a dollar order (app.core.billing.refuse_indian_card).
"""
import json
import logging
import uuid

from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import billing, coupons, invoicing, region
from app.core.config import settings
from app.core.credits import PAUSED, PAUSED_DETAIL, PLAN_CREDITS, resolve_subscription, subscription_public, was_base
from app.core.rate_limit import limiter
from app.core.security import get_current_user
from app.db.models import Invoice, Payment, Subscription, utcnow
from app.db.session import get_db
from app.services import razorpay

logger = logging.getLogger("app")
router = APIRouter(prefix="/billing", tags=["billing"])

BUSINESS_NAME = "KripaX"
DESCRIPTION = f"Premium - 30 days, {PLAN_CREDITS['premium']} credits"


def _require_configured() -> None:
    if not razorpay.configured():
        raise HTTPException(status_code=503, detail="Payments are not available right now. Please try again later.")


REGION_TOKEN = Field(default=None, max_length=120)


class OrderIn(BaseModel):
    """Optional: a business's GST details, printed on the tax invoice so it
    can claim the GST back. Both or neither. Optional: a coupon code; the
    price is worked out here from the coupon as it stands now. Optional:
    the web app's signed location (app.core.region), which picks the
    currency. Optional: the buyer's state in India (its GST code), which
    decides CGST + SGST or IGST; a business's GSTIN says it instead."""
    business_gstin: str | None = Field(default=None, max_length=15)
    business_name: str | None = Field(default=None, max_length=200)
    coupon_code: str | None = Field(default=None, max_length=64)
    region_token: str | None = REGION_TOKEN
    state_code: str | None = Field(default=None, max_length=2)

    @field_validator("state_code")
    @classmethod
    def _state(cls, value):
        if value is not None and value not in invoicing.STATES:
            raise ValueError("Choose a state from the list.")
        return value

    @field_validator("business_gstin", "business_name", "coupon_code", "region_token", "state_code", mode="before")
    @classmethod
    def _blank_is_none(cls, value):
        if isinstance(value, str):
            value = " ".join(value.split())
            return value or None
        return value

    @field_validator("business_gstin")
    @classmethod
    def _gstin(cls, value):
        if value is None:
            return None
        value = value.upper()
        if not invoicing.gstin_valid(value):
            raise ValueError("Enter a valid 15-character GSTIN.")
        return value

    @model_validator(mode="after")
    def _both_or_neither(self):
        if (self.business_gstin is None) != (self.business_name is None):
            raise ValueError("Give both the GSTIN and the business name, or neither.")
        return self


class OrderOut(BaseModel):
    key_id: str
    order_id: str
    amount: int
    currency: str
    name: str
    description: str
    email: str | None = None
    discount: int = 0
    coupon_code: str | None = None


class CouponIn(BaseModel):
    code: str = Field(min_length=1, max_length=64)
    region_token: str | None = REGION_TOKEN


class PriceOut(BaseModel):
    """Premium's price where the visitor is, in the smallest unit (paise or
    cents): what checkout and the plan cards show. dollars_open: dollar
    checkout is on, so cards from abroad are taken. was_base: the
    struck-through price shown beside it, never charged."""
    currency: str
    dollars_open: bool = False
    was_base: int
    list_base: int
    discount: int
    base: int
    fee: int
    gst: int
    total: int


class CouponQuoteOut(BaseModel):
    """Checkout's lines with the coupon, in the smallest unit."""
    currency: str = "INR"
    code: str
    was_base: int
    list_base: int
    discount: int
    base: int
    fee: int
    gst: int
    total: int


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


def _person_name(user: dict) -> str | None:
    """The name the sign-in gave (Google sets it), for the invoice."""
    meta = user.get("user_metadata") or {}
    name = meta.get("full_name") or meta.get("name")
    return " ".join(str(name).split())[:200] or None if name else None


@router.post("/orders", response_model=OrderOut, status_code=status.HTTP_201_CREATED)
@limiter.limit("10/minute")
async def create_order(
    request: Request, body: OrderIn | None = None, user=Depends(get_current_user), db: AsyncSession = Depends(get_db),
):
    """A Razorpay order for one Premium period, at the price set here."""
    _require_configured()
    if not razorpay.live_mode() and not billing.test_purchase_allowed(user.get("email")):
        # Test keys: a payment would be free. Only named testers may buy.
        raise HTTPException(status_code=503, detail="Payments are not available right now. Please try again later.")
    body = body or OrderIn()
    uid = uuid.UUID(user["sub"])
    paused = (await db.execute(select(Subscription.status).where(Subscription.user_id == uid))).scalar_one_or_none()
    if paused == PAUSED:
        # A payment would not lift the pause (core/billing.grant_premium).
        raise HTTPException(status_code=409, detail=f"{PAUSED_DETAIL} Contact support to resolve it.")
    currency, country = region.currency_for(body.region_token)
    if currency == "USD" and body.business_gstin:
        raise HTTPException(status_code=422, detail="GST details apply to payments in Indian rupees.")
    coupon = None
    if body.coupon_code:
        # Locked until this order is saved, so the coupon's last place
        # can't go to two checkouts at once (app.core.coupons).
        try:
            coupon = await coupons.check(db, body.coupon_code, uid, lock=True, currency=currency)
        except coupons.CouponError as exc:
            await db.rollback()
            raise HTTPException(status_code=422, detail=str(exc)) from None
    price = coupons.quote(coupon, currency)
    amount, discount = price["total"], price["discount"]
    row_id = uuid.uuid4()
    notes = {"user_id": str(uid), "plan": "premium"}
    if coupon is not None:
        notes["coupon"] = coupon.code
    try:
        order = await razorpay.create_order(amount, currency, receipt=row_id.hex, notes=notes)
    except razorpay.RazorpayError as exc:
        logger.warning("order_create_failed user_id=%s: %s", uid, exc)
        await db.rollback()
        raise HTTPException(status_code=502, detail="Could not start the payment. Please try again.") from None
    db.add(Payment(
        id=row_id, user_id=uid, provider="razorpay",
        amount=amount, currency=currency, order_id=order["id"], status="created",
        mode="live" if razorpay.live_mode() else "test",
        billing_name=_person_name(user), billing_email=user.get("email"),
        billing_gstin=body.business_gstin, billing_business_name=body.business_name,
        coupon_id=coupon.id if coupon else None, coupon_code=coupon.code if coupon else None, discount=discount,
        country=country, billing_state=None if currency == "USD" else body.state_code,
    ))
    await db.commit()
    return OrderOut(
        key_id=settings.razorpay_key_id, order_id=order["id"], amount=amount,
        currency=currency, name=BUSINESS_NAME, description=DESCRIPTION, email=user.get("email"),
        discount=discount, coupon_code=coupon.code if coupon else None,
    )


@router.get("/price", response_model=PriceOut)
@limiter.limit("60/minute")
async def price(request: Request, region_token: str | None = None):
    """Premium's price for where the visitor is, from the web app's signed
    location; rupees without one. No sign-in: the public plan cards show
    it, and it says nothing about anyone."""
    currency, _ = region.currency_for((region_token or "")[:120] or None)
    return PriceOut(
        currency=currency, dollars_open=region.usd_on(), was_base=was_base(currency), **coupons.quote(None, currency),
    )



@router.post("/coupon", response_model=CouponQuoteOut)
@limiter.limit("10/minute")
async def quote_coupon(
    request: Request, body: CouponIn, user=Depends(get_current_user), db: AsyncSession = Depends(get_db),
):
    """What Premium costs with this coupon, for checkout to show before
    paying. Nothing is held: the order checks the coupon again. Limited per
    minute, so codes can't be guessed by trying many."""
    currency, _ = region.currency_for(body.region_token)
    try:
        coupon = await coupons.check(db, body.code, uuid.UUID(user["sub"]), currency=currency)
        out = CouponQuoteOut(
            currency=currency, code=coupon.code, was_base=was_base(currency), **coupons.quote(coupon, currency),
        )
    except coupons.CouponError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None
    finally:
        await db.rollback()
    return out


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
        if body.razorpay_payment_id != row.payment_id and razorpay.payment_signature_ok(
            row.order_id, body.razorpay_payment_id, body.razorpay_signature
        ):
            # A second payment on an order already paid: recorded for a refund.
            try:
                await billing.settle(db, row, await razorpay.fetch_payment(body.razorpay_payment_id))
            except razorpay.RazorpayError as exc:
                logger.warning("payment_fetch_failed payment=%s: %s", row.id, exc)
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
        await _ask_razorpay(db, row)
    return await _status(db, row, user)


async def _ask_razorpay(db: AsyncSession, row: Payment) -> None:
    """Settle an open order from Razorpay's own list of its payments."""
    try:
        attempts = await razorpay.order_payments(row.order_id)
    except razorpay.RazorpayError as exc:
        logger.warning("order_poll_failed payment=%s: %s", row.id, exc)
        return
    # Captured ones first, so an authorized one is never captured once the
    # order is paid; every one is looked at, so a second captured payment
    # is recorded (billing.note_duplicate).
    captured = [p for p in attempts if p.get("status") == "captured"]
    captured += [p for p in attempts if p.get("status") == "authorized"]
    for attempt in captured or attempts[:1]:
        await billing.settle(db, row, attempt)


# An order is looked at again for this long after it was made, the newest
# few only: Razorpay retries a webhook for a day, and a bank can confirm a
# payment late.
RECONCILE_FOR = timedelta(days=2)
RECONCILE_ORDERS = 3


class ReconcileOut(BaseModel):
    granted: bool
    subscription: dict | None = None


@router.post("/reconcile", response_model=ReconcileOut)
@limiter.limit("6/minute")
async def reconcile(request: Request, user=Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Finishes a payment nobody reported: the tab was closed on the bank's
    page, or the UPI app never came back to the browser, and the webhook has
    not arrived. The web app calls this once when it opens. The account's
    own recent unpaid orders are checked with Razorpay; with none, Razorpay
    is not asked."""
    uid = uuid.UUID(user["sub"])
    open_orders = (
        await db.execute(
            select(Payment.order_id)
            .where(
                Payment.user_id == uid,
                Payment.granted_at.is_(None),
                Payment.status.in_(("created", "failed", billing.INDIAN_CARD)),

                Payment.created_at > utcnow() - RECONCILE_FOR,
            )
            .order_by(Payment.created_at.desc())
            .limit(RECONCILE_ORDERS)
        )
    ).scalars().all()
    granted = False
    if open_orders and razorpay.configured():
        for order_id in open_orders:
            # Read afresh each time: settling one order ends the transaction
            # the others were read in.
            row = await billing.payment_for_order(db, order_id, uid)
            if row is None or row.granted_at is not None:
                continue
            await _ask_razorpay(db, row)
            granted = granted or row.granted_at is not None
    if not granted:
        await db.commit()
        return ReconcileOut(granted=False)
    sub = await resolve_subscription(db, uid, user.get("email"))
    await db.commit()
    return ReconcileOut(granted=True, subscription=subscription_public(sub))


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
        if row.granted_at is not None and entity.get("id") == row.payment_id:
            # Already granted (the handler got there first): only make sure
            # its tax invoice exists, in case issuing it failed then.
            await invoicing.settle_documents(db, row.id)
            return {"ok": True}
        # Not granted yet, or another payment on an order already paid
        # (settle records that one for a refund).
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
        elif razorpay.PAYMENT_ID.match(str(entity.get("id", ""))) and entity.get("currency") == row.currency:
            # A refund of a second payment on this order (note_duplicate).
            refunded = entity.get("amount_refunded")
            if isinstance(refunded, int) and refunded > 0:
                await billing.record_duplicate_refund(db, entity["id"], row.currency, refunded)
    elif name.startswith("payment.dispute."):
        # created, under_review, action_required, won, lost, closed. Only a
        # chargeback against the payment that added Premium counts; the
        # dispute is read as it stands now, so events arriving late or out
        # of order change nothing. Razorpay unreachable, the signed event
        # stands in.
        dispute = (((event.get("payload") or {}).get("dispute") or {}).get("entity")) or {}
        if row.payment_id is None or dispute.get("payment_id") != row.payment_id or entity.get("id") != row.payment_id:
            logger.warning("dispute_not_for_a_granted_payment payment=%s", row.id)
            return {"ok": True}
        current = dispute
        if razorpay.DISPUTE_ID.match(str(dispute.get("id", ""))):
            try:
                current = await razorpay.fetch_dispute(dispute["id"])
            except razorpay.RazorpayError as exc:
                logger.warning("dispute_fetch_failed payment=%s: %s", row.id, exc)
        if current.get("payment_id") == row.payment_id:
            await billing.settle_dispute(db, row, current)
    return {"ok": True}


class InvoiceOut(BaseModel):
    id: uuid.UUID
    kind: str  # "invoice" | "credit_note"
    number: str
    refers_to: str | None
    issued_at: datetime
    total: int
    currency: str
    order_id: str


@router.get("/invoices", response_model=list[InvoiceOut])
@limiter.limit("30/minute")
async def list_invoices(request: Request, user=Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """The account's tax invoices and credit notes, newest first. Any a
    paid payment is still owed (one whose invoice failed to issue, or paid
    before invoices existed) is issued first."""
    uid = uuid.UUID(user["sub"])
    owed = (
        await db.execute(
            select(Payment.id).where(
                Payment.user_id == uid,
                Payment.granted_at.is_not(None),
                ~select(Invoice.id).where(Invoice.payment_id == Payment.id, Invoice.kind == "invoice").exists(),
            )
        )
    ).scalars().all()
    if owed:
        # Paid before billing details were taken: the sign-in's.
        await db.execute(
            update(Payment)
            .where(Payment.id.in_(owed), Payment.billing_email.is_(None))
            .values(billing_email=user.get("email"), billing_name=_person_name(user))
            .execution_options(synchronize_session=False)
        )
        await db.commit()
    refunds = select(Payment.id).where(
        Payment.user_id == uid, Payment.granted_at.is_not(None), Payment.refunded_amount > 0
    )
    for payment_id in {*owed, *(await db.execute(refunds)).scalars().all()}:
        await invoicing.settle_documents(db, payment_id)
    rows = (
        await db.execute(
            select(Invoice, Payment.order_id)
            .join(Payment, Payment.id == Invoice.payment_id)
            .where(Invoice.user_id == uid)
            .order_by(Invoice.issued_at.desc())
        )
    ).all()
    return [
        InvoiceOut(
            id=doc.id, kind=doc.kind, number=doc.number, refers_to=doc.refers_to,
            issued_at=doc.issued_at, total=doc.total, currency=doc.currency, order_id=order_id,
        )
        for doc, order_id in rows
    ]


@router.get("/invoices/{invoice_id}/pdf")
@limiter.limit("30/minute")
async def invoice_pdf(
    request: Request, invoice_id: uuid.UUID, user=Depends(get_current_user), db: AsyncSession = Depends(get_db),
):
    """One of the account's own invoices or credit notes as a PDF."""
    uid = uuid.UUID(user["sub"])
    doc = (
        await db.execute(select(Invoice).where(Invoice.id == invoice_id, Invoice.user_id == uid))
    ).scalar_one_or_none()
    if doc is None:
        raise HTTPException(status_code=404, detail="Invoice not found.")
    payment = (await db.execute(select(Payment).where(Payment.id == doc.payment_id))).scalar_one()
    original = None
    if doc.kind == "credit_note":
        original = (
            await db.execute(select(Invoice).where(Invoice.payment_id == doc.payment_id, Invoice.kind == "invoice"))
        ).scalar_one_or_none()
    pdf = await invoicing.render_pdf(doc, payment, original)
    filename = doc.number.replace("/", "-") + ".pdf"
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"', "Cache-Control": "no-store"},
    )
