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
from app.db.models import Payment, Subscription, utcnow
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
        await conn.execute(text("TRUNCATE payments, subscriptions"))
    Session = async_sessionmaker(engine, expire_on_commit=False)

    async def real_db():
        async with Session() as s:
            yield s

    app.dependency_overrides[get_db] = real_db
    limiter.reset()
    monkeypatch.setattr(settings, "razorpay_key_id", "rzp_test_abc123")
    monkeypatch.setattr(settings, "razorpay_key_secret", KEY_SECRET)
    monkeypatch.setattr(settings, "razorpay_webhook_secret", HOOK_SECRET)
    yield Session
    app.dependency_overrides.pop(get_db, None)
    await engine.dispose()


class FakeRazorpay:
    """Razorpay's side: orders it made, and what it says about payments."""

    def __init__(self, monkeypatch):
        self.n = 0
        self.payments: dict[str, dict] = {}
        self.captured_with: list[tuple] = []
        monkeypatch.setattr(razorpay, "create_order", self.create_order)
        monkeypatch.setattr(razorpay, "fetch_payment", self.fetch_payment)
        monkeypatch.setattr(razorpay, "capture_payment", self.capture_payment)
        monkeypatch.setattr(razorpay, "order_payments", self.order_payments)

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

    async def order_payments(self, order_id):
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
    assert is_premium(s) and s.credits_remaining == PLAN_CREDITS["premium"] == s.credits_allotment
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


async def test_a_full_refund_ends_premium_and_a_partial_one_doesnt(Session, rp):
    oid = await order()
    pid = rp.pay(oid)
    await verify(oid, pid)
    await hook("refund.processed", {**rp.payments[pid], "amount_refunded": 20000})
    assert is_premium(await sub(Session))
    assert (await payment(Session, oid)).refunded_amount == 20000
    await hook("refund.processed", {**rp.payments[pid], "amount_refunded": PREMIUM_INR_PAISE})
    s = await sub(Session)
    assert (s.plan, s.credits_remaining, s.current_period_end) == ("free", 0, None)
    assert (await payment(Session, oid)).status == "refunded"


async def test_refunding_an_old_payment_leaves_a_newer_period_alone(Session, rp):
    first = await order()
    p1 = rp.pay(first)
    await verify(first, p1)
    second = await order()
    p2 = rp.pay(second)
    await verify(second, p2)
    await hook("refund.processed", {**rp.payments[p1], "amount_refunded": PREMIUM_INR_PAISE})
    s = await sub(Session)
    assert is_premium(s) and s.provider_subscription_id == p2


# ── the period ───────────────────────────────────────────────────────────────

async def test_a_paid_period_ends_on_free_and_its_credits_expire(Session, rp):
    oid = await order()
    await verify(oid, rp.pay(oid))
    async with Session() as s:
        await s.execute(update(Subscription).where(Subscription.user_id == USER)
                        .values(current_period_end=utcnow() - timedelta(seconds=1)))
        await s.commit()
    r = await call("GET", "/me/subscription")
    assert (r.json()["plan"], r.json()["credits_remaining"], r.json()["current_period_end"]) == ("free", 0, None)


async def test_premium_set_by_hand_still_refills(Session, rp):
    async with Session() as s:
        s.add(Subscription(user_id=USER, plan="premium", status="active", credits_remaining=3,
                           credits_allotment=PLAN_CREDITS["premium"], provider=None,
                           current_period_start=utcnow() - timedelta(days=31),
                           current_period_end=utcnow() - timedelta(days=1)))
        await s.commit()
    r = await call("GET", "/me/subscription")
    assert (r.json()["plan"], r.json()["credits_remaining"], r.json()["renews"]) == ("premium", PLAN_CREDITS["premium"], True)


async def test_buying_again_starts_a_new_period_now(Session, rp):
    first = await order()
    await verify(first, rp.pay(first))
    async with Session() as s:
        await s.execute(update(Subscription).where(Subscription.user_id == USER).values(credits_remaining=7))
        await s.commit()
    second = await order()
    await verify(second, rp.pay(second))
    assert (await sub(Session)).credits_remaining == PLAN_CREDITS["premium"]


async def test_the_status_poll_finishes_a_payment_the_handler_never_reported(Session, rp):
    oid = await order()
    rp.pay(oid)
    r = await call("GET", f"/billing/orders/{oid}")
    assert r.json()["status"] == "paid" and is_premium(await sub(Session))
    assert (await call("GET", f"/billing/orders/{oid}", OTHER)).status_code == 404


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
