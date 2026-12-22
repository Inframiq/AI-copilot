"""Admin, Coupons: make, edit, switch off and delete discount codes, and see
who used each one (the user, 2026-12-11). Customers enter them at checkout
(POST /billing/coupon, POST /billing/orders); app.core.coupons holds the
rules.

  GET    /admin/coupons             every coupon, newest first, with its uses
  POST   /admin/coupons             a new coupon
  PATCH  /admin/coupons/{id}        change any of its settings
  DELETE /admin/coupons/{id}        delete it (payments keep its code)
  GET    /admin/coupons/{id}/uses   the payments made with it

A use is a payment that came through and added Premium. Payments keep the
code and the discount they were made with, so an edit applies to checkouts
from then on, and a deleted coupon's payments and invoices stay as they
were.
"""
import uuid
from datetime import date, datetime, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import coupons
from app.core.admin_log import india_day, log_action
from app.core.security import require_admin
from app.db.models import Coupon, Payment, utcnow
from app.db.session import get_db

router = APIRouter(prefix="/admin/coupons", tags=["admin"])

TAKEN = "A coupon with this code already exists."


def _name(value):
    if isinstance(value, str):
        value = " ".join(value.split())
    if not value:
        raise ValueError("Give the coupon a name.")
    return value


def _code(value):
    value = coupons.normalize_code(value or "")
    if not coupons.CODE_RE.match(value):
        raise ValueError(coupons.CODE_RULE)
    return value


class CouponIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    code: str = Field(min_length=1, max_length=64)
    discount_type: Literal["percent", "flat"]
    # A whole percentage, or paise for a flat amount.
    discount_value: int = Field(ge=1, le=10_000_000)
    active: bool = True
    # The last day it works, India time. None: no expiry.
    expires_on: date | None = None
    max_uses: int | None = Field(default=None, ge=1, le=10_000_000)
    once_per_account: bool = True

    _n = field_validator("name")(_name)
    _c = field_validator("code")(_code)


class CouponPatch(BaseModel):
    """Only the fields sent change; send expires_on or max_uses as null to
    remove the limit."""
    name: str | None = Field(default=None, min_length=1, max_length=80)
    code: str | None = Field(default=None, min_length=1, max_length=64)
    discount_type: Literal["percent", "flat"] | None = None
    discount_value: int | None = Field(default=None, ge=1, le=10_000_000)
    active: bool | None = None
    expires_on: date | None = None
    max_uses: int | None = Field(default=None, ge=1, le=10_000_000)
    once_per_account: bool | None = None

    @field_validator("name")
    @classmethod
    def _n(cls, value):
        return None if value is None else _name(value)

    @field_validator("code")
    @classmethod
    def _c(cls, value):
        return None if value is None else _code(value)


class CouponOut(BaseModel):
    id: uuid.UUID
    name: str
    code: str
    discount_type: str
    discount_value: int
    active: bool
    expires_on: date | None
    expired: bool
    max_uses: int | None
    once_per_account: bool
    # Payments made with it that added Premium, with the current keys
    # (test payments before going live are counted apart).
    used: int
    refunded: int
    # Paise off Premium's price today.
    discount: int
    created_at: datetime
    updated_at: datetime


class CouponUseOut(BaseModel):
    payment_id: uuid.UUID
    user_id: uuid.UUID
    email: str | None
    name: str | None
    paid_at: datetime | None
    amount: int
    discount: int
    currency: str
    refunded_amount: int
    mode: str
    order_id: str
    code: str | None


def _out(c: Coupon, used: int, refunded: int) -> CouponOut:
    return CouponOut(
        id=c.id, name=c.name, code=c.code, discount_type=c.discount_type, discount_value=c.discount_value,
        active=c.active, expires_on=coupons.expires_on(c.expires_at), expired=coupons.is_expired(c),
        max_uses=c.max_uses, once_per_account=c.once_per_account, used=used, refunded=refunded,
        discount=coupons.discount_for(c), created_at=c.created_at, updated_at=c.updated_at,
    )


def _settings(c: Coupon) -> dict[str, str]:
    """A coupon's settings in words, for the log."""
    return {
        "name": c.name,
        "code": c.code,
        "discount": f"{c.discount_value}%" if c.discount_type == "percent" else f"₹{c.discount_value / 100:g}",
        "status": "on" if c.active else "off",
        # expires_at is the moment after the last day it works.
        "last day": india_day(c.expires_at - timedelta(seconds=1)) if c.expires_at else "none",
        "maximum uses": str(c.max_uses) if c.max_uses is not None else "none",
        "once per account": "yes" if c.once_per_account else "no",
    }


async def _counts(db: AsyncSession, ids: list[uuid.UUID]) -> dict[uuid.UUID, tuple[int, int]]:
    if not ids:
        return {}
    rows = (
        await db.execute(
            select(
                Payment.coupon_id,
                func.count(),
                func.count().filter(Payment.refunded_amount >= Payment.amount),
            )
            .where(
                Payment.coupon_id.in_(ids),
                Payment.granted_at.is_not(None),
                Payment.mode == coupons.current_mode(),
            )
            .group_by(Payment.coupon_id)
        )
    ).all()
    return {cid: (used, refunded) for cid, used, refunded in rows}


