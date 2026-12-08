"""One reading of each job post (services/job_reading, the user's rule
2026-12-08): the company belongs to the job, and the job page, Analyze,
tailoring and the review all score against the reading for that company.

The job page analyzed without a company while the Studio sent one, so one
job carried two term lists and two "before" scores (50.4 and 57)."""
import uuid
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from httpx import ASGITransport, AsyncClient

from app.db.session import get_db
from app.main import app
from app.schemas.jd import JDOut
from app.services.job_reading import job_company, reading, shown_reading
from app.services.tailoring import JDAnalysis, JDMatchAnalysis
from tests.test_jd_and_tailor_endpoints import (
    _locked, make_auth_header, make_jd, make_mock_db, make_resume,
)

PLAIN = {"exact_technical_tools": ["Python", "Go"], "methodologies_and_frameworks": [],
         "domain_expertise_themes": [], "seniority_indicators": [], "ats_filter_phrases": [],
         "nice_to_have_skills": []}
ACME = {**PLAIN, "exact_technical_tools": ["Python", "Kubernetes"]}


def _job(company=None):
    jd = make_jd()
    jd.company_name = company
    jd.parsed = {"agent1": PLAIN, "by_company": {"acme": {"agent1": ACME}}}
    return jd


# ── the pure rule ───────────────────────────────────────────────────────────

def test_the_company_typed_for_a_run_wins_else_the_jobs_own():
    assert job_company("Globex", "Acme") == "Globex"
    assert job_company("  ", "Acme") == "Acme"
    assert job_company(None, None) is None
    assert job_company("", "  ") is None


def test_a_job_with_a_company_reads_that_companys_reading():
    parsed = _job().parsed
    assert reading(parsed, "Acme")[0] == ACME
    assert reading(parsed, None)[0] == PLAIN
    # Not read for this company yet: nothing, so Analyze reads the post with it.
    assert reading(parsed, "Globex") == (None, None)


def test_display_falls_back_to_the_plain_reading_until_the_companys_has_run():
    parsed = _job().parsed
    assert shown_reading(parsed, "Acme") == ACME
    assert shown_reading(parsed, "Globex") == PLAIN
    assert shown_reading(parsed, None) == PLAIN


def test_the_job_pages_skill_chips_are_the_terms_its_company_reading_scores():
    jd = _job("Acme")
    chips = JDOut.model_validate(jd).parsed_skills
    assert "Kubernetes" in chips and "Go" not in chips
    assert "Go" in JDOut.model_validate(_job(None)).parsed_skills


# ── Analyze ─────────────────────────────────────────────────────────────────

def _analysis():
    return JDMatchAnalysis(
        jd_analysis=JDAnalysis(**ACME), matched_skills=["Python"], missing_skills=["Kubernetes"],
        ats_score=50, company_keywords=[], semantic_verdicts={},
    )


async def _analyze(jd, company=None):
    override, db = make_mock_db()
    resume = make_resume()
    rr = MagicMock(); rr.scalar_one_or_none.return_value = resume
    jr = MagicMock(); jr.scalar_one_or_none.return_value = jd
    db.execute = AsyncMock(side_effect=[rr, jr, _locked(jd)])
    app.dependency_overrides[get_db] = override
    body = {"resume_id": str(resume.id), "jd_id": str(jd.id)}
    if company is not None:
        body["company_name"] = company
    try:
        with patch("app.routers.ai.analyze_jd_match", new=AsyncMock(return_value=_analysis())) as run, \
             patch("app.routers.ai.spend_credits", new=AsyncMock()), \
             patch("app.routers.ai.refund_credits", new=AsyncMock()):
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
                r = await c.post("/ai/analyze", json=body, headers=make_auth_header())
        return r, run
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.mark.asyncio
async def test_the_job_page_analysis_reads_the_post_with_the_jobs_company():
    """The job page sends no company; the job has one."""
    jd = _job("Acme")
    r, run = await _analyze(jd)
    assert r.status_code == 200
    assert run.call_args.kwargs["company_name"] == "Acme"
    assert run.call_args.kwargs["cached_jd_analysis"].exact_technical_tools == ["Python", "Kubernetes"]


@pytest.mark.asyncio
async def test_a_job_without_a_company_keeps_the_plain_reading():
    jd = _job(None)
    r, run = await _analyze(jd)
    assert r.status_code == 200
    assert run.call_args.kwargs["company_name"] is None
    assert run.call_args.kwargs["cached_jd_analysis"].exact_technical_tools == ["Python", "Go"]


@pytest.mark.asyncio
async def test_a_company_typed_for_an_analysis_becomes_the_jobs():
    jd = _job(None)
    r, run = await _analyze(jd, company="Acme")
    assert r.status_code == 200
    assert jd.company_name == "Acme"
    assert run.call_args.kwargs["cached_jd_analysis"].exact_technical_tools == ["Python", "Kubernetes"]


# ── Tailor ──────────────────────────────────────────────────────────────────

async def _tailor(jd, company=None):
    override, db = make_mock_db()
    resume = make_resume()

    def res(v):
        m = MagicMock(); m.scalar_one_or_none.return_value = v
        return m

    db.execute = AsyncMock(side_effect=[res(resume), res(jd), res(None), res(None)])

    def add(obj):
        if getattr(obj, "id", None) is None:
            obj.id = uuid.uuid4()
            obj.status = obj.status or "pending"

    db.add = MagicMock(side_effect=add)
    app.dependency_overrides[get_db] = override
    body = {"resume_id": str(resume.id), "jd_id": str(jd.id), "humanize_level": 50}
    if company is not None:
        body["company_name"] = company
    try:
        with patch("app.routers.ai.spend_credits", new=AsyncMock()), \
             patch("app.routers.ai._run_tailoring_background", new=AsyncMock()) as bg:
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
                r = await c.post("/ai/tailor", json=body, headers=make_auth_header())
        return r, bg
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.mark.asyncio
async def test_a_tailor_with_an_empty_box_uses_the_jobs_company_and_its_reading():
    jd = _job("Acme")
    r, bg = await _tailor(jd)
    assert r.status_code == 202
    args = bg.call_args.args
    assert args[6] == "Acme"                                         # company_name
    assert args[8].exact_technical_tools == ["Python", "Kubernetes"]  # cached reading


@pytest.mark.asyncio
async def test_a_company_typed_for_a_tailor_becomes_the_jobs():
    jd = _job(None)
    r, bg = await _tailor(jd, company="Acme")
    assert r.status_code == 202
    assert jd.company_name == "Acme"
    assert bg.call_args.args[6] == "Acme"


@pytest.mark.asyncio
async def test_a_job_without_a_company_tailors_as_before():
    jd = _job(None)
    r, bg = await _tailor(jd)
    assert r.status_code == 202
    assert bg.call_args.args[6] is None
    assert bg.call_args.args[8].exact_technical_tools == ["Python", "Go"]
