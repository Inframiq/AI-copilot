"""Premium payments (Razorpay Standard Checkout; the user, 2026-12-08: "when
payment successful then only pro"). Against a real Postgres; Razorpay's
API is replaced, its signatures are computed for real.

Premium is added only when the checkout's signature checks out against the
order id stored here AND Razorpay says the payment was captured for this
order's exact amount and currency - once, whichever path reports first.
"""
import asyncio
import hashlib
import hmac
import json
import logging
import re
import uuid
from datetime import timedelta
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select, text, update
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.core.config import settings
from app.core.credits import PLAN_CREDITS, PREMIUM_INR_PAISE
from app.core.rate_limit import limiter
from app.db.models import DuplicatePayment, Payment, Subscription, utcnow
from app.db.session import get_db
from app.main import app
from app.services import razorpay
from tests.test_resume_limit import USER, auth

KEY_SECRET = "test_key_secret_123"  # pragma: allowlist secret (made up, tests only)
HOOK_SECRET = "test_webhook_secret_456"  # pragma: allowlist secret (made up, tests only)
OTHER = uuid.UUID("00000000-0000-0000-0000-0000000000b2")


@pytest.fixture
async def Session(pg_uri, monkeypatch):
    engine = create_async_engine(pg_uri)
    from app.db.session import Base
    async with engine.begin() as conn:
        await conn.run_sync(lambda c: Base.metadata.create_all(c, checkfirst=True))
        await conn.execute(text("TRUNCATE duplicate_payments, invoices, invoice_counters, payments, subscriptions"))
    Session = async_sessionmaker(engine, expire_on_commit=False)

    async def real_db():
        async with Session() as s:
            yield s

    app.dependency_overrides[get_db] = real_db
    limiter.reset()
    monkeypatch.setattr(settings, "razorpay_key_id", "rzp_test_abc123")
    monkeypatch.setattr(settings, "razorpay_key_secret", KEY_SECRET)
    monkeypatch.setattr(settings, "razorpay_webhook_secret", HOOK_SECRET)
    # Test keys sell to nobody unless named (the section "test keys" below).
    monkeypatch.setattr(settings, "razorpay_test_buyers", "*")
    yield Session
    app.dependency_overrides.pop(get_db, None)
    await engine.dispose()


class FakeRazorpay:
    """Razorpay's side: orders it made, and what it says about payments."""

    def __init__(self, monkeypatch):
        self.n = 0
        self.payments: dict[str, dict] = {}
        self.captured_with: list[tuple] = []
        self.asked_about: list[str] = []  # orders whose payments were listed
        self.disputes: dict[str, dict] = {}
        monkeypatch.setattr(razorpay, "create_order", self.create_order)
        monkeypatch.setattr(razorpay, "fetch_payment", self.fetch_payment)
        monkeypatch.setattr(razorpay, "capture_payment", self.capture_payment)
        monkeypatch.setattr(razorpay, "order_payments", self.order_payments)
        monkeypatch.setattr(razorpay, "fetch_dispute", self.fetch_dispute)

    async def create_order(self, amount, currency, receipt, notes):
        self.n += 1
        return {"id": f"order_Test{self.n:06d}", "amount": amount, "currency": currency}

    def pay(self, order_id, status="captured", amount=PREMIUM_INR_PAISE, currency="INR", pid=None):
        pid = pid or f"pay_Test{len(self.payments) + 1:06d}"
        self.payments[pid] = {"id": pid, "order_id": order_id, "amount": amount, "currency": currency, "status": status}
        return pid

    async def fetch_payment(self, pid):
        return dict(self.payments[pid])

    async def capture_payment(self, pid, amount, currency):
        self.captured_with.append((pid, amount, currency))
        self.payments[pid]["status"] = "captured"
        return dict(self.payments[pid])

    def dispute(self, pid, status="open", amount=PREMIUM_INR_PAISE, deducted=0, did=None):
        did = did or f"disp_Test{len(self.disputes) + 1:06d}"
        self.disputes[did] = {"id": did, "entity": "dispute", "payment_id": pid, "amount": amount,
                              "currency": "INR", "amount_deducted": deducted, "status": status,
                              "phase": "chargeback", "reason_code": "goods_or_services_not_received"}
        return did

    async def fetch_dispute(self, did):
        return dict(self.disputes[did])

    async def order_payments(self, order_id):
        self.asked_about.append(order_id)
        return [dict(p) for p in self.payments.values() if p["order_id"] == order_id]


@pytest.fixture
def rp(monkeypatch):
    return FakeRazorpay(monkeypatch)


def sign(order_id, pid, secret=KEY_SECRET):
    return hmac.new(secret.encode(), f"{order_id}|{pid}".encode(), hashlib.sha256).hexdigest()


async def call(method, path, user=USER, **kw):
    headers = kw.pop("headers", None) or (auth() if user == USER else _auth_for(user))
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        return await c.request(method, path, headers=headers, **kw)


def _auth_for(user):
    import time
    import jwt as pyjwt
    payload = {"sub": str(user), "email": "o@t.com", "aud": "authenticated", "exp": int(time.time()) + 3600}
    return {"Authorization": f"Bearer {pyjwt.encode(payload, settings.supabase_jwt_secret, algorithm='HS256')}"}


async def order(user=USER):
    r = await call("POST", "/billing/orders", user)
    assert r.status_code == 201, r.text
    return r.json()["order_id"]


async def verify(order_id, pid, signature=None, user=USER):
    return await call("POST", "/billing/verify", user, json={
        "razorpay_order_id": order_id, "razorpay_payment_id": pid,
        "razorpay_signature": signature or sign(order_id, pid),
    })


async def hook(event, entity, secret=HOOK_SECRET):
    body = json.dumps({"event": event, "payload": {"payment": {"entity": entity}}}).encode()
    sig = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        return await c.post("/billing/webhook", content=body,
                            headers={"X-Razorpay-Signature": sig, "Content-Type": "application/json"})


async def dispute_hook(event, payment_entity, dispute_entity, secret=HOOK_SECRET):
    """A payment.dispute.* event as Razorpay sends it: the payment and the dispute."""
    body = json.dumps({"event": event, "contains": ["payment", "dispute"], "payload": {
        "payment": {"entity": payment_entity}, "dispute": {"entity": dispute_entity}}}).encode()
    sig = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        return await c.post("/billing/webhook", content=body,
                            headers={"X-Razorpay-Signature": sig, "Content-Type": "application/json"})


async def sub(Session, user=USER):
    async with Session() as s:
        return (await s.execute(select(Subscription).where(Subscription.user_id == user))).scalar_one_or_none()


async def payment(Session, order_id):
    async with Session() as s:
        return (await s.execute(select(Payment).where(Payment.order_id == order_id))).scalar_one()


def is_premium(s):
    return s is not None and s.plan == "premium" and s.provider == "razorpay"


# ── the price is the server's ────────────────────────────────────────────────

async def test_an_order_is_for_the_servers_price_whatever_the_browser_sends(Session, rp):
    r = await call("POST", "/billing/orders", json={"amount": 100, "currency": "USD", "plan": "x"})
    assert r.status_code == 201
    body = r.json()
    assert (body["amount"], body["currency"], body["key_id"]) == (PREMIUM_INR_PAISE, "INR", "rzp_test_abc123")
    row = await payment(Session, body["order_id"])
    assert (row.amount, row.currency, row.status, row.user_id) == (PREMIUM_INR_PAISE, "INR", "created", USER)
    assert not is_premium(await sub(Session))  # an order alone adds nothing
    assert KEY_SECRET not in r.text and HOOK_SECRET not in r.text


