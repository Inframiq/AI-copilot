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
from app.core.credits import CREDIT_COSTS, refund_credits
from app.core.usage import mark_run_failed, record_ai_usage, record_call
from app.db.models import AiRun, AiUsageEvent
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


async def test_a_refund_after_the_run_marks_it_failed(Session):
    """The empty-result paths (a summary that fails its checks, notes with no
    point in them) refund after the model returned: nothing was delivered."""
    async with record_ai_usage(USER, "write_summary"):
        _call()
    async with Session() as db:
        await refund_credits(db, USER, "write_summary")
    [run] = await runs(Session)
    assert run.outcome == "failed"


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
    # The ATS Checker costs credits but runs no model, so there is no AI run.
    charged = set(CREDIT_COSTS) - {"ats_check"}
    assert charged <= recorded, charged - recorded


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
    nothing = {"calls": 0, "input_tokens": 0, "output_tokens": 0, "cost_usd": 0}
    assert body == {
        "days": 30, "since": None, "usage_since": None, "total": nothing, "actions": [], "by_day": [],
        "usage_by_day": [], "by_model": [], "by_user": [],
    }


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


# ── tokens and cost (the user, 2026-12-17: input and output tokens, Luna /
# Terra / Sol, each account's use, cost, the last hour, a custom period) ──

OTHER = uuid.uuid4()


def _event(model, tokens_in, tokens_out, at, *, action="tailor", user=USER):
    return AiUsageEvent(
        id=uuid.uuid4(), user_id=user, action=action, call_name="c", model=model, model_tier="premium",
        input_tokens=tokens_in, output_tokens=tokens_out, reasoning_tokens=0, total_tokens=tokens_in + tokens_out,
        created_at=at,
    )


async def _seed_events(Session, *events):
    async with Session() as s:
        s.add_all(events)
        await s.commit()


async def analytics(query=""):
    r = await get(f"/admin/analytics{query}", admin_auth())
    assert r.status_code == 200, r.text
    return r.json()


async def test_tokens_and_cost_per_model_account_action_and_day(Session):
    now = datetime.now(timezone.utc)
    await _seed_events(
        Session,
        _event("gpt-6-luna", 1_000_000, 200_000, now),                      # 0.10 + 0.10
        _event("gpt-6-luna", 500_000, 0, now, action="analyze", user=OTHER),  # 0.05
        _event("gpt-6.1-terra", 100_000, 10_000, now),                      # 0.10 + 0.05
        _event("gpt-6.2-sol", 200_000, 10_000, now, user=OTHER),            # 0.40 + 0.10
    )
    await _seed(Session, ("tailor", "delivered", now))
    body = await analytics("?days=1")

    assert body["total"] == {
        "calls": 4, "input_tokens": 1_800_000, "output_tokens": 220_000, "cost_usd": pytest.approx(0.90),
    }
    models = {m["model"]: m for m in body["by_model"]}
    assert models["gpt-6-luna"]["input_tokens"] == 1_500_000 and models["gpt-6-luna"]["calls"] == 2
    assert models["gpt-6.1-terra"]["cost_usd"] == pytest.approx(0.15)
    assert models["gpt-6.2-sol"]["cost_usd"] == pytest.approx(0.50)
    # Each account's own use, the costliest first.
    assert [(u["user_id"], u["input_tokens"], u["output_tokens"]) for u in body["by_user"]] == [
        (str(OTHER), 700_000, 10_000), (str(USER), 1_100_000, 210_000),
    ]
    actions = {a["action"]: a for a in body["actions"]}
    assert (actions["tailor"]["delivered"], actions["tailor"]["calls"]) == (1, 3)
    assert actions["analyze"]["cost_usd"] == pytest.approx(0.05)
    # Every breakdown adds up to the total.
    for part in ("actions", "usage_by_day", "by_model", "by_user"):
        for figure in ("calls", "input_tokens", "output_tokens", "cost_usd"):
            assert sum(row[figure] for row in body[part]) == pytest.approx(body["total"][figure]), (part, figure)


async def test_a_web_search_costs_money_but_is_no_token(Session):
    from app.core.ai_budget import WEB_SEARCH_MODEL

    await _seed_events(Session, _event(WEB_SEARCH_MODEL, 3, 0, datetime.now(timezone.utc)))
    body = await analytics("?days=1")
    assert (body["total"]["input_tokens"], body["total"]["cost_usd"]) == (0, pytest.approx(0.03))
    [row] = body["by_model"]
    assert (row["searches"], row["input_tokens"]) == (3, 0)


async def test_the_last_hour_is_sixty_minutes_back_from_now(Session):
    now = datetime.now(timezone.utc)
    inside, outside = now - timedelta(minutes=55), now - timedelta(minutes=65)
    await _seed(Session, ("tailor", "delivered", inside), ("tailor", "delivered", outside))
    await _seed_events(Session, _event("gpt-6-luna", 10, 5, inside), _event("gpt-6-luna", 1000, 500, outside))
    body = await analytics("?hours=1")
    assert body["total"]["input_tokens"] == 10
    assert body["actions"][0]["delivered"] == 1


async def test_a_custom_period_is_indian_days_with_both_ends_included(Session):
    def ist(day, hour, minute):
        return datetime(2026, 12, day, hour, minute, tzinfo=timezone(timedelta(hours=5, minutes=30)))

    moments = {"before": ist(9, 23, 59), "first": ist(10, 0, 0), "last": ist(12, 23, 59), "after": ist(13, 0, 0)}
    await _seed(Session, *(("tailor", "delivered", at) for at in moments.values()))
    await _seed_events(Session, *(_event("gpt-6-luna", 1, 1, at) for at in moments.values()))
    body = await analytics("?start=2026-12-10&end=2026-12-12")
    assert [d["day"] for d in body["usage_by_day"]] == ["2026-12-12", "2026-12-10"]
    assert [d["day"] for d in body["by_day"]] == ["2026-12-12", "2026-12-10"]
    assert body["total"]["calls"] == 2
    assert body["usage_since"] == "2026-12-09"  # all that is on record, whatever the period
    assert (await analytics("?start=2026-12-12&end=2026-12-12"))["total"]["calls"] == 1


@pytest.mark.parametrize("query", [
    "?start=2026-12-10", "?end=2026-12-10", "?start=2026-12-12&end=2026-12-10",
    "?start=0001-01-01&end=9999-12-31", "?start=yesterday&end=today", "?hours=0", "?hours=1000",
])
async def test_a_period_that_makes_no_sense_is_refused(Session, query):
    assert (await get(f"/admin/analytics{query}", admin_auth())).status_code == 422


async def test_use_from_before_runs_were_counted_still_shows(Session):
    """Tokens are on record from September, runs only from 9 December."""
    await _seed_events(Session, _event("gpt-4.1-mini", 1000, 100, datetime(2026, 10, 1, tzinfo=timezone.utc)))
    body = await analytics("?days=0")
    [tailor] = body["actions"]
    assert (tailor["delivered"], tailor["input_tokens"]) == (0, 1000)
    assert (body["since"], body["usage_since"]) == (None, "2026-10-01")


def test_every_model_in_use_has_a_price():
    """An unlisted model is priced as an expensive one (ai_budget), which
    would show a cost nobody paid."""
    from app.core.ai_budget import _PRICES_PER_MILLION
    from app.core.config import Settings

    for name, field in Settings.model_fields.items():
        if name.startswith("openai_model_"):
            assert any(field.default.startswith(k) for k in _PRICES_PER_MILLION), name
