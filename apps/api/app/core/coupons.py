"""Coupons: discount codes the admin makes (Admin, Coupons) and customers
enter at checkout (the user, 2026-12-11).

A coupon takes a percentage, or a flat amount, off Premium's base price
(Rs 399); the processing fee and GST are then worked out on what is left,
so the discount lowers the taxable value as GST expects. Never down to
nothing: at least MIN_BASE_PAISE of the base is always paid, so every
Premium still comes from a real Razorpay payment (app.core.billing).

The browser only names the code. POST /billing/orders looks it up again,
works the price out here and makes the order for that amount; the payment
row keeps the code and the discount, and settle() still grants only a
payment for exactly that amount.

What stops a coupon (check):
  - unknown or switched off: "not valid" (the same words, so a switched-off
    code isn't told apart from one that never existed)
  - past its expiry date
  - once per account, and this account already paid with it
  - max uses reached: the payments it already paid for, plus the open
    orders other accounts made with it in the last HOLD (someone at the
    bank's page holds a place, so the cap isn't overrun by people paying
    at the same moment). The coupon's row is locked while an order is
    made, so two checkouts can't both take the last place.

A payment that comes through is always granted at the price it was made
for, even if the coupon was switched off, edited or deleted meanwhile:
the customer has paid that amount.
"""
from __future__ import annotations

import re
import uuid
from datetime import date, datetime, time, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.credits import PREMIUM_INR_BASE_PAISE, PREMIUM_USD_BASE_CENTS, breakdown
from app.db.models import Coupon, Payment, utcnow
from app.services import razorpay

# Rs 1 of the base is always paid (the user: "something must be paid").
MIN_BASE_PAISE = 100
# US$1 of the base, in a dollar payment.
MIN_BASE_CENTS = 100
MAX_PERCENT = 99
# How long an open order with a coupon holds one of its places.
HOLD = timedelta(minutes=30)

CODE_RE = re.compile(r"^[A-Z0-9][A-Z0-9_-]{2,31}$")
CODE_RULE = "Use 3 to 32 letters or digits; - and _ are allowed after the first."

IST = timezone(timedelta(hours=5, minutes=30))

NOT_VALID = "This coupon code is not valid."
EXPIRED = "This coupon has expired."
USED_UP = "This coupon has been fully used."
ALREADY_USED = "This coupon has already been used on this account."
NOT_NOW = "This coupon can't be used right now."
RUPEES_ONLY = "This coupon is for payments in rupees."


class CouponError(Exception):
    """Why a coupon can't be used, in words for the customer."""


def normalize_code(raw: str) -> str:
    """As stored and compared: no spaces, upper case."""
    return "".join(str(raw).split()).upper()


def max_flat_paise(base: int = PREMIUM_INR_BASE_PAISE) -> int:
    """The largest flat discount that still leaves something to pay."""
    return base - MIN_BASE_PAISE


def discount_problem(discount_type: str, value: int, base: int = PREMIUM_INR_BASE_PAISE) -> str | None:
    """Why the admin can't save this discount, or None."""
    if discount_type == "percent":
        if not 1 <= value <= MAX_PERCENT:
            return f"A percentage discount is 1 to {MAX_PERCENT}%."
        return None
    if discount_type == "flat":
        if not 1 <= value <= max_flat_paise(base):
            return f"A flat discount is at most Rs {max_flat_paise(base) // 100}, so something is always paid."
        return None
    return "Choose a percentage or a flat amount."


def discount_for(coupon: Coupon, base: int = PREMIUM_INR_BASE_PAISE) -> int:
    """Paise the coupon takes off *base*, rounded to the paisa."""
    if coupon.discount_type == "percent":
        off = (base * coupon.discount_value + 50) // 100
    else:
        off = coupon.discount_value
    return max(0, min(off, base))