async def test_without_keys_nothing_is_sold(Session, rp, monkeypatch):
    monkeypatch.setattr(settings, "razorpay_key_secret", "")
    assert (await call("POST", "/billing/orders")).status_code == 503


# ── success, and only success ────────────────────────────────────────────────

async def test_a_captured_payment_with_a_good_signature_adds_premium(Session, rp):
    oid = await order()
    pid = rp.pay(oid)
    r = await verify(oid, pid)
    assert r.status_code == 200 and r.json()["status"] == "paid"
    s = await sub(Session)
    # Free's one-time credits stay, the payment's go on top.
    assert is_premium(s) and s.credits_remaining == PLAN_CREDITS["free"] + PLAN_CREDITS["premium"] == s.credits_allotment
    assert s.provider_subscription_id == pid
    assert timedelta(days=29, hours=23) < s.current_period_end - s.current_period_start <= timedelta(days=30)
    row = await payment(Session, oid)
    assert (row.status, row.payment_id) == ("paid", pid) and row.granted_at is not None
    assert r.json()["subscription"]["plan"] == "premium" and r.json()["subscription"]["paid"] is True
    assert r.json()["subscription"]["renews"] is False


async def test_a_bad_signature_adds_nothing(Session, rp):
    oid = await order()
    pid = rp.pay(oid)
    r = await verify(oid, pid, signature=sign(oid, pid, secret="wrong"))
    assert r.status_code == 400
    assert not is_premium(await sub(Session))
    assert (await payment(Session, oid)).status == "created"


async def test_a_signature_for_another_order_adds_nothing(Session, rp):
    mine, theirs = await order(), await order()
    pid = rp.pay(theirs)
    r = await verify(mine, pid, signature=sign(theirs, pid))
    assert r.status_code == 400
    assert not is_premium(await sub(Session))


async def test_someone_elses_order_cant_be_verified(Session, rp):
    theirs = await order(OTHER)
    pid = rp.pay(theirs)
    r = await verify(theirs, pid)  # as USER, with a valid signature
    assert r.status_code == 404
    assert not is_premium(await sub(Session)) and not is_premium(await sub(Session, OTHER))


@pytest.mark.parametrize("change", [
    {"amount": 100}, {"currency": "USD"}, {"order_id": "order_Elsewhere1"}, {"status": "failed"}, {"status": "created"},
])
async def test_a_signed_payment_razorpay_doesnt_confirm_adds_nothing(Session, rp, change):
    oid = await order()
    pid = rp.pay(oid)
    rp.payments[pid].update(change)
    r = await verify(oid, pid)
    assert r.status_code == 200 and r.json()["status"] != "paid"
    assert not is_premium(await sub(Session))


async def test_an_authorized_payment_is_captured_for_the_orders_amount_then_granted(Session, rp):
    oid = await order()
    pid = rp.pay(oid, status="authorized")
    r = await verify(oid, pid)
    assert r.json()["status"] == "paid"
    assert rp.captured_with == [(pid, PREMIUM_INR_PAISE, "INR")]
    assert is_premium(await sub(Session))


async def test_a_failed_payment_says_so_and_the_order_can_still_be_paid(Session, rp):
    oid = await order()
    failed = rp.pay(oid, status="failed")
    r = await verify(oid, failed)
    assert r.json()["status"] == "failed" and not is_premium(await sub(Session))
    ok = rp.pay(oid)  # Checkout's retry, on the same order
    assert (await verify(oid, ok)).json()["status"] == "paid"
    assert is_premium(await sub(Session))


# ── once ─────────────────────────────────────────────────────────────────────

async def test_reporting_a_payment_again_grants_nothing_more(Session, rp):
    oid = await order()
    pid = rp.pay(oid)
    await verify(oid, pid)
    async with Session() as s:
        await s.execute(update(Subscription).where(Subscription.user_id == USER).values(credits_remaining=123))
        await s.commit()
    await verify(oid, pid)
    await hook("payment.captured", rp.payments[pid])
    await call("GET", f"/billing/orders/{oid}")
    assert (await sub(Session)).credits_remaining == 123


async def test_the_handler_and_the_webhook_at_once_grant_once(Session, rp, caplog):
    oid = await order()
    pid = rp.pay(oid)
    caplog.set_level(logging.INFO, logger="app")
    results = await asyncio.gather(*[verify(oid, pid) for _ in range(3)],
                                   *[hook("payment.captured", rp.payments[pid]) for _ in range(3)])
    assert all(r.status_code == 200 for r in results)
    assert sum("premium_granted" in r.message for r in caplog.records) == 1
    assert is_premium(await sub(Session))


# ── webhooks ─────────────────────────────────────────────────────────────────

async def test_a_webhook_with_a_bad_signature_is_refused(Session, rp):
    oid = await order()
    pid = rp.pay(oid)
    r = await hook("payment.captured", rp.payments[pid], secret="wrong")  # pragma: allowlist secret
    assert r.status_code == 400
    assert not is_premium(await sub(Session))


@pytest.mark.parametrize("headers", [
    {}, {"X-Razorpay-Signature": ""}, {"X-Razorpay-Signature": "not-hex"},
    {"Authorization": "Bearer anything"},
])
async def test_an_unsigned_webhook_is_refused_whatever_else_it_carries(Session, rp, headers):
    """The webhook is the one billing route without a sign-in (the token
    guards list it as public): Razorpay's signature is its only way in."""
    oid = await order()
    pid = rp.pay(oid)
    body = json.dumps({"event": "payment.captured", "payload": {"payment": {"entity": rp.payments[pid]}}}).encode()
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        r = await c.post("/billing/webhook", content=body, headers={"Content-Type": "application/json", **headers})
    assert r.status_code == 400
    assert not is_premium(await sub(Session))
    assert (await payment(Session, oid)).status == "created"


async def test_the_key_secret_doesnt_sign_webhooks(Session, rp):
    oid = await order()
    pid = rp.pay(oid)
    assert (await hook("payment.captured", rp.payments[pid], secret=KEY_SECRET)).status_code == 400


async def test_a_signed_webhook_for_a_captured_payment_grants_premium(Session, rp):
    oid = await order()
    pid = rp.pay(oid)
    assert (await hook("payment.captured", rp.payments[pid])).status_code == 200
    assert is_premium(await sub(Session))


async def test_a_webhook_for_the_wrong_amount_or_an_unknown_order_grants_nothing(Session, rp):
    oid = await order()
    pid = rp.pay(oid, amount=100)
    assert (await hook("payment.captured", rp.payments[pid])).status_code == 200
    assert (await hook("payment.captured", {**rp.payments[pid], "amount": PREMIUM_INR_PAISE,
                                            "order_id": "order_NotOurs01"})).status_code == 200
    assert not is_premium(await sub(Session))


async def test_a_late_captured_event_for_a_refunded_payment_grants_nothing(Session, rp):
    oid = await order()
    pid = rp.pay(oid)
    stale = dict(rp.payments[pid])  # the event as Razorpay sent it
    rp.payments[pid]["status"] = "refunded"  # refunded before the event landed
    assert (await hook("payment.captured", stale)).status_code == 200
    assert not is_premium(await sub(Session))


