"""Admin's Users tab lists the account that changed last first, and its Logs
tab has everything an admin did (the user, 2026-12-22). Against a real
Postgres, with real grants and refunds."""
import importlib.util
import inspect
import pathlib
import re
import uuid
from datetime import timedelta
from unittest.mock import MagicMock

import asyncpg
import pytest
from sqlalchemy import text

from app.core.config import settings
from app.core.credits import PREMIUM_INR_PAISE, resolve_subscription
from app.db.models import AdminLog, DeletionRequest, Subscription, utcnow
from app.routers import admin
from tests.test_admin import admin_auth, make_fake_auth_user, non_admin_auth
from tests.test_admin_routes_guarded import ADMIN_ROUTES, _method
from tests.test_migration_061 import _on_database
from tests.test_billing import (  # noqa: F401 (fixtures)
    USER, Session, call, disputed, hook, order, raise_event, rp, set_sub, sub, verify,
)

ADMIN = settings.admin_emails.split(",")[0]
NEWER = uuid.UUID("00000000-0000-0000-0000-0000000000c3")
VERSIONS = pathlib.Path(__file__).parents[1] / "alembic/versions"


@pytest.fixture(autouse=True)
async def accounts(Session, monkeypatch):
    """USER joined long ago, NEWER yesterday."""
    async with Session() as s:
        await s.execute(text("TRUNCATE admin_logs, coupons, support_requests, deletion_requests"))
        await s.commit()
    old, newer = make_fake_auth_user(str(USER), "old@example.com", "Old User"), make_fake_auth_user(str(NEWER), "new@example.com")
    old.created_at, newer.created_at = utcnow() - timedelta(days=90), utcnow() - timedelta(days=1)
    everyone = [newer, old]
    monkeypatch.setattr(admin, "list_all_auth_users", lambda: everyone)
    monkeypatch.setattr(admin, "_get_auth_user_or_404", MagicMock(return_value=old))
    return everyone


async def users():
    return (await call("GET", "/admin/users", headers=admin_auth())).json()


async def logs():
    r = await call("GET", "/admin/logs", headers=admin_auth())
    assert r.status_code == 200, r.text
    return r.json()


async def buy(rp):
    oid = await order()
    pid = rp.pay(oid)
    assert (await verify(oid, pid)).status_code == 200
    return pid


# ── the Users tab ────────────────────────────────────────────────────────────

async def test_an_old_user_who_buys_premium_comes_first(Session, rp):
    assert [(u["email"], u["last_change"]) for u in await users()] == [("new@example.com", "joined"), ("old@example.com", "joined")]
    await buy(rp)
    first, second = await users()
    assert (first["email"], first["last_change"], first["paid"]) == ("old@example.com", "premium_bought", True)
    assert second["email"] == "new@example.com"
    await buy(rp)
    assert (await users())[0]["last_change"] == "premium_renewed"
    assert await logs() == []  # a customer did it, not an admin


async def test_paying_on_top_of_premium_given_by_an_admin_is_a_purchase(Session, rp):
    await call("PATCH", f"/admin/users/{USER}/plan", headers=admin_auth(), json={"plan": "premium"})
    await buy(rp)
    assert (await users())[0]["last_change"] == "premium_bought"


async def test_a_refund_and_a_chargeback_are_changes(Session, rp):
    _, pid, did = await disputed(Session, rp)
    await raise_event(rp, pid, did, "payment.dispute.created")
    first = (await users())[0]
    assert (first["status"], first["last_change"]) == ("paused", "premium_paused")
    rp.disputes[did]["status"] = "won"
    await raise_event(rp, pid, did, "payment.dispute.won")
    first = (await users())[0]
    assert (first["status"], first["last_change"]) == ("active", "premium_resumed")
    await hook("refund.processed", {**rp.payments[pid], "amount_refunded": PREMIUM_INR_PAISE})
    first = (await users())[0]
    assert (first["plan"], first["last_change"]) == ("free", "payment_refunded")