def quote(coupon: Coupon | None, currency: str = "INR") -> dict[str, int]:
    """Premium's price in *currency* with *coupon*: list_base, discount,
    then the lowered base, its fee, GST and total. Raises CouponError if
    nothing would be left to pay (a flat coupon after the price came down).

    A dollar payment (the user, 2026-12-18) takes a percentage coupon off
    US$6.99; a flat coupon is an amount in rupees and has no dollar value, so
    it is refused there rather than converted at a rate of our choosing."""
    usd = currency == "USD"
    base = PREMIUM_USD_BASE_CENTS if usd else PREMIUM_INR_BASE_PAISE
    if usd and coupon is not None and coupon.discount_type != "percent":
        raise CouponError(RUPEES_ONLY)
    off = discount_for(coupon, base) if coupon is not None else 0
    if base - off < (MIN_BASE_CENTS if usd else MIN_BASE_PAISE):
        raise CouponError(NOT_NOW)
    return {"list_base": base, "discount": off, **breakdown(base - off, currency)}


def current_mode() -> str:
    return "live" if razorpay.live_mode() else "test"


def expires_at_for(day: date | None) -> datetime | None:
    """The coupon works through *day*, India time: it ends at the next
    midnight there."""
    if day is None:
        return None
    return datetime.combine(day + timedelta(days=1), time(0, 0), tzinfo=IST)


def expires_on(when: datetime | None) -> date | None:
    """The last day a coupon works, India time (expires_at_for reversed)."""
    if when is None:
        return None
    return (when.astimezone(IST) - timedelta(microseconds=1)).date()


def is_expired(coupon: Coupon, now: datetime | None = None) -> bool:
    return coupon.expires_at is not None and coupon.expires_at <= (now or utcnow())


def _used(coupon_id: uuid.UUID, mode: str):
    """Payments that paid with the coupon and added Premium, in *mode*
    (test payments made before going live don't use up live places)."""
    return (
        Payment.coupon_id == coupon_id,
        Payment.granted_at.is_not(None),
        Payment.mode == mode,
    )


async def times_used(db: AsyncSession, coupon_id: uuid.UUID, mode: str | None = None) -> int:
    return (
        await db.execute(select(func.count()).select_from(Payment).where(*_used(coupon_id, mode or current_mode())))
    ).scalar_one()


async def check(
    db: AsyncSession, code: str, user_id: uuid.UUID, *, lock: bool = False, currency: str = "INR"
) -> Coupon:
    """The coupon *code* names, if this account may use it now. With
    *lock*, its row stays locked until the caller's transaction ends (the
    order is made under it). Raises CouponError."""
    code = normalize_code(code)
    if not CODE_RE.match(code):
        raise CouponError(NOT_VALID)
    query = select(Coupon).where(Coupon.code == code)
    if lock:
        query = query.with_for_update()
    coupon = (await db.execute(query)).scalar_one_or_none()
    if coupon is None or not coupon.active:
        raise CouponError(NOT_VALID)
    now = utcnow()
    if is_expired(coupon, now):
        raise CouponError(EXPIRED)
    mode = current_mode()
    if coupon.once_per_account:
        mine = (
            await db.execute(
                select(func.count()).select_from(Payment).where(*_used(coupon.id, mode), Payment.user_id == user_id)
            )
        ).scalar_one()
        if mine:
            raise CouponError(ALREADY_USED)
    if coupon.max_uses is not None:
        used = await times_used(db, coupon.id, mode)
        held = (
            await db.execute(
                select(func.count(func.distinct(Payment.user_id))).where(
                    Payment.coupon_id == coupon.id,
                    Payment.granted_at.is_(None),
                    Payment.status == "created",
                    Payment.mode == mode,
                    Payment.created_at > now - HOLD,
                    Payment.user_id != user_id,
                )
            )
        ).scalar_one()
        if used + held >= coupon.max_uses:
            raise CouponError(USED_UP)
    quote(coupon, currency)  # something must be left to pay, in this currency
    return coupon