async def set_sub(Session, **values):
    async with Session() as s:
        await s.execute(update(Subscription).where(Subscription.user_id == USER).values(**values))
        await s.commit()


async def test_a_full_refund_ends_premium_and_a_partial_one_doesnt(Session, rp):
    oid = await order()
    pid = rp.pay(oid)
    await verify(oid, pid)
    await hook("refund.processed", {**rp.payments[pid], "amount_refunded": 20000})
    assert is_premium(await sub(Session))
    assert (await payment(Session, oid)).refunded_amount == 20000
    await hook("refund.processed", {**rp.payments[pid], "amount_refunded": PREMIUM_INR_PAISE})
    s = await sub(Session)
    assert (s.plan, s.credits_remaining, s.current_period_end) == ("free", PLAN_CREDITS["free"], None)
    assert (await payment(Session, oid)).status == "refunded"


async def test_refunding_one_of_two_payments_takes_back_only_its_credits_and_days(Session, rp):
    first = await order()
    p1 = rp.pay(first)
    await verify(first, p1)
    second = await order()
    p2 = rp.pay(second)
    await verify(second, p2)
    before = await sub(Session)
    await hook("refund.processed", {**rp.payments[p1], "amount_refunded": PREMIUM_INR_PAISE})
    s = await sub(Session)
    assert is_premium(s) and s.provider_subscription_id == p2
    assert s.credits_remaining == before.credits_remaining - PLAN_CREDITS["premium"]
    assert s.current_period_end == before.current_period_end - timedelta(days=30)
    # The same refund reported again takes nothing more.
    await hook("refund.processed", {**rp.payments[p1], "amount_refunded": PREMIUM_INR_PAISE})
    assert (await sub(Session)).credits_remaining == s.credits_remaining


async def test_a_refund_never_takes_the_balance_below_nothing(Session, rp):
    oid = await order()
    pid = rp.pay(oid)
    second = await order()
    await verify(oid, pid)
    await verify(second, rp.pay(second))
    await set_sub(Session, credits_remaining=100)  # most of it spent
    await hook("refund.processed", {**rp.payments[pid], "amount_refunded": PREMIUM_INR_PAISE})
    s = await sub(Session)
    assert is_premium(s) and s.credits_remaining == PLAN_CREDITS["free"]


async def test_a_refund_after_premium_ended_changes_nothing(Session, rp):
    oid = await order()
    pid = rp.pay(oid)
    await verify(oid, pid)
    await set_sub(Session, current_period_end=utcnow() - timedelta(seconds=1))
    await call("GET", "/me/subscription")  # ends it: Free, nothing left
    await set_sub(Session, credits_remaining=9)
    await hook("refund.processed", {**rp.payments[pid], "amount_refunded": PREMIUM_INR_PAISE})
    s = await sub(Session)
    assert (s.plan, s.credits_remaining) == ("free", 9)


# ── the period ───────────────────────────────────────────────────────────────

async def test_a_paid_period_ends_on_free_and_premiums_credits_expire(Session, rp):
    oid = await order()
    await verify(oid, rp.pay(oid))
    async with Session() as s:
        await s.execute(update(Subscription).where(Subscription.user_id == USER)
                        .values(current_period_end=utcnow() - timedelta(seconds=1)))
        await s.commit()
    r = await call("GET", "/me/subscription")
    assert (r.json()["plan"], r.json()["credits_remaining"], r.json()["current_period_end"]) == ("free", PLAN_CREDITS["free"], None)


async def test_premium_set_by_hand_still_refills(Session, rp):
    async with Session() as s:
        s.add(Subscription(user_id=USER, plan="premium", status="active", credits_remaining=3,
                           credits_allotment=PLAN_CREDITS["premium"], provider=None,
                           current_period_start=utcnow() - timedelta(days=31),
                           current_period_end=utcnow() - timedelta(days=1)))
        await s.commit()
    r = await call("GET", "/me/subscription")
    assert (r.json()["plan"], r.json()["credits_remaining"], r.json()["renews"]) == ("premium", PLAN_CREDITS["premium"], True)


async def test_upgrading_keeps_the_free_credits_left(Session, rp):
    """The user's case, 2026-12-08: 13 credits left on Free, then 600 paid
    for, and the 13 were gone."""
    await call("GET", "/me/subscription")  # the Free row
    await set_sub(Session, credits_remaining=13)
    oid = await order()
    await verify(oid, rp.pay(oid))
    s = await sub(Session)
    assert s.credits_remaining == 13 + PLAN_CREDITS["premium"] == s.credits_allotment


async def test_renewing_early_adds_the_credits_and_the_days(Session, rp):
    first = await order()
    await verify(first, rp.pay(first))
    start, end = utcnow() - timedelta(days=20), utcnow() + timedelta(days=10)
    await set_sub(Session, credits_remaining=200, current_period_start=start, current_period_end=end)
    second = await order()
    await verify(second, rp.pay(second))
    s = await sub(Session)
    assert s.credits_remaining == 200 + PLAN_CREDITS["premium"] == s.credits_allotment
    assert s.current_period_end == end + timedelta(days=30)  # 10 days left + 30
    assert s.current_period_start == start


async def test_buying_after_premium_ended_carries_only_the_free_credits(Session, rp):
    first = await order()
    await verify(first, rp.pay(first))
    await set_sub(Session, credits_remaining=300, current_period_end=utcnow() - timedelta(minutes=1))
    second = await order()
    await verify(second, rp.pay(second))
    s = await sub(Session)
    assert s.credits_remaining == PLAN_CREDITS["free"] + PLAN_CREDITS["premium"]
    assert timedelta(days=29, hours=23) < s.current_period_end - utcnow() <= timedelta(days=30)


async def test_credits_spent_while_a_payment_lands_are_all_counted(Session, rp):
    """Real Postgres: the grant adds to the balance as it stands, so spends
    racing it are never overwritten."""
    from app.core.credits import CREDIT_COSTS, spend_credits
    await call("GET", "/me/subscription")
    await set_sub(Session, credits_remaining=40)
    oid = await order()
    pid = rp.pay(oid)

    async def spend():
        async with Session() as db:
            await spend_credits(db, USER, "analyze")
            await db.commit()

    await asyncio.gather(verify(oid, pid), *[spend() for _ in range(4)])
    s = await sub(Session)
    assert s.credits_remaining == 40 + PLAN_CREDITS["premium"] - 4 * CREDIT_COSTS["analyze"]


async def test_the_status_poll_finishes_a_payment_the_handler_never_reported(Session, rp):
    oid = await order()
    rp.pay(oid)
    r = await call("GET", f"/billing/orders/{oid}")
    assert r.json()["status"] == "paid" and is_premium(await sub(Session))
    assert (await call("GET", f"/billing/orders/{oid}", OTHER)).status_code == 404



# ── test keys take no money ──────────────────────────────────────────────────
# A test-mode payment always "succeeds" with Razorpay's test card and moves
# no money. On a server running test keys it must not add real Premium,
# except for the testers named in RAZORPAY_TEST_BUYERS.

def test_by_default_test_keys_sell_to_nobody():
    from app.core.config import Settings
    assert Settings.model_fields["razorpay_test_buyers"].default == ""