async def test_premium_that_ran_out_shows_as_ended_before_and_after_the_account_is_used(Session, rp):
    await buy(rp)
    ended = utcnow() - timedelta(hours=2)
    await set_sub(Session, current_period_end=ended)

    async def shown():
        u = (await users())[0]
        return u["email"], u["last_change"], u["plan"], u["paid"], u["credits_remaining"]

    before = await shown()
    assert before == ("old@example.com", "premium_ended", "free", False, 25)
    async with Session() as s:
        await resolve_subscription(s, USER)
        await s.commit()
    assert await shown() == before
    assert (await sub(Session)).last_change_at == ended  # when it ended, not when it was noticed


async def test_spending_credits_moves_nobody(Session, rp):
    await buy(rp)
    at = (await sub(Session)).last_change_at
    await set_sub(Session, credits_remaining=5)
    assert (await sub(Session)).last_change_at == at


# ── the Logs tab ─────────────────────────────────────────────────────────────

async def test_every_action_on_a_user_is_logged_and_shown_on_the_account(Session, rp):
    for method, path, body, action in (
        ("PATCH", "plan", {"plan": "premium"}, "premium_given"),
        ("PATCH", "plan", {"plan": "free"}, "premium_removed"),
        ("POST", "credits/refresh", None, "credits_refilled"),
    ):
        r = await call(method, f"/admin/users/{USER}/{path}", headers=admin_auth(), json=body)
        assert r.status_code == 200 and r.json()["last_change"] == action
        assert (await users())[0]["last_change"] == action
    await buy(rp)
    ends = (await sub(Session)).current_period_end
    r = await call("POST", f"/admin/users/{USER}/premium/extend", headers=admin_auth(),
                   json={"days": 3, "current_period_end": ends.isoformat()})
    assert r.json()["last_change"] == "premium_extended"
    got = await logs()
    assert [g["action"] for g in got] == ["premium_extended", "credits_refilled", "premium_removed", "premium_given"]
    assert got[-1]["detail"] == "Credits 25 to 1000"
    assert got[0]["detail"].startswith("3 days, now ends ")
    assert {(g["admin_email"], g["account_email"], g["account_name"]) for g in got} == {(ADMIN, "old@example.com", "Old User")}


async def test_a_refused_action_is_not_logged(Session, rp):
    await buy(rp)
    r = await call("POST", f"/admin/users/{USER}/premium/extend", headers=admin_auth(),
                   json={"days": 3, "current_period_end": utcnow().isoformat()})
    assert r.status_code == 409
    assert (await call("PATCH", f"/admin/users/{USER}/plan", headers=non_admin_auth(), json={"plan": "premium"})).status_code == 403
    assert await logs() == []


async def test_a_deleted_customer_leaves_no_name_behind(Session, rp, accounts):
    await call("POST", f"/admin/users/{USER}/credits/refresh", headers=admin_auth())
    accounts[:] = [a for a in accounts if a.id != str(USER)]
    [row] = await logs()
    assert (row["account_id"], row["account_email"], row["account_name"]) == (str(USER), None, None)
    async with Session() as s:
        stored = (await s.execute(text("SELECT row_to_json(admin_logs)::text FROM admin_logs"))).scalar_one()
    assert "old@example.com" not in stored and "Old User" not in stored


async def test_coupon_changes_say_what_changed(Session, rp):
    r = await call("POST", "/admin/coupons", headers=admin_auth(),
                   json={"name": "Launch", "code": "LAUNCH20", "discount_type": "percent", "discount_value": 20})
    path = f"/admin/coupons/{r.json()['id']}"
    await call("PATCH", path, headers=admin_auth(), json={"discount_value": 25, "active": False, "expires_on": "2027-01-31"})
    await call("PATCH", path, headers=admin_auth(), json={"active": False})  # changes nothing
    await call("DELETE", path, headers=admin_auth())
    assert [(g["action"], g["detail"], g["account_id"]) for g in await logs()] == [
        ("coupon_deleted", "LAUNCH20", None),
        ("coupon_changed", "LAUNCH20: discount 20% to 25%, status on to off, last day none to 31 Jan 2027", None),
        ("coupon_created", "LAUNCH20: 20% off", None),
    ]


