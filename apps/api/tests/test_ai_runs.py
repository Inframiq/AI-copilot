"""ai_runs and Admin's Analytics tab (the user, 2026-12-09): how many
tailors, cover letters and the rest the AI API is paying for, and whether
each delivered. Credits alone don't say: a failed run is refunded, but its
model calls were still paid for. Counts only, nothing about who.

Against a real Postgres.
"""
import re
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.core import usage
from app.core.config import settings
from app.core.credits import CREDIT_COSTS, refund_credits
from app.core.usage import mark_run_failed, record_ai_usage, record_call
from app.db.models import AiRun
from app.db.session import get_db
from app.main import app
from tests.test_admin import admin_auth
from tests.test_resume_limit import auth

USER = uuid.uuid4()
APP = Path(__file__).resolve().parent.parent / "app"


@pytest.fixture
async def Session(pg_uri, monkeypatch):
    engine = create_async_engine(pg_uri)
    from app.db.session import Base
    async with engine.begin() as conn:
        await conn.run_sync(lambda c: Base.metadata.create_all(c, checkfirst=True))
        await conn.execute(text("TRUNCATE ai_runs, ai_usage_events"))
    Session = async_sessionmaker(engine, expire_on_commit=False)
    monkeypatch.setattr("app.db.session.AsyncSessionLocal", Session)
    # Each test is its own request: no run left over from another.
    usage._runs.set(None)

    async def real_db():
        async with Session() as s:
            yield s

    app.dependency_overrides[get_db] = real_db
    yield Session
    app.dependency_overrides.pop(get_db, None)
    await engine.dispose()


def _call(name="c"):
    record_call(call_name=name, model="gpt-6-luna", model_tier="premium", input_tokens=10,
                output_tokens=10, reasoning_tokens=0, total_tokens=20)


async def runs(Session):
    async with Session() as s:
        return (await s.execute(select(AiRun).order_by(AiRun.created_at))).scalars().all()


async def test_an_action_that_ran_is_one_delivered_run(Session):
    async with record_ai_usage(USER, "tailor"):
        _call("agent1")
        _call("agent2")
        _call("agent3")
    [run] = await runs(Session)
    assert (run.action, run.outcome, run.calls) == ("tailor", "delivered", 3)


async def test_a_run_holds_no_user():
    """Kept when an account is deleted, so it names nobody."""
    assert "user_id" not in AiRun.__table__.columns
    assert not any(c.name in {"email", "user_id"} for c in AiRun.__table__.columns)


async def test_an_action_that_raised_is_a_failed_run(Session):
    with pytest.raises(RuntimeError):
        async with record_ai_usage(USER, "cover_letter"):
            _call()
            raise RuntimeError("model gave nothing usable")
    [run] = await runs(Session)
    assert (run.action, run.outcome) == ("cover_letter", "failed")


async def test_a_refund_after_the_run_marks_it_failed(Session, monkeypatch):
    """The empty-result paths (a summary that fails its checks, notes with no
    point in them) refund after the model returned: nothing was delivered."""
    monkeypatch.setattr(settings, "unlimited_credit_emails", "qa@x.com")
    async with record_ai_usage(USER, "write_summary"):
        _call()
    async with Session() as db:
        await refund_credits(db, USER, "write_summary", email="qa@x.com")
    [run] = await runs(Session)
    assert run.outcome == "failed"  # an unlimited account's run counts too


async def test_a_refund_marks_only_its_own_action_once(Session):
    async with record_ai_usage(USER, "parse_resume"):
        _call()
    async with record_ai_usage(USER, "write_summary"):
        _call()
    await mark_run_failed("write_summary")
    await mark_run_failed("write_summary")  # nothing left to mark
    await mark_run_failed("tailor")  # never ran here
    got = {r.action: r.outcome for r in await runs(Session)}
    assert got == {"parse_resume": "delivered", "write_summary": "failed"}


async def test_no_model_call_is_no_run(Session):
    """A fully cached analysis calls no model and isn't charged."""
    async with record_ai_usage(USER, "analyze"):
        pass
    assert await runs(Session) == []


async def test_a_nested_action_is_counted_once_under_the_outer_one(Session):
    async with record_ai_usage(USER, "prep_questions"):
        _call()
        async with record_ai_usage(USER, "analyze"):
            _call()
    [run] = await runs(Session)
    assert (run.action, run.calls) == ("prep_questions", 2)


def test_every_charged_action_is_recorded():
    """A charged action outside record_ai_usage would be missing from the
    counts without anyone noticing."""
    recorded = set()
    for path in APP.rglob("*.py"):
        recorded |= set(re.findall(r'record_ai_usage\([^,()]+(?:\([^()]*\))?,\s*"(\w+)"', path.read_text(encoding="utf-8")))
    assert set(CREDIT_COSTS) <= recorded, set(CREDIT_COSTS) - recorded