async def test_with_test_keys_only_named_testers_can_start_a_payment(Session, rp, monkeypatch):
    monkeypatch.setattr(settings, "razorpay_test_buyers", "")
    r = await call("POST", "/billing/orders")
    assert r.status_code == 503 and rp.n == 0  # Razorpay was never asked
    monkeypatch.setattr(settings, "razorpay_test_buyers", "someone@else.com, T@T.com ")
    assert (await call("POST", "/billing/orders")).status_code == 201          # t@t.com is named
    assert (await call("POST", "/billing/orders", OTHER)).status_code == 503   # o@t.com is not


@pytest.mark.parametrize("via", ["verify", "webhook", "poll", "reconcile"])
async def test_a_test_payment_adds_nothing_for_anyone_else(Session, rp, monkeypatch, via):
    """The order was made while the tester was allowed (or before the rule):
    paying it in test mode still adds nothing once they are not."""
    oid = await order()
    pid = rp.pay(oid)
    monkeypatch.setattr(settings, "razorpay_test_buyers", "")
    if via == "verify":
        assert (await verify(oid, pid)).json()["status"] == "created"
    elif via == "webhook":
        assert (await hook("payment.captured", rp.payments[pid])).status_code == 200
    elif via == "poll":
        assert (await call("GET", f"/billing/orders/{oid}")).json()["status"] == "created"
    else:
        assert (await call("POST", "/billing/reconcile")).json()["granted"] is False
    assert not is_premium(await sub(Session))
    assert (await payment(Session, oid)).granted_at is None


async def test_live_keys_sell_to_everyone(Session, rp, monkeypatch):
    monkeypatch.setattr(settings, "razorpay_key_id", "rzp_live_abc123")
    monkeypatch.setattr(settings, "razorpay_test_buyers", "")
    oid = await order()
    assert (await verify(oid, rp.pay(oid))).json()["status"] == "paid"
    assert (await payment(Session, oid)).mode == "live" and is_premium(await sub(Session))


# ── a payment nobody reported ────────────────────────────────────────────────
# The tab was closed on the bank's page and the webhook has not arrived:
# opening the app again finishes it (POST /billing/reconcile).

async def test_opening_the_app_finishes_a_payment_nobody_reported(Session, rp):
    oid = await order()
    rp.pay(oid)
    r = await call("POST", "/billing/reconcile")
    assert r.status_code == 200 and r.json()["granted"] is True
    assert r.json()["subscription"]["plan"] == "premium"
    s = await sub(Session)
    assert is_premium(s) and s.credits_remaining == PLAN_CREDITS["free"] + PLAN_CREDITS["premium"]
    # Asked again, nothing is open, so Razorpay is not asked and nothing is added.
    rp.asked_about.clear()
    r = await call("POST", "/billing/reconcile")
    assert r.json() == {"granted": False, "subscription": None} and rp.asked_about == []
    assert (await sub(Session)).credits_remaining == s.credits_remaining


async def test_reconcile_with_no_orders_never_asks_razorpay(Session, rp):
    assert (await call("POST", "/billing/reconcile")).json()["granted"] is False
    assert rp.asked_about == []
    assert await sub(Session) is None  # nor does it make a row


async def test_reconcile_adds_nothing_for_an_order_that_was_never_paid(Session, rp):
    abandoned = await order()
    failed = await order()
    rp.pay(failed, status="failed")
    assert (await call("POST", "/billing/reconcile")).json()["granted"] is False
    assert sorted(rp.asked_about) == sorted([abandoned, failed])
    assert not is_premium(await sub(Session))
    assert (await payment(Session, failed)).status == "failed"
    rp.pay(failed)  # the bank confirms the retry late
    assert (await call("POST", "/billing/reconcile")).json()["granted"] is True


async def test_reconcile_is_for_the_accounts_own_recent_orders_only(Session, rp):
    theirs = await order(OTHER)
    rp.pay(theirs)
    old = await order()
    rp.pay(old)
    async with Session() as s:
        await s.execute(update(Payment).where(Payment.order_id == old)
                        .values(created_at=utcnow() - timedelta(days=2, minutes=1)))
        await s.commit()
    assert (await call("POST", "/billing/reconcile")).json()["granted"] is False
    assert rp.asked_about == []  # not someone else's, not one past the window
    assert not is_premium(await sub(Session)) and not is_premium(await sub(Session, OTHER))
    # The old one is still finished by its own status check or a late webhook.
    assert (await call("GET", f"/billing/orders/{old}")).json()["status"] == "paid"


async def test_reconcile_looks_at_the_newest_few_orders(Session, rp):
    orders = [await order() for _ in range(5)]
    async with Session() as s:
        for age, oid in enumerate(reversed(orders)):
            await s.execute(update(Payment).where(Payment.order_id == oid)
                            .values(created_at=utcnow() - timedelta(minutes=age)))
        await s.commit()
    await call("POST", "/billing/reconcile")
    assert rp.asked_about == list(reversed(orders))[:3]


async def test_two_unreported_payments_are_both_added(Session, rp):
    first, second = await order(), await order()
    rp.pay(first)
    rp.pay(second)
    assert (await call("POST", "/billing/reconcile")).json()["granted"] is True
    s = await sub(Session)
    assert s.credits_remaining == PLAN_CREDITS["free"] + 2 * PLAN_CREDITS["premium"]
    assert timedelta(days=59, hours=23) < s.current_period_end - s.current_period_start <= timedelta(days=60)


async def test_reconcile_survives_razorpay_being_down(Session, rp, monkeypatch):
    oid = await order()
    rp.pay(oid)

    async def down(_order_id):
        raise razorpay.RazorpayError("Razorpay unreachable (test).")

    monkeypatch.setattr(razorpay, "order_payments", down)
    r = await call("POST", "/billing/reconcile")
    assert r.status_code == 200 and r.json()["granted"] is False
    assert not is_premium(await sub(Session))


# ── more events, in any order ────────────────────────────────────────────────

@pytest.mark.parametrize("event", ["order.paid", "payment.authorized"])
async def test_the_other_success_events_grant_too(Session, rp, event):
    oid = await order()
    pid = rp.pay(oid, status="authorized" if event == "payment.authorized" else "captured")
    assert (await hook(event, rp.payments[pid])).status_code == 200
    assert is_premium(await sub(Session))
    assert (await payment(Session, oid)).payment_id == pid


async def test_a_failed_event_after_the_payment_succeeded_changes_nothing(Session, rp):
    oid = await order()
    failed = rp.pay(oid, status="failed")
    pid = rp.pay(oid)
    await verify(oid, pid)
    before = await sub(Session)
    assert (await hook("payment.failed", rp.payments[failed])).status_code == 200
    row = await payment(Session, oid)
    assert (row.status, row.payment_id) == ("paid", pid)
    assert (await sub(Session)).credits_remaining == before.credits_remaining and is_premium(await sub(Session))


async def test_a_refund_of_another_attempt_on_the_order_takes_nothing_back(Session, rp):
    """A second attempt the bank confirmed late is refunded by Razorpay: the
    payment that was granted stands."""
    oid = await order()
    pid = rp.pay(oid)
    await verify(oid, pid)
    other = rp.pay(oid, pid="pay_LateAttempt01")
    await hook("refund.processed", {**rp.payments[other], "amount_refunded": PREMIUM_INR_PAISE})
    row = await payment(Session, oid)
    assert (row.status, row.refunded_amount) == ("paid", 0) and is_premium(await sub(Session))