async def test_support_and_deletion_requests_are_logged(Session, rp, monkeypatch):
    monkeypatch.setattr("app.routers.data_requests._emails_with_accounts", set)
    rid = (await call("POST", "/support", json={"category": "payment", "message": "Where is my invoice, please?"})).json()["id"]
    await call("PATCH", f"/admin/support-requests/{rid}", headers=admin_auth(), json={"status": "answered", "reply": "Sent."})
    asked = DeletionRequest(id=uuid.uuid4(), email="gone@example.com", requester_type="not_a_user")
    async with Session() as s:
        s.add(asked)
        await s.commit()
    await call("PATCH", f"/admin/deletion-requests/{asked.id}", headers=admin_auth(), json={"status": "completed"})
    deletion, support = await logs()
    assert (support["action"], support["detail"], support["account_email"]) == ("support_answered", "Payment request", "old@example.com")
    assert deletion["action"] == "deletion_completed" and "gone@example.com" not in str(deletion)


def test_no_admin_route_changes_something_without_logging_it():
    writes = [(p, r) for p, r, _ in ADMIN_ROUTES if _method(r) != "GET"]
    assert len(writes) >= 9
    for path, route in writes:
        assert "log_action(" in inspect.getsource(route.endpoint), path


def test_every_action_has_words_on_the_page():
    words = (pathlib.Path(__file__).parents[2] / "web/components/admin/changes.ts").read_text(encoding="utf-8")
    actions = {
        "joined", "premium_bought", "premium_renewed", "premium_ended", "payment_refunded", "premium_paused",
        "premium_resumed", "premium_given", "premium_removed", "premium_extended", "credits_refilled", "refund_closed",
        "refund_reopened", "support_answered", "support_closed", "support_reopened", "deletion_completed",
        "deletion_declined", "deletion_reopened", "coupon_created", "coupon_changed", "coupon_deleted",
    }
    assert {a for a in actions if f"{a}:" not in words} == set()


# ── migration 075 ────────────────────────────────────────────────────────────

spec = importlib.util.spec_from_file_location("m075", VERSIONS / "075_account_changes_and_admin_logs.py")
M075 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(M075)


def test_the_log_can_only_be_added_to():
    assert (M075.revision, M075.down_revision) == ("075", "074")
    assert re.findall(r"GRANT ([\w, ]+) ON public.admin_logs TO kripax_api", M075.UPGRADE_SQL) == ["SELECT, INSERT"]


async def test_the_migration_fills_in_past_purchases_and_runs_twice(pg_uri):
    server = pg_uri.replace("postgresql+asyncpg://", "postgresql://")
    root = await asyncpg.connect(server)
    await root.execute("DROP DATABASE IF EXISTS m075 WITH (FORCE)")
    await root.execute("CREATE DATABASE m075")
    c = await asyncpg.connect(_on_database(server, "m075"))
    try:
        await c.execute("""
            CREATE TABLE subscriptions (user_id int, plan text, provider text);
            CREATE TABLE payments (user_id int, status text, granted_at timestamptz, updated_at timestamptz);
            INSERT INTO subscriptions VALUES (1, 'premium', 'razorpay'), (2, 'free', 'razorpay'), (3, 'free', NULL);
            INSERT INTO payments VALUES
              (1, 'paid', '2026-12-01', '2026-12-01'), (1, 'paid', '2026-12-20', '2026-12-20'), (1, 'created', NULL, '2026-12-21'),
              (2, 'refunded', '2026-12-20', '2026-12-21');
        """)
        await c.execute(M075.UPGRADE_SQL)
        await c.execute(M075.UPGRADE_SQL)
        rows = await c.fetch("SELECT last_change, (last_change_at AT TIME ZONE current_setting('TimeZone'))::date::text AS day "
                             "FROM subscriptions ORDER BY user_id")
        assert [tuple(r) for r in rows] == [("premium_bought", "2026-12-20"), ("payment_refunded", "2026-12-21"), (None, None)]
        await c.execute(M075.DOWNGRADE_SQL)
    finally:
        await c.close()
        await root.execute("DROP DATABASE m075 WITH (FORCE)")
        await root.close()