async def _seed(Session, *rows):
    async with Session() as s:
        s.add_all([AiRun(id=uuid.uuid4(), action=a, outcome=o, calls=1, created_at=at) for a, o, at in rows])
        await s.commit()


async def get(path, headers):
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        return await c.get(path, headers=headers)


async def test_admin_analytics_counts_each_action_over_the_days_asked(Session):
    now = datetime.now(timezone.utc)
    await _seed(
        Session,
        ("tailor", "delivered", now), ("tailor", "delivered", now), ("tailor", "failed", now),
        ("cover_letter", "delivered", now),
        ("tailor", "delivered", now - timedelta(days=3)),
        ("tailor", "delivered", now - timedelta(days=40)),
    )
    assert (await get("/admin/analytics", auth())).status_code == 403  # not for customers

    def counts(body):
        return {a["action"]: (a["delivered"], a["failed"]) for a in body["actions"]}

    today = (await get("/admin/analytics?days=1", admin_auth())).json()
    assert counts(today) == {"tailor": (2, 1), "cover_letter": (1, 0)}
    assert today["actions"][0]["action"] == "tailor"  # most delivered first
    assert counts((await get("/admin/analytics?days=7", admin_auth())).json()) == {"tailor": (3, 1), "cover_letter": (1, 0)}
    everything = (await get("/admin/analytics?days=0", admin_auth())).json()
    assert counts(everything) == {"tailor": (4, 1), "cover_letter": (1, 0)}
    first = (now - timedelta(days=40)).astimezone(timezone(timedelta(hours=5, minutes=30))).date().isoformat()
    assert everything["since"] == first
    # Per day, newest first.
    days = [d["day"] for d in everything["by_day"]]
    assert days == sorted(days, reverse=True) and len(set(days)) == 3
    assert (await get("/admin/analytics?days=-1", admin_auth())).status_code == 422


async def test_days_are_indias_calendar(Session):
    """00:30 in India on a day is still the day before in UTC."""
    ist = timezone(timedelta(hours=5, minutes=30))
    late = datetime(2026, 12, 9, 19, 0, tzinfo=timezone.utc)  # 10 Dec, 00:30 India
    await _seed(Session, ("analyze", "delivered", late))
    [day] = (await get("/admin/analytics?days=0", admin_auth())).json()["by_day"]
    assert day["day"] == late.astimezone(ist).date().isoformat() == "2026-12-10"


async def test_nothing_recorded_yet(Session):
    body = (await get("/admin/analytics", admin_auth())).json()
    assert body == {"days": 30, "since": None, "actions": [], "by_day": []}


async def test_a_run_records_what_its_calls_cost(Session):
    """Priced at list prices (ai_budget.price_of); a failed run too, since it
    was paid for. The user, 2026-12-10: money for parsing."""
    from app.core.ai_budget import price_of

    async with record_ai_usage(USER, "parse_resume"):
        record_call(call_name="parse", model="gpt-6-luna", model_tier="premium", input_tokens=12_000,
                    output_tokens=3_000, reasoning_tokens=0, total_tokens=15_000)
    with pytest.raises(RuntimeError):
        async with record_ai_usage(USER, "parse_resume"):
            _call()
            raise RuntimeError("unreadable")
    a, b = await runs(Session)
    assert a.cost_usd == pytest.approx(price_of("gpt-6-luna", 12_000, 3_000))
    assert a.cost_usd == pytest.approx(0.0027)  # 12k x $0.10/M + 3k x $0.50/M
    assert b.outcome == "failed" and b.cost_usd > 0


async def test_admin_analytics_sums_the_cost_of_the_runs_that_have_one(Session):
    now = datetime.now(timezone.utc)
    async with Session() as s:
        s.add_all([
            AiRun(id=uuid.uuid4(), action="parse_resume", outcome="delivered", calls=1, cost_usd=0.0027, created_at=now),
            AiRun(id=uuid.uuid4(), action="parse_resume", outcome="failed", calls=1, cost_usd=0.0011, created_at=now),
            # Recorded before costs were: counted, not priced.
            AiRun(id=uuid.uuid4(), action="parse_resume", outcome="delivered", calls=1, cost_usd=None, created_at=now),
        ])
        await s.commit()
    [parse] = (await get("/admin/analytics?days=1", admin_auth())).json()["actions"]
    assert (parse["delivered"], parse["failed"], parse["priced"]) == (2, 1, 2)
    assert parse["cost_usd"] == pytest.approx(0.0038)