async def test_a_refund_of_a_payment_that_never_added_premium_changes_nothing(Session, rp):
    oid = await order()
    pid = rp.pay(oid)
    await call("GET", "/me/subscription")
    await hook("refund.processed", {**rp.payments[pid], "amount_refunded": PREMIUM_INR_PAISE})
    row = await payment(Session, oid)
    assert (row.status, row.refunded_amount, row.granted_at) == ("created", 0, None)
    s = await sub(Session)
    assert (s.plan, s.credits_remaining) == ("free", PLAN_CREDITS["free"])
    assert (await call("GET", "/billing/invoices")).json() == []  # no credit note without an invoice


async def test_partial_refunds_reported_out_of_order_never_lower_the_total(Session, rp):
    oid = await order()
    pid = rp.pay(oid)
    await verify(oid, pid)
    await hook("refund.processed", {**rp.payments[pid], "amount_refunded": 30000})  # the second, first
    await hook("refund.processed", {**rp.payments[pid], "amount_refunded": 10000})  # the first, late
    row = await payment(Session, oid)
    assert (row.refunded_amount, row.status) == (30000, "paid") and is_premium(await sub(Session))
    notes = [d for d in (await call("GET", "/billing/invoices")).json() if d["kind"] == "credit_note"]
    assert sum(d["total"] for d in notes) == 30000


async def test_a_webhook_refused_for_want_of_a_secret_is_retried_by_razorpay(Session, rp, monkeypatch):
    oid = await order()
    pid = rp.pay(oid)
    monkeypatch.setattr(settings, "razorpay_webhook_secret", "")
    assert (await hook("payment.captured", rp.payments[pid])).status_code == 503  # not 200: Razorpay sends it again
    assert not is_premium(await sub(Session))


async def test_the_webhook_issues_an_invoice_the_handler_could_not(Session, rp, monkeypatch):
    from app.core import invoicing
    from app.db.models import Invoice
    real = invoicing.tax_lines
    monkeypatch.setattr(invoicing, "tax_lines", lambda *a: (_ for _ in ()).throw(RuntimeError("boom")))
    oid = await order()
    pid = rp.pay(oid)
    assert (await verify(oid, pid)).json()["status"] == "paid"  # Premium all the same
    async with Session() as s:
        assert (await s.execute(select(Invoice))).scalars().all() == []
    monkeypatch.setattr(invoicing, "tax_lines", real)
    rp.asked_about.clear()
    await hook("payment.captured", rp.payments[pid])
    async with Session() as s:
        [inv] = (await s.execute(select(Invoice))).scalars().all()
    assert inv.kind == "invoice" and inv.total == PREMIUM_INR_PAISE
    assert (await sub(Session)).credits_remaining == PLAN_CREDITS["free"] + PLAN_CREDITS["premium"]


async def test_an_account_deleted_before_its_refund_arrives_breaks_nothing(Session, rp):
    oid = await order()
    pid = rp.pay(oid)
    await verify(oid, pid)
    async with Session() as s:
        await s.execute(Subscription.__table__.delete().where(Subscription.user_id == USER))
        await s.commit()
    r = await hook("refund.processed", {**rp.payments[pid], "amount_refunded": PREMIUM_INR_PAISE})
    assert r.status_code == 200
    assert (await payment(Session, oid)).status == "refunded"  # the record is kept and marked



# ── chargebacks ──────────────────────────────────────────────────────────────
# The user, 2026-12-09: "do the chargeback handling". Refund Policy section
# 6: paid features pause while a dispute is open; won, they come back; lost
# (the bank gave the money back), the payment counts as refunded.

async def disputed(Session, rp, status="open", **kw):
    oid = await order()
    pid = rp.pay(oid)
    await verify(oid, pid)
    did = rp.dispute(pid, status=status, **kw)
    return oid, pid, did


async def raise_event(rp, pid, did, event):
    """Razorpay's event for the dispute as it stands in rp now."""
    return await dispute_hook(event, rp.payments[pid], rp.disputes[did])


async def can_spend(Session, user=USER):
    from fastapi import HTTPException
    from app.core.credits import spend_credits
    async with Session() as db:
        try:
            await spend_credits(db, user, "analyze")
            await db.commit()
            return True
        except HTTPException as exc:
            assert exc.status_code == 402
            return exc.detail


async def test_an_open_chargeback_pauses_paid_features(Session, rp):
    oid, pid, did = await disputed(Session, rp)
    assert (await raise_event(rp, pid, did, "payment.dispute.created")).status_code == 200
    s = await sub(Session)
    assert s.status == "paused" and is_premium(s)  # paused, nothing taken yet
    assert (await payment(Session, oid)).dispute_status == "open"
    assert await can_spend(Session) == "Paid features are paused while a payment dispute on this account is open."
    r = await call("POST", "/billing/orders")
    assert r.status_code == 409 and "dispute" in r.json()["detail"]


async def test_a_won_chargeback_gives_everything_back(Session, rp):
    oid, pid, did = await disputed(Session, rp)
    await raise_event(rp, pid, did, "payment.dispute.created")
    before = await sub(Session)
    rp.disputes[did]["status"] = "won"
    await raise_event(rp, pid, did, "payment.dispute.won")
    s = await sub(Session)
    assert s.status == "active" and is_premium(s) and s.credits_remaining == before.credits_remaining
    assert (await payment(Session, oid)).dispute_status == "won"
    assert await can_spend(Session) is True


async def test_a_lost_chargeback_counts_as_a_full_refund(Session, rp):
    oid, pid, did = await disputed(Session, rp)
    await raise_event(rp, pid, did, "payment.dispute.created")
    rp.disputes[did].update(status="lost", amount_deducted=PREMIUM_INR_PAISE)
    await raise_event(rp, pid, did, "payment.dispute.lost")
    s = await sub(Session)
    assert (s.plan, s.status, s.credits_remaining, s.current_period_end) == ("free", "active", PLAN_CREDITS["free"], None)
    row = await payment(Session, oid)
    assert (row.dispute_status, row.status, row.refunded_amount) == ("lost", "refunded", PREMIUM_INR_PAISE)
    docs = (await call("GET", "/billing/invoices")).json()
    assert sorted(d["kind"] for d in docs) == ["credit_note", "invoice"]
    assert [d["total"] for d in docs if d["kind"] == "credit_note"] == [PREMIUM_INR_PAISE]
    # Replayed, or a late event of any kind: nothing more changes.
    for event in ("payment.dispute.lost", "payment.dispute.created", "payment.dispute.won"):
        await dispute_hook(event, rp.payments[pid], {**rp.disputes[did], "status": event.rsplit(".", 1)[1]})
    assert (await payment(Session, oid)).dispute_status == "lost"
    assert len((await call("GET", "/billing/invoices")).json()) == 2
    assert (await sub(Session)).status == "active"


async def test_after_a_loss_nothing_changes_the_payment_again(Session, rp):
    """Razorpay's record moving on after a loss (the customer's bank
    reopening it, or a later stage going the other way) neither pauses
    the account nor takes anything more: a lost dispute is settled here."""
    oid, pid, did = await disputed(Session, rp, status="lost", deducted=PREMIUM_INR_PAISE)
    await raise_event(rp, pid, did, "payment.dispute.lost")
    after_loss = await sub(Session)
    for status, event in (("open", "payment.dispute.created"), ("won", "payment.dispute.won")):
        rp.disputes[did]["status"] = status
        await raise_event(rp, pid, did, event)
        s = await sub(Session)
        assert (s.status, s.plan, s.credits_remaining) == ("active", after_loss.plan, after_loss.credits_remaining)
        assert (await payment(Session, oid)).dispute_status == "lost"


