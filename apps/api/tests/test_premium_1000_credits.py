"""Premium is 1,000 credits, was 600 (the user, 2026-12-26): migration 077
gives accounts on it 400 more, and a refund takes back what its own payment
added. Against a real Postgres."""
import importlib.util
import pathlib

import asyncpg
from sqlalchemy import update

from app.core.credits import PREMIUM_INR_PAISE
from app.db.models import Payment
from tests.test_billing import Session, hook, order, rp, sub, verify  # noqa: F401 (fixtures)
from tests.test_free_credits_kept import buy
from tests.test_migration_061 import _on_database


async def test_a_refund_takes_back_what_that_payment_added(Session, rp):  # noqa: F811
    first = await buy(rp)
    async with Session() as s:  # a payment from when Premium was 600
        await s.execute(update(Payment).where(Payment.payment_id == first).values(credits=600))
        await s.commit()
    await buy(rp)
    before = (await sub(Session)).credits_remaining
    await hook("refund.processed", {**rp.payments[first], "amount_refunded": PREMIUM_INR_PAISE})
    s = await sub(Session)
    assert (s.plan, s.credits_remaining) == ("premium", before - 600)


async def test_the_migration_gives_running_premium_400_once(pg_uri):
    path = pathlib.Path(__file__).parents[1] / "alembic/versions/077_premium_1000_credits.py"
    spec = importlib.util.spec_from_file_location("m077", path)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    assert (m.revision, m.down_revision) == ("077", "076")
    server = pg_uri.replace("postgresql+asyncpg://", "postgresql://")
    root = await asyncpg.connect(server)
    await root.execute("DROP DATABASE IF EXISTS m077 WITH (FORCE)")
    await root.execute("CREATE DATABASE m077")
    c = await asyncpg.connect(_on_database(server, "m077"))
    try:
        await c.execute("""
            CREATE TABLE subscriptions (user_id int, plan text, provider text, credits_remaining int, credits_allotment int,
              free_credits int, current_period_start timestamptz, current_period_end timestamptz);
            CREATE TABLE payments (id int, user_id int, status text, granted_at timestamptz);
            INSERT INTO subscriptions SELECT i, p, r, left_, a, f, now() - interval '5 days', now() + e * interval '1 day' FROM (VALUES
              (1, 'premium', 'razorpay', 300, 625, 25, 25),
              (2, 'premium', 'razorpay', 10, 625, 25, 25),   -- 15 of its free credits used: they stay used
              (3, 'premium', NULL, 600, 600, 0, 25),         -- given by an admin
              (4, 'premium', NULL, 5, 600, 0, -1),           -- the same, refills when next opened
              (5, 'premium', 'razorpay', 100, 625, 25, -1),  -- over, not opened since
              (6, 'free', NULL, 25, 25, 0, NULL),
              (7, 'premium', 'razorpay', 900, 1225, 25, 55)) v(i, p, r, left_, a, f, e);
            INSERT INTO payments VALUES
              (1, 1, 'paid', now() - interval '5 days'), (2, 1, 'created', NULL), (3, 1, 'paid', now() - interval '50 days'),
              (4, 5, 'paid', now() - interval '5 days'), (5, 6, 'refunded', now() - interval '3 days'),
              (6, 7, 'paid', now() - interval '5 days'), (7, 7, 'paid', now() - interval '2 days'),
              (8, 7, 'refunded', now() - interval '1 day');
        """)
        await c.execute(m.UPGRADE_SQL)
        await c.execute(m.UPGRADE_SQL)  # a second run gives nothing more
        got = [tuple(r) for r in await c.fetch(
            "SELECT user_id, credits_remaining, credits_allotment, free_credits FROM subscriptions ORDER BY user_id")]
        assert got == [
            (1, 700, 1025, 25), (2, 410, 1025, 10), (3, 1000, 1000, 0), (4, 405, 1000, 0),
            (5, 100, 625, 25), (6, 25, 25, 0), (7, 1300, 1625, 25),
        ]
        credits = [r[0] for r in await c.fetch("SELECT credits FROM payments ORDER BY id")]
        assert credits == [1000, None, 600, 600, 600, 600, 1000, 600]
        await c.execute(m.DOWNGRADE_SQL)
    finally:
        await c.close()
        await root.execute("DROP DATABASE m077 WITH (FORCE)")
        await root.close()
