"""Free credits never used stay when Premium ends or is refunded, and
Premium's are used first (the user, 2026-12-22). Against a real Postgres."""
import importlib.util
import pathlib
from datetime import timedelta

import asyncpg
import pytest

from app.core.credits import CREDIT_COSTS, PREMIUM_INR_PAISE, kept_free, refund_credits, resolve_subscription, spend_credits
from app.db.models import utcnow
from tests.test_admin_logs import accounts  # noqa: F401 (fixture)
from tests.test_admin import admin_auth
from tests.test_billing import (  # noqa: F401 (fixtures)
    USER, Session, call, hook, order, rp, set_sub, sub, verify,
)
from tests.test_migration_061 import _on_database


async def buy(rp):
    oid = await order()
    pid = rp.pay(oid)
    assert (await verify(oid, pid)).status_code == 200
    return pid


async def free_left(Session, n):
    await call("GET", "/me/subscription")
    await set_sub(Session, credits_remaining=n)


async def use(Session, n):
    s = await sub(Session)
    await set_sub(Session, credits_remaining=s.credits_remaining - n)


async def end(Session):
    """The month passes; what the account has then."""
    await set_sub(Session, current_period_end=utcnow() - timedelta(seconds=1))
    body = (await call("GET", "/me/subscription")).json()
    assert body["plan"] == "free" and (await sub(Session)).free_credits == 0
    return body["credits_remaining"]


@pytest.mark.parametrize("before, used, after", [
    (25, 0, 25), (25, 1000, 25), (25, 1010, 15), (25, 1025, 0),
    (15, 0, 15), (15, 1010, 5), (0, 0, 0), (0, 300, 0),
    (50, 0, 50),  # an account from when Free was 50
])
async def test_what_is_left_when_premium_ends(Session, rp, before, used, after):
    await free_left(Session, before)
    await buy(rp)
    assert (await sub(Session)).credits_remaining == before + 1000
    await use(Session, used)
    assert await end(Session) == after


@pytest.mark.parametrize("used_first, used_after, after", [(0, 0, 25), (300, 1700, 25), (1010, 0, 15), (1010, 1010, 5), (1010, 1000, 15)])
async def test_renewing_keeps_them_until_premium_finally_ends(Session, rp, used_first, used_after, after):
    await buy(rp)
    await use(Session, used_first)
    await buy(rp)
    await use(Session, used_after)
    assert await end(Session) == after


async def test_going_round_again_never_grants_more(Session, rp):
    for _ in range(3):
        await buy(rp)
        assert await end(Session) == 25
    await buy(rp)
    await use(Session, 1020)
    assert await end(Session) == 5
    await buy(rp)
    assert await end(Session) == 5


@pytest.mark.parametrize("used, after", [(0, 25), (1000, 25), (1010, 15), (1025, 0)])
async def test_a_full_refund_leaves_them(Session, rp, used, after):
    pid = await buy(rp)
    await use(Session, used)
    await hook("refund.processed", {**rp.payments[pid], "amount_refunded": PREMIUM_INR_PAISE})
    s = await sub(Session)
    assert (s.plan, s.credits_remaining, s.free_credits) == ("free", after, 0)


async def test_refunding_one_of_two_payments_leaves_them(Session, rp):
    await buy(rp)
    second = await buy(rp)
    await use(Session, 1700)  # 325 left: 300 of Premium's, 25 free
    await hook("refund.processed", {**rp.payments[second], "amount_refunded": PREMIUM_INR_PAISE})
    assert (await sub(Session)).credits_remaining == 25
    assert await end(Session) == 25


async def test_more_than_25_kept_survives_a_failed_run_being_refunded(Session, rp):
    await free_left(Session, 50)
    await buy(rp)
    assert await end(Session) == 50
    async with Session() as s:
        await spend_credits(s, USER, "tailor")
        await refund_credits(s, USER, "tailor")
        await s.commit()
    assert CREDIT_COSTS["tailor"] and (await sub(Session)).credits_remaining == 50


async def test_premium_given_by_an_admin_then_paid_for_keeps_them(Session, rp, accounts):  # noqa: F811
    await free_left(Session, 20)
    await call("PATCH", f"/admin/users/{USER}/plan", headers=admin_auth(), json={"plan": "premium"})
    assert kept_free(await sub(Session)) == 20
    await buy(rp)
    assert await end(Session) == 20


async def test_admin_sees_them_before_the_account_is_opened(Session, rp, accounts):  # noqa: F811
    await buy(rp)
    await use(Session, 1010)
    await set_sub(Session, current_period_end=utcnow() - timedelta(hours=1))
    [u] = [u for u in (await call("GET", "/admin/users", headers=admin_auth())).json() if u["id"] == str(USER)]
    assert (u["plan"], u["credits_remaining"]) == ("free", 15)
    async with Session() as s:
        assert (await resolve_subscription(s, USER)).credits_remaining == 15


# ── migration 076: Premium already running ───────────────────────────────────

async def test_the_migration_works_out_what_running_premium_had(pg_uri):
    path = pathlib.Path(__file__).parents[1] / "alembic/versions/076_free_credits_kept.py"
    spec = importlib.util.spec_from_file_location("m076", path)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    assert (m.revision, m.down_revision) == ("076", "075")
    server = pg_uri.replace("postgresql+asyncpg://", "postgresql://")
    root = await asyncpg.connect(server)
    await root.execute("DROP DATABASE IF EXISTS m076 WITH (FORCE)")
    await root.execute("CREATE DATABASE m076")
    c = await asyncpg.connect(_on_database(server, "m076"))
    try:
        await c.execute("""
            CREATE TABLE subscriptions (user_id int, plan text, provider text, credits_allotment int, current_period_start timestamptz);
            CREATE TABLE payments (user_id int, granted_at timestamptz);
            INSERT INTO subscriptions SELECT i, p, r, a, '2026-12-20' FROM (VALUES
              (1, 'premium', 'razorpay', 625), (2, 'premium', 'razorpay', 613), (3, 'premium', 'razorpay', 650),
              (4, 'premium', 'razorpay', 1225), (5, 'premium', 'razorpay', 610), (6, 'premium', NULL, 600),
              (7, 'free', NULL, 25), (8, 'premium', 'razorpay', 550)) v(i, p, r, a);
            INSERT INTO payments VALUES (1, '2026-12-20'), (1, NULL), (1, '2026-11-01'), (2, '2026-12-20'), (3, '2026-12-20'),
              (4, '2026-12-20'), (4, '2026-12-21'), (5, '2026-12-20'), (5, '2026-12-21'), (8, '2026-12-20');
        """)
        await c.execute(m.UPGRADE_SQL)
        await c.execute("UPDATE subscriptions SET free_credits = 7 WHERE user_id = 1")
        await c.execute(m.UPGRADE_SQL)  # a second run changes nothing
        got = [r[0] for r in await c.fetch("SELECT free_credits FROM subscriptions ORDER BY user_id")]
        assert got == [7, 13, 50, 25, 10, 0, 0, 0]
        await c.execute(m.DOWNGRADE_SQL)
    finally:
        await c.close()
        await root.execute("DROP DATABASE m076 WITH (FORCE)")
        await root.close()