async def test_losing_one_of_two_payments_takes_back_only_its_part(Session, rp):
    first, p1, did = await disputed(Session, rp)
    second = await order()
    await verify(second, rp.pay(second))
    before = await sub(Session)
    rp.disputes[did].update(status="lost", amount_deducted=PREMIUM_INR_PAISE)
    await raise_event(rp, p1, did, "payment.dispute.lost")
    s = await sub(Session)
    assert is_premium(s) and s.status == "active"
    assert s.credits_remaining == before.credits_remaining - PLAN_CREDITS["premium"]
    assert s.current_period_end == before.current_period_end - timedelta(days=30)


async def test_events_out_of_order_follow_razorpays_current_record(Session, rp):
    """The created event lands after the dispute was already won: the
    dispute is read as it stands, so nothing is paused."""
    oid, pid, did = await disputed(Session, rp, status="won")
    await dispute_hook("payment.dispute.created", rp.payments[pid], {**rp.disputes[did], "status": "open"})
    assert (await sub(Session)).status == "active"
    assert (await payment(Session, oid)).dispute_status == "won"


async def test_with_razorpay_down_the_signed_event_stands_in(Session, rp, monkeypatch):
    oid, pid, did = await disputed(Session, rp)

    async def down(_did):
        raise razorpay.RazorpayError("Razorpay unreachable (test).")

    monkeypatch.setattr(razorpay, "fetch_dispute", down)
    await raise_event(rp, pid, did, "payment.dispute.created")
    assert (await sub(Session)).status == "paused"


@pytest.mark.parametrize("deducted", [0, PREMIUM_INR_PAISE])
async def test_a_closed_fraud_dispute_counts_as_lost_only_if_money_was_taken(Session, rp, deducted):
    oid, pid, did = await disputed(Session, rp)
    await raise_event(rp, pid, did, "payment.dispute.created")
    rp.disputes[did].update(status="closed", phase="fraud", amount_deducted=deducted)
    await raise_event(rp, pid, did, "payment.dispute.closed")
    s = await sub(Session)
    assert s.status == "active"
    row = await payment(Session, oid)
    if deducted:
        assert (row.dispute_status, row.status) == ("lost", "refunded") and s.plan == "free"
    else:
        assert (row.dispute_status, row.status) == ("closed", "paid") and is_premium(s)


async def test_a_second_open_dispute_keeps_the_account_paused(Session, rp):
    oid, p1, d1 = await disputed(Session, rp)
    second = await order()
    p2 = rp.pay(second)
    await verify(second, p2)
    d2 = rp.dispute(p2)
    await raise_event(rp, p1, d1, "payment.dispute.created")
    await raise_event(rp, p2, d2, "payment.dispute.created")
    rp.disputes[d1]["status"] = "won"
    await raise_event(rp, p1, d1, "payment.dispute.won")
    assert (await sub(Session)).status == "paused"
    rp.disputes[d2]["status"] = "won"
    await raise_event(rp, p2, d2, "payment.dispute.won")
    assert (await sub(Session)).status == "active"


async def test_a_payment_landing_during_a_dispute_does_not_lift_the_pause(Session, rp):
    oid, pid, did = await disputed(Session, rp)
    await raise_event(rp, pid, did, "payment.dispute.created")
    late = await order(OTHER)  # an order made before the pause, paid now:
    async with Session() as s:
        await s.execute(update(Payment).where(Payment.order_id == late).values(user_id=USER))
        await s.commit()
    await verify(late, rp.pay(late))
    s = await sub(Session)
    assert s.status == "paused" and s.credits_remaining == PLAN_CREDITS["free"] + 2 * PLAN_CREDITS["premium"]


async def test_a_dispute_on_a_payment_that_added_nothing_changes_nothing(Session, rp):
    await call("GET", "/me/subscription")
    oid = await order()
    pid = rp.pay(oid)  # never reported, never granted
    did = rp.dispute(pid, status="lost", deducted=PREMIUM_INR_PAISE)
    assert (await raise_event(rp, pid, did, "payment.dispute.lost")).status_code == 200
    s = await sub(Session)
    assert (s.plan, s.status, s.credits_remaining) == ("free", "active", PLAN_CREDITS["free"])
    assert (await payment(Session, oid)).dispute_status is None


async def test_a_dispute_naming_another_payment_changes_nothing(Session, rp):
    oid, pid, did = await disputed(Session, rp)
    stranger = rp.dispute("pay_SomeoneElse1")
    await dispute_hook("payment.dispute.created", rp.payments[pid], rp.disputes[stranger])
    assert (await sub(Session)).status == "active"
    rp.disputes[did]["payment_id"] = "pay_SomeoneElse1"  # Razorpay's record says otherwise
    await dispute_hook("payment.dispute.created", rp.payments[pid], {**rp.disputes[did], "payment_id": pid})
    assert (await sub(Session)).status == "active"


async def test_an_unsigned_dispute_event_is_refused(Session, rp):
    oid, pid, did = await disputed(Session, rp)
    r = await dispute_hook("payment.dispute.lost", rp.payments[pid],
                           {**rp.disputes[did], "status": "lost"}, secret="wrong")  # pragma: allowlist secret
    assert r.status_code == 400 and is_premium(await sub(Session))


# ── a second payment on an order already paid (the user, 2026-12-09) ──────────
# Recorded for the owner to refund by hand from the Razorpay Dashboard; the
# server never moves money, and the order's Premium is added only once.

async def duplicates(Session):
    async with Session() as s:
        return (await s.execute(select(DuplicatePayment).order_by(DuplicatePayment.detected_at))).scalars().all()


async def test_a_second_captured_payment_on_a_paid_order_is_recorded_not_granted(Session, rp, caplog):
    oid = await order()
    first = rp.pay(oid)
    await verify(oid, first)
    credits = (await sub(Session)).credits_remaining
    late = rp.pay(oid, pid="pay_LateBank0001")
    caplog.set_level(logging.INFO, logger="app")
    for _ in range(2):  # replayed: recorded once
        assert (await hook("payment.captured", rp.payments[late])).status_code == 200
    s = await sub(Session)
    assert s.credits_remaining == credits and s.provider_subscription_id == first
    assert (await payment(Session, oid)).payment_id == first
    [dup] = await duplicates(Session)
    assert (dup.payment_id, dup.order_id, dup.user_id, dup.amount, dup.currency) == (late, oid, USER, PREMIUM_INR_PAISE, "INR")
    assert dup.resolved_at is None and dup.refunded_amount == 0
    alerts = [r for r in caplog.records if "duplicate_payment " in r.message]
    assert len(alerts) == 1 and alerts[0].levelno == logging.ERROR
    assert rp.captured_with == []  # nothing captured by the server


