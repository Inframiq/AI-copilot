"""Analyzing a job, and tailoring to it, asked for again while it runs is one
piece of work and one charge; a tailoring run the server lost gives its
credits back, once; and looking (a refresh, the job's page) never starts a
paid run. On a real Postgres: mocks can't show two requests at once."""
import asyncio
import uuid
from datetime import timedelta
from unittest.mock import AsyncMock, patch

import pytest
from sqlalchemy import select, update

from app.core import credits
from app.core.usage import record_call
from app.db.models import JobDescription, Resume, TailoringSession, utcnow
from app.routers import ai as ai_router
from app.routers import jd as jd_router
from app.services import tailor_runs
from app.services.tailoring import JDAnalysis
from tests.test_repeated_requests_at_once import (  # noqa: F401 (Session is a fixture)
    USER, Session, _client, _credits, auth,
)

ANALYZE = credits.CREDIT_COSTS["analyze"]
TAILOR = credits.CREDIT_COSTS["tailor"]
RESUME = {"contact": {"name": "A B", "email": "a@example.com"}, "summary": "Analyst.",
          "experience": [], "education": [], "skills": ["SQL"]}


@pytest.fixture
async def job(Session, monkeypatch):  # noqa: F811
    """A résumé and a job, and the real credit functions on the AI routes."""
    monkeypatch.setattr(ai_router, "spend_credits", credits.spend_credits)
    monkeypatch.setattr(ai_router, "refund_credits", credits.refund_credits)
    monkeypatch.setattr(tailor_runs, "refund_credits", credits.refund_credits)
    monkeypatch.setattr(ai_router, "one_start_at_a_time", tailor_runs.one_start_at_a_time)
    monkeypatch.setattr(jd_router, "give_up_lost_runs", tailor_runs.give_up_lost_runs)
    monkeypatch.setattr(ai_router, "AsyncSessionLocal", Session)
    resume, jd = uuid.uuid4(), uuid.uuid4()
    async with Session() as s:
        s.add(Resume(id=resume, user_id=USER, title="Mine", content=RESUME, template_id="ats_clean"))
        s.add(JobDescription(id=jd, user_id=USER, title="Analyst", raw_text="Analyst with SQL.", parsed={}))
        await s.commit()
    return {"resume_id": str(resume), "jd_id": str(jd)}


# Only for a request that never gets there: a loaded machine takes seconds
# over the first one.
PATIENCE = 30


async def _begun(match, *asked):
    """Wait for the analysis to start. If it doesn't, stop the requests: one
    left running keeps its lock, and the next test's TRUNCATE waits on it."""
    try:
        await asyncio.wait_for(match.started.wait(), timeout=PATIENCE)
    except BaseException:
        for a in asked:
            a.cancel()
        await asyncio.gather(*asked, return_exceptions=True)
        raise


class Match:
    """The match analysis, stood in for: counts its runs, and holds each one
    until `finish` is set."""

    def __init__(self, hold=False):
        self.runs = 0
        self.started = asyncio.Event()
        self.finish = asyncio.Event()
        if not hold:
            self.finish.set()

    async def __call__(self, content, text, provider, **kw):
        if kw.get("cached_jd_analysis") is None or kw.get("cached_semantic_verdicts") is None:
            self.runs += 1
            record_call(call_name="analyze", model="m", model_tier="premium",
                        input_tokens=1, output_tokens=1, reasoning_tokens=0, total_tokens=2)
            self.started.set()
            await asyncio.wait_for(self.finish.wait(), timeout=PATIENCE)

        class Out:
            ats_score, matched_skills, missing_skills = 61, ["SQL"], ["Python"]
            company_keywords, title_match, semantic_verdicts = [], "", {"python": "missing"}
            jd_analysis = JDAnalysis(exact_technical_tools=["SQL", "Python"], methodologies_and_frameworks=[],
                                     domain_expertise_themes=[], seniority_indicators=[], ats_filter_phrases=[])
        return Out()


async def _sessions(Session):  # noqa: F811
    async with Session() as s:
        return (await s.execute(select(TailoringSession).order_by(TailoringSession.created_at))).scalars().all()


async def _lost_run(Session, job, minutes=10):  # noqa: F811
    """A run paid for and started this long ago by a server since restarted."""
    sid = uuid.uuid4()
    async with Session() as s:
        s.add(TailoringSession(id=sid, user_id=USER, resume_id=uuid.UUID(job["resume_id"]),
                               jd_id=uuid.UUID(job["jd_id"]), humanize_level=50, status="pending",
                               created_at=utcnow() - timedelta(minutes=minutes)))
        await credits.spend_credits(s, USER, "tailor")
        await s.commit()
    return sid


async def test_the_same_analysis_asked_for_twice_is_one_run_and_one_charge(Session, job):  # noqa: F811
    """A refresh, a second tab or a lost reply pressed again."""
    match = Match(hold=True)
    with patch.object(ai_router, "analyze_jd_match", match):
        async with _client() as c:
            asked = [asyncio.create_task(c.post("/ai/analyze", headers=auth(), json=job)) for _ in range(3)]
            await _begun(match, *asked)
            await asyncio.sleep(0.4)
            match.finish.set()
            replies = [await a for a in asked]
    assert [r.status_code for r in replies] == [200] * 3, [r.text for r in replies]
    assert {r.json()["ats_score"] for r in replies} == {61}
    assert match.runs == 1
    assert await _credits(Session) == 50 - ANALYZE


