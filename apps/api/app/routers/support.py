"""Support requests: a signed-in customer's questions and issues, and the
replies (the user, 2026-12-09: "customer should be able to raise requests
if there are any queries or issues", like feedback).

  POST  /support                        raise a request
  GET   /support                        the account's own requests and replies
  POST  /support/seen                   the replies have been read
  POST  /support/{id}/reopen            reopen with a reason (customer)
  GET   /admin/support-requests         every request, open first (admin)
  PATCH /admin/support-requests/{id}    reply, close or reopen (admin)

The customer reads the reply in the same "Need help?" panel they wrote
from. A reply that did not settle it, or a request closed too early, is
reopened there with a reason (the user, 2026-12-18: "currently if closed,
user had to raise a new request"): the reply so far and the reason join the
request's thread, and it waits for a new reply. For payment and credit requests, Admin also shows the account's plan
and recent payments, which is usually what the answer depends on.
"""
import logging
import uuid
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.rate_limit import limiter
from app.core.admin_log import log_action
from app.core.security import get_current_user, require_admin
from app.db.models import Payment, Subscription, SupportRequest, utcnow
from app.db.session import get_db

logger = logging.getLogger("app")
router = APIRouter(prefix="/support", tags=["support"])
# Under /admin so an admin-only account (see main.py) can reach it.
admin_router = APIRouter(prefix="/admin/support-requests", tags=["admin"])

Category = Literal["payment", "account", "credits", "bug", "other"]
# A customer can have this many requests waiting for a reply at once.
MAX_OPEN = 5
MESSAGE_MAX = 4000
# A request reopened this many times is long enough: past it, a new request.
MAX_REOPENS = 10


def _clean(value: str) -> str:
    """Text as typed, without control characters other than line breaks."""
    value = "".join(ch for ch in value if ch in "\n\t" or ch.isprintable())
    return value.strip()


class SupportIn(BaseModel):
    category: Category
    message: str = Field(max_length=MESSAGE_MAX)
    page: str | None = Field(default=None, max_length=255)

    @field_validator("message")
    @classmethod
    def _message(cls, value: str) -> str:
        value = _clean(value)
        if len(value) < 10:
            raise ValueError("Describe the question or issue in at least 10 characters.")
        return value


class ReopenIn(BaseModel):
    reason: str = Field(max_length=MESSAGE_MAX)

    @field_validator("reason")
    @classmethod
    def _reason(cls, value: str) -> str:
        value = _clean(value)
        if len(value) < 10:
            raise ValueError("Say why in at least 10 characters.")
        return value


class ThreadEntry(BaseModel):
    by: Literal["support", "customer"]
    text: str
    at: datetime | None


class SupportOut(BaseModel):
    id: uuid.UUID
    category: str
    message: str
    status: str
    # Earlier replies and the customer's follow-ups, oldest first; `reply`
    # is the latest reply after them.
    thread: list[ThreadEntry]
    reply: str | None
    replied_at: datetime | None
    created_at: datetime
    # A reply the customer hasn't opened the panel to read yet.
    unread: bool


def _out(item: SupportRequest) -> SupportOut:
    return SupportOut(
        id=item.id, category=item.category, message=item.message, status=item.status,
        thread=item.thread or [], reply=item.reply, replied_at=item.replied_at, created_at=item.created_at,
        unread=item.replied_at is not None and (item.reply_seen_at is None or item.reply_seen_at < item.replied_at),
    )


@router.post("", response_model=SupportOut, status_code=status.HTTP_201_CREATED)
@limiter.limit("10/hour")
async def raise_request(
    request: Request, body: SupportIn, user=Depends(get_current_user), db: AsyncSession = Depends(get_db),
):
    uid = uuid.UUID(user["sub"])
    await _check_waiting(db, uid)
    now = utcnow()
    item = SupportRequest(
        user_id=uid, email=user.get("email"), category=body.category, message=body.message,
        page=(body.page or "").strip()[:255] or None, status="open", created_at=now, updated_at=now,
    )
    db.add(item)
    await db.commit()
    await db.refresh(item)
    logger.info("support_request_raised id=%s category=%s", item.id, item.category)
    return _out(item)


async def _check_waiting(db: AsyncSession, uid: uuid.UUID) -> None:
    """At most MAX_OPEN requests wait for a reply at once."""
    waiting = (
        await db.execute(
            select(func.count()).select_from(SupportRequest)
            .where(SupportRequest.user_id == uid, SupportRequest.status == "open")
        )
    ).scalar_one()
    if waiting >= MAX_OPEN:
        raise HTTPException(
            status_code=429,
            detail=f"{MAX_OPEN} requests are already waiting for a reply. Add to one of those after it is answered.",
        )


async def _locked(db: AsyncSession, request_id: uuid.UUID, user_id: uuid.UUID | None = None) -> SupportRequest | None:
    """The request, locked until commit, so a customer's reopening and an
    admin's reply never act on each other's stale copy. With user_id, only
    that account's request."""
    query = select(SupportRequest).where(SupportRequest.id == request_id)
    if user_id is not None:
        query = query.where(SupportRequest.user_id == user_id)
    return (await db.execute(query.with_for_update())).scalar_one_or_none()