async def test_the_checkout_reporting_a_second_payment_records_it(Session, rp):
    oid = await order()
    first = rp.pay(oid)
    await verify(oid, first)
    late = rp.pay(oid, pid="pay_LateBank0002")
    r = await verify(oid, late)
    assert r.status_code == 200 and r.json()["status"] == "paid"
    assert [d.payment_id for d in await duplicates(Session)] == [late]
    # A bad signature records nothing.
    other = rp.pay(oid, pid="pay_LateBank0003")
    await verify(oid, other, signature=sign(oid, other, secret="wrong"))
    assert [d.payment_id for d in await duplicates(Session)] == [late]


async def test_the_same_payment_reported_again_is_not_a_second_payment(Session, rp):
    oid = await order()
    pid = rp.pay(oid)
    await verify(oid, pid)
    await verify(oid, pid)
    await hook("payment.captured", rp.payments[pid])
    await hook("order.paid", rp.payments[pid])
    assert await duplicates(Session) == []


@pytest.mark.parametrize("change", [
    {"status": "authorized"}, {"status": "failed"}, {"status": "refunded"},
    {"amount": 100}, {"currency": "USD"}, {"order_id": "order_Elsewhere1"},
])
async def test_only_a_captured_payment_for_this_order_counts_as_a_second_payment(Session, rp, change):
    oid = await order()
    await verify(oid, rp.pay(oid))
    late = rp.pay(oid, pid="pay_LateBank0004")
    rp.payments[late].update(change)
    await hook("payment.captured", {**rp.payments[late], "order_id": oid})
    assert await duplicates(Session) == []
    assert rp.captured_with == []  # an authorized one is never captured on a paid order


async def test_two_captured_payments_at_once_grant_once_and_record_the_other(Session, rp):
    oid = await order()
    a, b = rp.pay(oid, pid="pay_AtOnce000001"), rp.pay(oid, pid="pay_AtOnce000002")
    await asyncio.gather(verify(oid, a), hook("payment.captured", rp.payments[b]), verify(oid, a),
                         hook("payment.captured", rp.payments[b]))
    s = await sub(Session)
    assert s.credits_remaining == PLAN_CREDITS["free"] + PLAN_CREDITS["premium"]
    granted = (await payment(Session, oid)).payment_id
    assert granted in (a, b)
    assert [d.payment_id for d in await duplicates(Session)] == [b if granted == a else a]


async def test_the_status_check_grants_one_and_records_the_other(Session, rp):
    oid = await order()
    a, b = rp.pay(oid, pid="pay_Poll00000001"), rp.pay(oid, pid="pay_Poll00000002")
    r = await call("GET", f"/billing/orders/{oid}")
    assert r.json()["status"] == "paid"
    assert (await sub(Session)).credits_remaining == PLAN_CREDITS["free"] + PLAN_CREDITS["premium"]
    assert len(await duplicates(Session)) == 1


async def test_a_captured_payment_wins_over_capturing_an_authorized_one(Session, rp):
    """Never capture an authorized attempt to grant, when another attempt on
    the order is already captured: that would take the money twice."""
    oid = await order()
    rp.pay(oid, status="authorized", pid="pay_Authorized01")
    done = rp.pay(oid, pid="pay_Captured0001")
    await call("POST", "/billing/reconcile")
    assert (await payment(Session, oid)).payment_id == done
    assert rp.captured_with == [] and await duplicates(Session) == []


async def test_refunding_the_second_payment_closes_it_and_keeps_premium(Session, rp):
    oid = await order()
    first = rp.pay(oid)
    await verify(oid, first)
    late = rp.pay(oid, pid="pay_LateBank0005")
    await hook("payment.captured", rp.payments[late])
    before = await sub(Session)
    await hook("refund.processed", {**rp.payments[late], "amount_refunded": 30000})
    [dup] = await duplicates(Session)
    assert (dup.refunded_amount, dup.resolved_at) == (30000, None)
    await hook("refund.processed", {**rp.payments[late], "amount_refunded": PREMIUM_INR_PAISE})
    [dup] = await duplicates(Session)
    assert dup.refunded_amount == PREMIUM_INR_PAISE and dup.resolved_at is not None
    assert dup.resolution_note == "Refunded in full."
    after = await sub(Session)
    assert is_premium(after) and after.credits_remaining == before.credits_remaining
    assert after.current_period_end == before.current_period_end
    row = await payment(Session, oid)
    assert (row.status, row.refunded_amount) == ("paid", 0)


async def test_admin_sees_second_payments_and_can_close_one(Session, rp, monkeypatch):
    from tests.test_admin import admin_auth
    oid = await order()
    await verify(oid, rp.pay(oid))
    late = rp.pay(oid, pid="pay_LateBank0006")
    await hook("payment.captured", rp.payments[late])
    assert (await call("GET", "/admin/duplicate-payments")).status_code == 403  # not for customers
    r = await call("GET", "/admin/duplicate-payments", headers=admin_auth())
    assert r.status_code == 200
    [item] = r.json()
    assert (item["payment_id"], item["order_id"], item["amount"], item["resolved_at"]) == (late, oid, PREMIUM_INR_PAISE, None)
    assert item["email"] is not None
    r = await call("PATCH", f"/admin/duplicate-payments/{item['id']}", headers=admin_auth(),
                   json={"resolved": True, "note": "Refunded from the Dashboard"})
    assert r.status_code == 200 and r.json()["resolved_at"] is not None
    assert (await duplicates(Session))[0].resolution_note == "Refunded from the Dashboard"


def test_second_payment_records_are_never_deleted():
    me = (APP / "routers/me.py").read_text(encoding="utf-8")
    assert "DuplicatePayment" not in me
    migration = (APP.parent / "alembic/versions/065_duplicate_payments.py").read_text(encoding="utf-8")
    assert "GRANT SELECT, INSERT, UPDATE ON public.duplicate_payments TO kripax_api" in migration
    assert "DELETE ON public.duplicate_payments" not in migration


def test_the_server_never_refunds_on_its_own():
    """The user, 2026-12-09: a second payment is refunded by hand. No code
    calls Razorpay's refund API."""
    for path in APP.rglob("*.py"):
        src = path.read_text(encoding="utf-8")
        assert "/refund" not in src, path


# ── never ────────────────────────────────────────────────────────────────────

APP = Path(__file__).parents[1] / "app"


def test_only_billing_and_the_admin_override_make_an_account_premium():
    """A plan change to Premium is written in two places only: a payment
    Razorpay confirmed (core/billing.grant_premium) and the admin's manual
    override. Anything else that writes plan="premium" fails the build."""
    writers = set()
    for path in APP.rglob("*.py"):
        src = path.read_text(encoding="utf-8")
        if re.search(r"""plan\s*=\s*["']premium["']""", src) or re.search(r"\.plan\s*=\s*body\.plan", src):
            writers.add(path.relative_to(APP).as_posix())
    assert writers == {"core/billing.py", "routers/admin.py"}


def test_account_deletion_never_deletes_payment_records():
    """Payment records are kept 8 years (Privacy Policy, Section 8)."""
    me = (APP / "routers/me.py").read_text(encoding="utf-8")
    assert "Payment" not in me
    migration = (APP.parent / "alembic/versions/062_payments.py").read_text(encoding="utf-8")
    assert "GRANT SELECT, INSERT, UPDATE ON public.payments TO kripax_api" in migration


def test_secrets_are_never_logged_or_returned():
    for name in ("routers/billing.py", "services/razorpay.py", "core/billing.py"):
        src = (APP / name).read_text(encoding="utf-8")
        for line in src.splitlines():
            if "logger." in line:
                assert "secret" not in line.lower() and "signature" not in line.split("(", 1)[-1].lower().split('"')[-1]


