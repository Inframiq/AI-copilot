"""One letter asked for twice is written and charged for once, and a letter
the server lost mid-write gives its credits back once. On a real Postgres:
the mocked tests can't show two requests at the same moment."""
import asyncio
import time
import uuid
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch

import jwt as pyjwt
import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.core import credits
from app.core.config import settings
from app.core.rate_limit import limiter
from app.db.models import CoverLetter, JobDescription, Resume, Subscription, utcnow
from app.db.session import get_db
from app.main import app
from app.routers import cover_letters as router

USER = uuid.UUID("00000000-0000-0000-0000-0000000000c1")


def auth():
    payload = {"sub": str(USER), "email": "asha@account.com", "aud": "authenticated", "exp": int(time.time()) + 3600}
    return {"Authorization": f"Bearer {pyjwt.encode(payload, settings.supabase_jwt_secret, algorithm='HS256')}"}


@pytest.fixture
async def Session(pg_uri, monkeypatch):
    from app.db.session import Base

    engine = create_async_engine(pg_uri)
    async with engine.begin() as conn:
        await conn.run_sync(lambda c: Base.metadata.create_all(c, checkfirst=True))
        await conn.execute(text("CREATE TABLE IF NOT EXISTS career_profiles (user_id uuid primary key, master_resume_id uuid)"))
        for column in ("contact", "experience", "education"):
            await conn.execute(text(f"ALTER TABLE career_profiles ADD COLUMN IF NOT EXISTS {column} jsonb"))
        await conn.execute(text(
            "TRUNCATE career_profiles, cover_letters, job_descriptions, resumes, tailoring_sessions, "
            "subscriptions, free_grant_ledger CASCADE"
        ))
    maker = async_sessionmaker(engine, expire_on_commit=False)

    async def _db():
        async with maker() as s:
            yield s

    app.dependency_overrides[get_db] = _db
    # The real credit functions: what is spent and given back is the point.
    monkeypatch.setattr(router, "spend_credits", credits.spend_credits)
    monkeypatch.setattr(router, "refund_credits", credits.refund_credits)
    monkeypatch.setattr(router, "AsyncSessionLocal", maker)
    monkeypatch.setattr(router, "get_ai_provider", lambda: AsyncMock())
    limiter.enabled = False
    yield maker
    limiter.enabled = True
    app.dependency_overrides.pop(get_db, None)
    await engine.dispose()


async def _seed(Session, *, remaining=50):
    resume, jd = uuid.uuid4(), uuid.uuid4()
    async with Session() as s:
        s.add(Subscription(
            user_id=USER, plan="free", status="active", credits_remaining=remaining, credits_allotment=50,
            current_period_start=utcnow(),
        ))
        s.add(Resume(id=resume, user_id=USER, title="R", content={}, template_id="ats_clean"))
        s.add(JobDescription(id=jd, user_id=USER, title="Data Analyst", raw_text="...", parsed={}))
        await s.commit()
    return {"resume_id": str(resume), "jd_id": str(jd)}


async def _state(Session):
    async with Session() as s:
        left = (await s.execute(select(Subscription.credits_remaining).where(Subscription.user_id == USER))).scalar_one()
        letters = (await s.execute(select(CoverLetter).where(CoverLetter.user_id == USER))).scalars().all()
    return left, letters


def _client():
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://test", headers=auth())


async def test_the_same_letter_asked_for_at_once_is_one_letter_and_one_charge(Session):
    body = await _seed(Session)
    with patch.object(router, "_run_cover_letter_background", AsyncMock()):
        async with _client() as c:
            answers = await asyncio.gather(*(c.post("/cover-letters", json=body) for _ in range(4)))
            assert {r.status_code for r in answers} == {202}
            assert len({r.json()["cover_letter_id"] for r in answers}) == 1
            left, letters = await _state(Session)
            assert (left, len(letters)) == (47, 1)

            # Worded another way is another letter.
            other = await c.post("/cover-letters", json={**body, "humanize_level": 20})
            assert other.json()["cover_letter_id"] != answers[0].json()["cover_letter_id"]
    assert (await _state(Session))[0] == 44


async def test_a_finished_letter_can_be_written_again(Session):
    body = await _seed(Session)
    with patch.object(router, "_run_cover_letter_background", AsyncMock()):
        async with _client() as c:
            first = (await c.post("/cover-letters", json=body)).json()["cover_letter_id"]
            async with Session() as s:
                (await s.get(CoverLetter, uuid.UUID(first))).status = "completed"
                await s.commit()
            assert (await c.post("/cover-letters", json=body)).json()["cover_letter_id"] != first
    assert (await _state(Session))[0] == 44


async def _pending(Session, body, minutes_ago):
    letter = uuid.uuid4()
    async with Session() as s:
        s.add(CoverLetter(
            id=letter, user_id=USER, resume_id=uuid.UUID(body["resume_id"]), jd_id=uuid.UUID(body["jd_id"]),
            humanize_level=50, status="pending", created_at=datetime.now(timezone.utc) - timedelta(minutes=minutes_ago),
        ))
        await s.commit()
    return letter


async def test_a_letter_lost_mid_write_fails_and_is_refunded_once(Session):
    body = await _seed(Session, remaining=40)
    letter = await _pending(Session, body, minutes_ago=6)
    async with _client() as c:
        polls = await asyncio.gather(*(c.get(f"/cover-letters/{letter}") for _ in range(4)))
    assert [r.json()["status"] for r in polls] == ["failed"] * 4
    assert (await _state(Session))[0] == 43

    # The writer failing late gives nothing back a second time.
    with patch.object(router, "analyze_jd_match", AsyncMock(side_effect=RuntimeError("late"))):
        await router._run_cover_letter_background(letter, USER, {}, "...", "Data Analyst", None, 50, AsyncMock(), None)
    assert (await _state(Session))[0] == 43


async def test_a_letter_still_being_written_is_waited_for(Session):
    body = await _seed(Session, remaining=40)
    letter = await _pending(Session, body, minutes_ago=2)
    async with _client() as c:
        assert (await c.get(f"/cover-letters/{letter}")).json()["status"] == "pending"
    assert (await _state(Session))[0] == 40
