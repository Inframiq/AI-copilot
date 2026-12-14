import logging
import uuid
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import func, select
from app.db.session import get_db
from app.db.models import AiRun, DuplicatePayment, Payment, Subscription, utcnow
from app.core.billing import extend_premium
from app.core.security import require_admin
from app.core.credits import PLAN_CREDITS, BILLING_PERIOD, resolve_subscription
from app.core.invoicing import IST
from app.core.supabase_admin import get_supabase_admin, extract_name, list_all_auth_users
from app.schemas.admin import AdminUserOut, PlanUpdateIn, PremiumExtendIn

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
    fields = (
        {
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
    return AdminUserOut(
        id=uuid.UUID(str(auth_user.id)),
        email=auth_user.email,
        name=extract_name(auth_user),
        created_at=auth_user.created_at,
        last_sign_in_at=auth_user.last_sign_in_at,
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
    with the free plan's defaults without creating one."""
    auth_users = list_all_auth_users()

    subs_result = await db.execute(select(Subscription))
    subs_by_user = {sub.user_id: sub for sub in subs_result.scalars().all()}

    return [
        _to_admin_user_out(au, subs_by_user.get(uuid.UUID(str(au.id))))
        for au in auth_users
    ]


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
    sub = await resolve_subscription(db, user_id)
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
    await db.commit()

    return _to_admin_user_out(_get_auth_user_or_404(user_id), sub)


@router.post("/users/{user_id}/credits/refresh", response_model=AdminUserOut)
async def refresh_user_credits(
    user_id: uuid.UUID, user=Depends(require_admin), db: AsyncSession = Depends(get_db)
):
    """Manually tops the user's credits back up to their plan's full
    allotment — for support emergencies, not a substitute for the billing
    refill that already happens automatically each cycle."""
    sub = await resolve_subscription(db, user_id)
    sub.credits_remaining = sub.credits_allotment
    await db.commit()

    return _to_admin_user_out(_get_auth_user_or_404(user_id), sub)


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
    logger.info("premium_extended user_id=%s days=%s by=%s", user_id, body.days, user["sub"])
    return _to_admin_user_out(auth_user, sub)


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
    await db.commit()
    await db.refresh(dup)
    return await _duplicate_out(db, dup)


# ── Analytics: how many AI results were made ─────────────────────────────
# Counts only (the user, 2026-12-09: "just the count is enough"). From
# ai_runs, which starts on the day it shipped; days are India's calendar
# (a fixed +05:30, no daylight saving: needs no time zone database).
_IST_OFFSET = timedelta(hours=5, minutes=30)


class AnalyticsActionOut(BaseModel):
    action: str
    delivered: int
    failed: int
    # USD its runs cost, failed ones included, and how many runs that
    # covers: runs from before migration 068 have no cost on record.
    cost_usd: float = 0
    priced: int = 0


class AnalyticsDayOut(BaseModel):
    day: str  # YYYY-MM-DD, India time
    action: str
    delivered: int
    failed: int


class AnalyticsOut(BaseModel):
    days: int  # 0 = everything on record
    since: str | None  # first day on record, India time
    actions: list[AnalyticsActionOut]
    by_day: list[AnalyticsDayOut]


@router.get("/analytics", response_model=AnalyticsOut)
async def analytics(
    days: int = Query(30, ge=0, le=3660),
    user=Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """AI runs per action - delivered, and failed (refunded: the model was
    paid for, nothing was delivered) - over the last `days` days counting
    today, or everything with days=0; and the same per day."""
    day = func.to_char(func.timezone(_IST_OFFSET, AiRun.created_at), "YYYY-MM-DD")
    delivered = func.count().filter(AiRun.outcome == "delivered")
    failed = func.count().filter(AiRun.outcome == "failed")
    cost = func.coalesce(func.sum(AiRun.cost_usd), 0.0)
    priced = func.count(AiRun.cost_usd)
    where = []
    if days:
        # Midnight in India `days - 1` days ago: days=1 is today alone.
        now = datetime.now(IST)
        start = now.replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=days - 1)
        where.append(AiRun.created_at >= start)
    actions = (
        await db.execute(
            select(AiRun.action, delivered, failed, cost, priced).where(*where).group_by(AiRun.action)
            .order_by(delivered.desc(), AiRun.action)
        )
    ).all()
    by_day = (
        await db.execute(
            select(day, AiRun.action, delivered, failed).where(*where)
            .group_by(day, AiRun.action).order_by(day.desc(), AiRun.action)
        )
    ).all()
    since = (await db.execute(select(func.min(day)))).scalar_one_or_none()
    return AnalyticsOut(
        days=days,
        since=since,
        actions=[
            AnalyticsActionOut(action=a, delivered=d, failed=f, cost_usd=round(float(c), 6), priced=p)
            for a, d, f, c, p in actions
        ],
        by_day=[AnalyticsDayOut(day=x, action=a, delivered=d, failed=f) for x, a, d, f in by_day],
    )