# ── card details ─────────────────────────────────────────────────────────────
# The user, 2026-12-09: "Card details should not be stored anywhere not even
# if the user wants to, let us not give that option". Checkout is opened with
# card saving off (apps/web/__tests__/card-details-never-saved.test.ts); here,
# whatever Razorpay sends about the card is never kept, logged or returned,
# no order asks for a saved card, and there is nowhere to keep one.

# What Razorpay's payment record says about the instrument, with values no
# id, date or number can contain by chance.
CARD_DETAILS = {
    "method": "card",
    "card_id": "card_ZZsavedcard",
    "token_id": "token_ZZsavedtoken",
    "customer_id": "cust_ZZcustomer",
    "card": {
        "id": "card_ZZsavedcard", "last4": "ZZ11", "name": "ZZ CARDHOLDER", "network": "ZZnetwork",
        "issuer": "ZZBK", "type": "credit", "token_iin": "ZZ4111",
    },
    "vpa": "zzholder@zzbank",
    "bank": "ZZBK",
    "wallet": "zzwallet",
    "acquirer_data": {"auth_code": "ZZ9988"},
}

# Never a column, on any table.
CARD_COLUMN = re.compile(r"card|cvv|cvc|last4|expiry|vpa|wallet|bank|instrument|(?:^|_)(?:iin|upi|pan)(?:_|$)")
# Nor these on the tables a payment writes (elsewhere "tokens" counts words).
BILLING_COLUMN = re.compile(r"token|method|customer_id")
BILLING_TABLES = ("payments", "invoices", "invoice_counters", "subscriptions")

# Billing code never reads the instrument from a payment, and never calls
# Razorpay's customers or tokens (saved cards) APIs.
BILLING_FILES = ("routers/billing.py", "services/razorpay.py", "core/billing.py", "core/invoicing.py")
READS_CARD = re.compile(
    r"""["'](?:card|card_id|token_id|customer_id|last4|vpa|bank|wallet|method|acquirer_data|token)["']"""
    r"""|/customers\b|/tokens\b|\bremember_customer\b|\bsave["']?\s*[:=]\s*(?:1|True)\b"""
)


async def _everything_stored(Session) -> str:
    """Every row a payment can write, every column, as text."""
    out = []
    async with Session() as s:
        for table in BILLING_TABLES:
            rows = (await s.execute(text(f'SELECT row_to_json(t)::text FROM "{table}" t'))).scalars().all()
            out.extend(rows)
    return "\n".join(out)


async def test_card_details_razorpay_sends_are_never_kept_logged_or_returned(Session, rp, caplog, monkeypatch):
    caplog.set_level(logging.DEBUG)
    said = []

    # Paid through the handler, then the webhook and a poll repeat it.
    first = await order()
    pid = rp.pay(first)
    rp.payments[pid].update(CARD_DETAILS)
    said.append(await verify(first, pid))
    said.append(await hook("payment.captured", rp.payments[pid]))
    said.append(await call("GET", f"/billing/orders/{first}"))

    # Paid through the webhook alone, Razorpay unreachable: the signed event
    # itself, card and all, is what gets settled.
    second = await order()
    pid2 = rp.pay(second)
    rp.payments[pid2].update(CARD_DETAILS)

    async def unreachable(_pid):
        raise razorpay.RazorpayError("Razorpay unreachable (test).")

    monkeypatch.setattr(razorpay, "fetch_payment", unreachable)
    said.append(await hook("payment.captured", rp.payments[pid2]))

    # A failed attempt, and a refund, carry the card too.
    third = await order()
    said.append(await hook("payment.failed", {"id": "pay_Test000009", "order_id": third, "status": "failed",
                                              "amount": PREMIUM_INR_PAISE, "currency": "INR", **CARD_DETAILS}))
    said.append(await hook("refund.processed", {**rp.payments[pid2], "amount_refunded": PREMIUM_INR_PAISE}))
    said.append(await call("GET", "/billing/invoices"))

    assert (await payment(Session, first)).status == "paid"        # it all ran,
    assert (await payment(Session, second)).status == "refunded"
    assert (await payment(Session, third)).status == "failed"
    assert all(r.status_code == 200 for r in said), [r.status_code for r in said]

    stored = await _everything_stored(Session)
    assert "order_Test" in stored and "TKX/" in stored            # and was read back.
    for where, haystack in (("database", stored), ("logs", caplog.text), ("responses", "".join(r.text for r in said))):
        assert "zz" not in haystack.lower(), f"card details in the {where}"


async def test_an_order_never_asks_razorpay_for_a_saved_card(Session, monkeypatch):
    """The order is amount, currency, receipt and two notes: no customer, no
    token, no method. A saved card needs a Razorpay customer to hang on."""
    sent = []

    async def fake_call(method, path, json=None):
        sent.append((method, path, json))
        return {"id": "order_Test000001", "amount": json["amount"], "currency": json["currency"]}

    monkeypatch.setattr(razorpay, "_call", fake_call)
    assert (await call("POST", "/billing/orders")).status_code == 201
    (method, path, body), = sent
    assert (method, path) == ("POST", "/orders")
    assert set(body) == {"amount", "currency", "receipt", "notes"}
    assert set(body["notes"]) == {"user_id", "plan"}


def test_there_is_no_column_to_keep_a_card_in():
    from app.db.session import Base
    found = [
        f"{table.name}.{column.name}"
        for table in Base.metadata.sorted_tables
        for column in table.columns
        if CARD_COLUMN.search(column.name)
        or (table.name in BILLING_TABLES and BILLING_COLUMN.search(column.name))
    ]
    assert found == []
    assert {"payments", "invoices"} <= {t.name for t in Base.metadata.sorted_tables}


def test_billing_code_never_reads_a_card_or_touches_saved_cards():
    for name in BILLING_FILES:
        for n, line in enumerate((APP / name).read_text(encoding="utf-8").splitlines(), 1):
            assert not READS_CARD.search(line), f"{name}:{n}: {line.strip()}"


def test_the_card_guards_catch_what_they_exist_for():
    for column in ("card_last4", "last4", "card_network", "cvv", "expiry_month", "vpa", "bank_name", "upi_id", "pan"):
        assert CARD_COLUMN.search(column), column
    for column in ("billing_name", "payment_id", "order_id", "input_tokens", "description", "company", "span_count"):
        assert not CARD_COLUMN.search(column), column
    for column in ("token_id", "payment_method", "customer_id"):
        assert BILLING_COLUMN.search(column), column
    for line in (
        'last4 = rp["card"]["last4"]',
        "row.card = rp.get('card_id')",
        'token = rp.get("token_id")',
        'await _call("GET", f"/customers/{cid}/tokens")',
        'await _call("DELETE", f"/tokens/{tid}")',
        '"method": "card",',
        'body = {"amount": amount, "save": 1}',
        "options = dict(remember_customer=True)",
    ):
        assert READS_CARD.search(line), line
    for line in (
        "Payments are in Indian rupees for now; international cards come later",
        'rp.get("order_id") == row.order_id',
        'async def _call(method: str, path: str, json: dict | None = None) -> dict:',
        'response = await client.request(method, path, json=json)',
        'customer_name=payment.billing_name,',
    ):
        assert not READS_CARD.search(line), line