@router.post("/{request_id}/reopen", response_model=SupportOut)
@limiter.limit("10/hour")
async def reopen_request(
    request: Request, request_id: uuid.UUID, body: ReopenIn,
    user=Depends(get_current_user), db: AsyncSession = Depends(get_db),
):
    """Reopen an answered or closed request with the reason it is not
    settled. The reply so far and the reason join the thread; the request
    waits for a new reply, as a new one would."""
    uid = uuid.UUID(user["sub"])
    item = await _locked(db, request_id, uid)
    if item is None:
        raise HTTPException(status_code=404, detail="Request not found.")
    if item.status == "open":
        raise HTTPException(status_code=409, detail="This request is already waiting for a reply.")
    thread = list(item.thread or [])
    if sum(1 for entry in thread if entry.get("by") == "customer") >= MAX_REOPENS:
        raise HTTPException(
            status_code=409, detail="This request has been reopened too many times. Raise a new request.",
        )
    await _check_waiting(db, uid)
    now = utcnow()
    if item.reply:
        at = item.replied_at or item.updated_at
        thread.append({"by": "support", "text": item.reply, "at": at.isoformat() if at else None})
    thread.append({"by": "customer", "text": body.reason, "at": now.isoformat()})
    item.thread = thread
    item.reply = None
    item.replied_at = None
    item.reply_seen_at = None
    item.status = "open"
    item.updated_at = now
    await db.commit()
    await db.refresh(item)
    logger.info("support_request_reopened id=%s", item.id)
    return _out(item)


@router.get("", response_model=list[SupportOut])
@limiter.limit("60/minute")
async def my_requests(request: Request, user=Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """The account's own requests, newest first."""
    rows = (
        await db.execute(
            select(SupportRequest)
            .where(SupportRequest.user_id == uuid.UUID(user["sub"]))
            .order_by(SupportRequest.created_at.desc())
            .limit(50)
        )
    ).scalars().all()
    return [_out(item) for item in rows]


@router.post("/seen", status_code=status.HTTP_204_NO_CONTENT)
@limiter.limit("60/minute")
async def replies_seen(request: Request, user=Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Every reply so far has been read."""
    now = utcnow()
    await db.execute(
        update(SupportRequest)
        .where(
            SupportRequest.user_id == uuid.UUID(user["sub"]),
            SupportRequest.replied_at.is_not(None),
            or_(SupportRequest.reply_seen_at.is_(None), SupportRequest.reply_seen_at < SupportRequest.replied_at),
        )
        .values(reply_seen_at=now)
        .execution_options(synchronize_session=False)
    )
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ── admin ────────────────────────────────────────────────────────────────────

class AdminPaymentOut(BaseModel):
    order_id: str
    payment_id: str | None
    status: str
    amount: int
    currency: str
    mode: str
    created_at: datetime | None
    granted_at: datetime | None
    refunded_amount: int
    dispute_status: str | None


class AdminAccountOut(BaseModel):
    plan: str
    status: str
    credits_remaining: int
    current_period_end: datetime | None


class SupportAdminOut(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    email: str | None
    category: str
    message: str
    page: str | None
    status: str
    thread: list[ThreadEntry]
    reply: str | None
    replied_at: datetime | None
    created_at: datetime
    # For payment and credit requests: the account as it stands, and its
    # newest payments.
    account: AdminAccountOut | None = None
    payments: list[AdminPaymentOut] = []


class SupportUpdate(BaseModel):
    status: Literal["open", "answered", "closed"]
    reply: str | None = Field(default=None, max_length=MESSAGE_MAX)


async def _admin_out(db: AsyncSession, item: SupportRequest) -> SupportAdminOut:
    out = SupportAdminOut(
        id=item.id, user_id=item.user_id, email=item.email, category=item.category, message=item.message,
        page=item.page, status=item.status, thread=item.thread or [], reply=item.reply, replied_at=item.replied_at, created_at=item.created_at,
    )
    if item.category in ("payment", "credits"):
        sub = (
            await db.execute(select(Subscription).where(Subscription.user_id == item.user_id))
        ).scalar_one_or_none()
        if sub is not None:
            out.account = AdminAccountOut(
                plan=sub.plan, status=sub.status, credits_remaining=sub.credits_remaining,
                current_period_end=sub.current_period_end,
            )
        payments = (
            await db.execute(
                select(Payment).where(Payment.user_id == item.user_id).order_by(Payment.created_at.desc()).limit(5)
            )
        ).scalars().all()
        out.payments = [
            AdminPaymentOut(
                order_id=p.order_id, payment_id=p.payment_id, status=p.status, amount=p.amount, currency=p.currency,
                mode=p.mode, created_at=p.created_at, granted_at=p.granted_at, refunded_amount=p.refunded_amount,
                dispute_status=p.dispute_status,
            )
            for p in payments
        ]
    return out


@admin_router.get("", response_model=list[SupportAdminOut])
async def list_support_requests(user=Depends(require_admin), db: AsyncSession = Depends(get_db)):
    """Every request: open first, then answered, then closed; newest first."""
    order = {"open": 0, "answered": 1, "closed": 2}
    rows = (
        await db.execute(select(SupportRequest).order_by(SupportRequest.created_at.desc()).limit(500))
    ).scalars().all()
    rows = sorted(rows, key=lambda r: order.get(r.status, 3))
    return [await _admin_out(db, item) for item in rows]


@admin_router.patch("/{request_id}", response_model=SupportAdminOut)
async def update_support_request(
    request_id: uuid.UUID, body: SupportUpdate, user=Depends(require_admin), db: AsyncSession = Depends(get_db),
):
    """Reply, close or reopen. A new reply is shown to the customer as unread."""
    item = await _locked(db, request_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Request not found.")
    reply = _clean(body.reply) if body.reply is not None else None
    if body.status == "answered" and not (reply or item.reply):
        raise HTTPException(status_code=422, detail="Write a reply before marking it answered.")
    now = utcnow()
    if reply and reply != item.reply:
        item.reply = reply
        item.replied_at = now
    item.status = body.status
    item.updated_at = now
    log_action(
        db, user, "support_reopened" if body.status == "open" else f"support_{body.status}", item.user_id,
        f"{item.category.capitalize()} request",
    )
    await db.commit()
    await db.refresh(item)
    return await _admin_out(db, item)
