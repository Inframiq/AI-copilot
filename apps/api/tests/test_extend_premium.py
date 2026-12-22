"""Days added to a paid Premium for an outage (Terms, Section 1), from
Admin. Against a real Postgres, with real grants and refunds."""
import asyncio
from datetime import timedelta
from unittest.mock import MagicMock

import pytest

from app.core.credits import PREMIUM_INR_PAISE
from app.db.models import Subscription, utcnow
from app.routers import admin
from tests.test_admin import admin_auth, make_fake_auth_user, non_admin_auth
from tests.test_billing import (  # noqa: F401 (fixtures)
    USER, Session, call, hook, is_premium, order, rp, set_sub, sub, verify,
)


@pytest.fixture(autouse=True)
def auth_user(monkeypatch):
    monkeypatch.setattr(admin, "_get_auth_user_or_404", MagicMock(return_value=make_fake_auth_user(str(USER))))


async def buy(rp):
    oid = await order()
    pid = rp.pay(oid)
    assert (await verify(oid, pid)).status_code == 200
    return pid


async def extend(days, ends_at, headers=None):
    return await call("POST", f"/admin/users/{USER}/premium/extend", headers=headers or admin_auth(),
                      json={"days": days, "current_period_end": ends_at if isinstance(ends_at, str) else ends_at.isoformat()})


async def refund(rp, pid, amount=PREMIUM_INR_PAISE):
    await hook("refund.processed", {**rp.payments[pid], "amount_refunded": amount})


async def test_only_the_end_date_moves(Session, rp):
    pid = await buy(rp)
    await set_sub(Session, credits_remaining=123)
    before = await sub(Session)
    r = await extend(3, before.current_period_end)
    assert r.status_code == 200 and r.json()["paid"] is True
    after = await sub(Session)
    assert after.current_period_end == before.current_period_end + timedelta(days=3)
    assert after.provider_subscription_id == pid
    for field in ("plan", "status", "provider", "credits_remaining", "credits_allotment", "current_period_start"):
        assert getattr(after, field) == getattr(before, field), field


async def test_the_end_date_the_api_sent_is_accepted_back(Session, rp):
    await buy(rp)
    first = await extend(1, (await sub(Session)).current_period_end)
    assert (await extend(1, first.json()["current_period_end"])).status_code == 200


async def test_a_double_click_adds_the_days_once(Session, rp):
    await buy(rp)
    before = await sub(Session)
    replies = await asyncio.gather(*(extend(3, before.current_period_end) for _ in range(5)))
    assert sorted(r.status_code for r in replies) == [200, 409, 409, 409, 409]
    assert (await sub(Session)).current_period_end == before.current_period_end + timedelta(days=3)


async def test_customers_cannot_extend(Session, rp):
    await buy(rp)
    before = await sub(Session)
    assert (await extend(3, before.current_period_end, non_admin_auth())).status_code == 403
    assert (await sub(Session)).current_period_end == before.current_period_end


@pytest.mark.parametrize("days", [0, -5, 31, 1.5])
async def test_the_number_of_days_is_limited(Session, rp, days):
    await buy(rp)
    before = await sub(Session)
    assert (await extend(days, before.current_period_end)).status_code == 422
    assert (await sub(Session)).current_period_end == before.current_period_end


async def test_a_date_without_a_timezone_is_refused(Session, rp):
    await buy(rp)
    assert (await extend(1, "2027-01-01T00:00:00")).status_code == 422


async def test_free_hand_set_and_ended_premium_are_refused(Session, rp):
    in_ten = utcnow() + timedelta(days=10)
    assert "no paid Premium" in (await extend(3, in_ten)).json()["detail"]  # no row yet
    async with Session() as s:
        s.add(Subscription(user_id=USER, plan="premium", status="active", credits_remaining=5, credits_allotment=500,
                           current_period_start=utcnow(), current_period_end=in_ten))
        await s.commit()
    r = await extend(3, in_ten)
    assert r.status_code == 409 and "no paid Premium" in r.json()["detail"]
    ended = utcnow() - timedelta(hours=1)
    await set_sub(Session, provider="razorpay", current_period_end=ended)
    r = await extend(3, ended)
    assert r.status_code == 409 and "has ended" in r.json()["detail"]
    assert (await sub(Session)).current_period_end == ended


# ── added days and refunds ───────────────────────────────────────────────────

async def test_a_full_refund_ends_premium_with_days_added(Session, rp):
    pid = await buy(rp)
    await extend(5, (await sub(Session)).current_period_end)
    await refund(rp, pid)
    s = await sub(Session)
    assert (s.plan, s.credits_remaining, s.current_period_end) == ("free", 25, None)


async def test_refunding_one_of_two_keeps_the_added_days_and_both_end_it(Session, rp):
    first, second = await buy(rp), await buy(rp)
    before = await sub(Session)
    await extend(5, before.current_period_end)
    await refund(rp, second)
    s = await sub(Session)
    assert is_premium(s) and s.current_period_end == before.current_period_end - timedelta(days=25)
    await refund(rp, first)
    s = await sub(Session)
    assert (s.plan, s.current_period_end) == ("free", None)


async def test_refunding_two_at_once_ends_premium(Session, rp):
    pids = [await buy(rp), await buy(rp)]
    await extend(5, (await sub(Session)).current_period_end)
    await asyncio.gather(*(refund(rp, p) for p in pids))
    s = await sub(Session)
    assert (s.plan, s.current_period_end) == ("free", None)


async def test_a_payment_landing_during_a_refund_is_kept(Session, rp):
    first = await buy(rp)
    oid = await order()
    pid = rp.pay(oid)
    await asyncio.gather(refund(rp, first), verify(oid, pid))
    s = await sub(Session)
    assert is_premium(s) and s.current_period_end > utcnow() + timedelta(days=29)


async def test_premium_set_by_hand_before_paying_survives_the_refund(Session, rp):
    by_hand = utcnow() + timedelta(days=10)
    async with Session() as s:
        s.add(Subscription(user_id=USER, plan="premium", status="active", credits_remaining=50, credits_allotment=500,
                           current_period_start=utcnow() - timedelta(days=20), current_period_end=by_hand))
        await s.commit()
    pid = await buy(rp)
    await refund(rp, pid)
    s = await sub(Session)
    assert (s.plan, s.current_period_end, s.credits_remaining) == ("premium", by_hand, 50)