async def test_a_job_deleted_while_it_is_analyzed_is_not_charged(Session, job):  # noqa: F811
    match = Match(hold=True)
    with patch.object(ai_router, "analyze_jd_match", match):
        async with _client() as c:
            asked = asyncio.create_task(c.post("/ai/analyze", headers=auth(), json=job))
            await _begun(match, asked)
            assert (await c.delete(f"/jd/{job['jd_id']}", headers=auth())).status_code == 204
            match.finish.set()
            r = await asked
    assert r.status_code == 404, r.text
    assert await _credits(Session) == 50


async def test_an_analysis_that_fails_says_so_and_costs_nothing(Session, job):  # noqa: F811
    with patch.object(ai_router, "analyze_jd_match", AsyncMock(side_effect=RuntimeError("model down"))):
        async with _client() as c:
            r = await c.post("/ai/analyze", headers=auth(), json=job)
    assert r.status_code == 502
    assert "No credits were used" in r.json()["detail"]
    assert await _credits(Session) == 50


async def test_looking_at_a_job_never_runs_its_analysis(Session, job):  # noqa: F811
    """The job's page asks for the saved analysis only: opening it after the
    résumé was edited used to run, and charge for, a new one."""
    match = Match()
    look = {**job, "saved_only": True}
    with patch.object(ai_router, "analyze_jd_match", match):
        async with _client() as c:
            assert (await c.post("/ai/analyze", headers=auth(), json=look)).status_code == 204
            assert match.runs == 0 and await _credits(Session) == 50
            await c.post("/ai/analyze", headers=auth(), json=job)
            seen = await c.post("/ai/analyze", headers=auth(), json=look)
            assert seen.status_code == 200 and seen.json()["ats_score"] == 61
            async with Session() as s:
                await s.execute(update(Resume).values(content={**RESUME, "skills": ["SQL", "Excel"]}))
                await s.commit()
            assert (await c.post("/ai/analyze", headers=auth(), json=look)).status_code == 204
    assert match.runs == 1
    assert await _credits(Session) == 50 - ANALYZE


async def test_two_tailors_at_once_are_one_run_and_one_charge(Session, job):  # noqa: F811
    with patch.object(ai_router, "_run_tailoring_background", AsyncMock()) as work:
        async with _client() as c:
            replies = await asyncio.gather(*(c.post("/ai/tailor", headers=auth(), json=job) for _ in range(4)))
    assert {r.status_code for r in replies} == {202}
    assert len({r.json()["session_id"] for r in replies}) == 1
    assert len(await _sessions(Session)) == 1 and work.await_count == 1
    assert await _credits(Session) == 50 - TAILOR


async def test_a_lost_tailor_is_failed_and_refunded_once(Session, job):  # noqa: F811
    """A deploy in the middle of a run left it pending for good, with its
    credits spent."""
    sid = await _lost_run(Session, job)
    async with _client() as c:
        replies = await asyncio.gather(*(
            [c.get(f"/ai/sessions/{sid}", headers=auth()) for _ in range(3)]
            + [c.get("/jd", headers=auth()) for _ in range(3)]
        ))
        assert {r.status_code for r in replies} == {200}
        assert (await c.get(f"/ai/sessions/{sid}", headers=auth())).json()["status"] == "failed"
    assert await _credits(Session) == 50


async def test_a_run_still_going_is_left_alone(Session, job):  # noqa: F811
    sid = await _lost_run(Session, job, minutes=2)
    async with _client() as c:
        await c.get("/jd", headers=auth())
        assert (await c.get(f"/ai/sessions/{sid}", headers=auth())).json()["status"] == "pending"
    assert await _credits(Session) == 50 - TAILOR


async def test_a_run_that_fails_is_marked_and_refunded(Session, job):  # noqa: F811
    with patch.object(ai_router, "run_tailoring_pipeline", AsyncMock(side_effect=RuntimeError("down"))):
        async with _client() as c:
            r = await c.post("/ai/tailor", headers=auth(), json=job)
    assert r.status_code == 202
    assert [s.status for s in await _sessions(Session)] == ["failed"]
    assert await _credits(Session) == 50


async def test_a_run_failing_after_it_was_given_up_on_is_not_refunded_twice(Session, job):  # noqa: F811
    sid = await _lost_run(Session, job)
    async with Session() as s:  # room under the allotment for a second refund to show
        await credits.spend_credits(s, USER, "tailor")
        await s.commit()
    async with _client() as c:
        await c.get(f"/ai/sessions/{sid}", headers=auth())
    with patch.object(ai_router, "run_tailoring_pipeline", AsyncMock(side_effect=RuntimeError("late"))):
        await ai_router._run_tailoring_background(
            sid, USER, RESUME, "Analyst with SQL.", 50, None, None, [], None)
    assert await _credits(Session) == 50 - TAILOR


async def test_opening_the_review_again_never_starts_a_run(Session, job):  # noqa: F811
    """A refresh, or the browser's Back, picks up the run there is."""
    look = {**job, "start": False}
    with patch.object(ai_router, "_run_tailoring_background", AsyncMock()) as work:
        async with _client() as c:
            assert (await c.post("/ai/tailor", headers=auth(), json=look)).status_code == 204
            assert await _credits(Session) == 50 and work.await_count == 0
            sid = (await c.post("/ai/tailor", headers=auth(), json=job)).json()["session_id"]
            running = await c.post("/ai/tailor", headers=auth(), json=look)
            assert (running.status_code, running.json()["session_id"], running.json()["status"]) == (202, sid, "pending")
            async with Session() as s:
                await s.execute(update(TailoringSession).values(status="completed"))
                await s.commit()
            done = await c.post("/ai/tailor", headers=auth(), json=look)
            assert (done.json()["session_id"], done.json()["status"]) == (sid, "completed")
    assert await _credits(Session) == 50 - TAILOR