async def _one_out(db: AsyncSession, c: Coupon) -> CouponOut:
    used, refunded = (await _counts(db, [c.id])).get(c.id, (0, 0))
    return _out(c, used, refunded)


def _check_discount(discount_type: str, value: int) -> None:
    problem = coupons.discount_problem(discount_type, value)
    if problem:
        raise HTTPException(status_code=422, detail=problem)


async def _code_free(db: AsyncSession, code: str, other_than: uuid.UUID | None = None) -> None:
    query = select(Coupon.id).where(Coupon.code == code)
    if other_than is not None:
        query = query.where(Coupon.id != other_than)
    if (await db.execute(query)).first() is not None:
        raise HTTPException(status_code=409, detail=TAKEN)


async def _get(db: AsyncSession, coupon_id: uuid.UUID) -> Coupon:
    c = await db.get(Coupon, coupon_id)
    if c is None:
        raise HTTPException(status_code=404, detail="Coupon not found.")
    return c


@router.get("", response_model=list[CouponOut])
async def list_coupons(user=Depends(require_admin), db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(select(Coupon).order_by(Coupon.created_at.desc()))).scalars().all()
    counts = await _counts(db, [c.id for c in rows])
    return [_out(c, *counts.get(c.id, (0, 0))) for c in rows]


@router.post("", response_model=CouponOut, status_code=201)
async def create_coupon(body: CouponIn, user=Depends(require_admin), db: AsyncSession = Depends(get_db)):
    _check_discount(body.discount_type, body.discount_value)
    await _code_free(db, body.code)
    now = utcnow()
    c = Coupon(
        id=uuid.uuid4(), name=body.name, code=body.code, discount_type=body.discount_type,
        discount_value=body.discount_value, active=body.active, expires_at=coupons.expires_at_for(body.expires_on),
        max_uses=body.max_uses, once_per_account=body.once_per_account, created_at=now, updated_at=now,
    )
    db.add(c)
    log_action(db, user, "coupon_created", detail=f"{c.code}: {_settings(c)['discount']} off")
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=409, detail=TAKEN) from None
    return _out(c, 0, 0)


@router.patch("/{coupon_id}", response_model=CouponOut)
async def update_coupon(
    coupon_id: uuid.UUID, body: CouponPatch, user=Depends(require_admin), db: AsyncSession = Depends(get_db),
):
    c = await _get(db, coupon_id)
    before = _settings(c)
    sent = body.model_fields_set
    for field in ("name", "code", "discount_type", "discount_value", "active", "once_per_account"):
        if field in sent and getattr(body, field) is None:
            raise HTTPException(status_code=422, detail=f"{field} can't be empty.")
    if "code" in sent and body.code != c.code:
        await _code_free(db, body.code, other_than=c.id)
        c.code = body.code
    new_type = body.discount_type if "discount_type" in sent else c.discount_type
    new_value = body.discount_value if "discount_value" in sent else c.discount_value
    _check_discount(new_type, new_value)
    c.discount_type, c.discount_value = new_type, new_value
    if "name" in sent:
        c.name = body.name
    if "active" in sent:
        c.active = body.active
    if "once_per_account" in sent:
        c.once_per_account = body.once_per_account
    if "expires_on" in sent:
        c.expires_at = coupons.expires_at_for(body.expires_on)
    if "max_uses" in sent:
        c.max_uses = body.max_uses
    c.updated_at = utcnow()
    changed = [f"{k} {before[k]} to {v}" for k, v in _settings(c).items() if v != before[k]]
    if changed:
        log_action(db, user, "coupon_changed", detail=f"{before['code']}: {', '.join(changed)}")
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=409, detail=TAKEN) from None
    await db.refresh(c)
    return await _one_out(db, c)


@router.delete("/{coupon_id}", status_code=204)
async def delete_coupon(coupon_id: uuid.UUID, user=Depends(require_admin), db: AsyncSession = Depends(get_db)):
    """Gone from the list, and the code stops working at once. Payments made
    with it keep the code and discount on their records and invoices."""
    c = await _get(db, coupon_id)
    await db.delete(c)
    log_action(db, user, "coupon_deleted", detail=c.code)
    await db.commit()
    return Response(status_code=204)


@router.get("/{coupon_id}/uses", response_model=list[CouponUseOut])
async def coupon_uses(coupon_id: uuid.UUID, user=Depends(require_admin), db: AsyncSession = Depends(get_db)):
    """Who paid with it, newest first: test payments too, marked by mode."""
    await _get(db, coupon_id)
    rows = (
        await db.execute(
            select(Payment)
            .where(Payment.coupon_id == coupon_id, Payment.granted_at.is_not(None))
            .order_by(Payment.granted_at.desc())
        )
    ).scalars().all()
    return [
        CouponUseOut(
            payment_id=p.id, user_id=p.user_id, email=p.billing_email, name=p.billing_name, paid_at=p.granted_at,
            amount=p.amount, discount=p.discount, currency=p.currency, refunded_amount=p.refunded_amount,
            mode=p.mode, order_id=p.order_id, code=p.coupon_code,
        )
        for p in rows
    ]
