"""A certification a job asks for is not a skill (the user, 2026-12-22: a job
naming Security+, CEH and SC-200 listed them under "Skills from JD", and the
review offered them as skills to add)."""
import json
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock

import pytest

from app.db.models import JobDescription, TailoringSession
from app.schemas.jd import JDOut
from app.services.ats_check import jd_hard_terms
from app.services.certification_names import certifications_among, is_certification
from app.services.outside_field import NewPointsOutput, run_outside_field
from app.services.tailoring import (
    BulletMapping, GapFillerOutput, JDAnalysis, MappingPlan, RewrittenBullet, SemanticMatchResult, WriterOutput,
    _QuantifyOutput, run_tailoring_pipeline,
)
from tests.test_repeated_requests_at_once import USER, Session, _client, auth  # noqa: F401 (Session is a fixture)

POST = """Familiarity with tools such as Nmap, Nessus or equivalent.
Knowledge of ISO 27001 and CIS Controls.
Relevant certifications training such as Security+, CEH, SC200, SC300, SC100, eJPT, XYZ-Pro or equivalent."""
CERTS = ["Security+", "CEH", "SC-200", "SC-300", "SC-100", "eJPT", "XYZ-Pro"]
AGENT1 = {
    "exact_technical_tools": ["Nmap", "Nessus"], "methodologies_and_frameworks": ["ISO 27001"],
    "ats_filter_phrases": ["patch management"], "nice_to_have_skills": ["CIS Controls", *CERTS],
    "domain_expertise_themes": [], "seniority_indicators": [], "core_responsibilities": [], "target_job_titles": [],
}
RESUME = {
    "skills": ["Python"], "certifications": ["eJPT - INE Security"],
    "experience": [{"title": "Intern", "company": "Acme", "bullets": ["Scanned the office network for weak passwords"]}],
}


@pytest.mark.parametrize("name", [
    "Security+", "CompTIA Security+", "CEH", "ceh", "Certified Ethical Hacker", "Ethical Hacker (CEH)", "SC-200", "SC200",
    "Microsoft SC-300", "AZ-104", "SAA-C03", "eJPTv2", "OSCP", "CCNA", "PMP", "AWS Certified Solutions Architect",
    "AWS certification", "Google Project Management Professional Certificate", "Meta Certified Digital Marketing Associate",
    "Lean Six Sigma Green Belt", "ISO 27001 Lead Auditor", "ITIL 4 Foundation", "Chartered Accountant", "IELTS",
])
def test_a_certification_is_recognised(name):
    assert is_certification(name)


@pytest.mark.parametrize("name", [
    "ISO 27001", "CIS Controls", "NIST Cybersecurity Framework", "ITIL", "PRINCE2", "Six Sigma", "Google Analytics", "AWS",
    "Azure", "SSL certificates", "digital certificates", "ISO 9001 certification", "SOC 2 certification", "Certificate Management",
    "product certification", "C++", "MCP", "SOC 2", "EC2", "S3", "SAP", "Data Analysis", "Cloud", "CPA", "CSM", "CISA", "", "A",
])
def test_a_skill_or_a_standard_is_not(name):
    assert not is_certification(name)


def test_no_skill_the_app_knows_is_taken_for_one():
    data = json.loads(Path("app/services/skill_names.json").read_text(encoding="utf-8"))["names"]
    names = [n for e in data for n in ([e] if isinstance(e, str) else e)]
    assert certifications_among(names) == []


def test_the_post_settles_a_name_that_means_two_things():
    assert is_certification("CPA", "CPA required, with 3 years in audit.")
    assert is_certification("CSM", "Certifications: CSM, PMP")
    assert not is_certification("CPA", "Own ROAS, CPA and CTR for paid campaigns.")
    assert not is_certification("CISA", "Track CISA and NIST guidance.")
    # What a post lists as certifications, unless it is a skill's own name.
    assert is_certification("XYZ-Pro", POST)
    assert not is_certification("AWS", "Certifications such as AWS, Azure preferred")
    assert not is_certification("Nmap", POST)


def test_a_crafted_post_reads_quickly():
    start = time.perf_counter()
    for post in ("certifications such as " * 2000, "certification " * 3500, "CPA " * 12000, "a, " * 16000, "(" * 50000):
        is_certification("CPA", post)
        is_certification("Foo", post)
    assert time.perf_counter() - start < 3


def test_the_job_page_lists_them_apart():
    jd = JDOut(
        id=uuid.uuid4(), user_id=uuid.uuid4(), title="T", raw_text=POST, parsed={"agent1": AGENT1}, status="not_applied",
        created_at=datetime.now(timezone.utc),
    )
    assert jd.parsed_skills == ["Nmap", "Nessus", "ISO 27001", "CIS Controls"]
    assert jd.parsed_keywords == ["patch management"]
    assert jd.parsed_certifications == CERTS


def _provider(sent):
    """Every model reply, with Agent 2 and the point writer breaking the rule."""
    replies = {
        MappingPlan: MappingPlan(
            mapping_plan=[BulletMapping(
                original_bullet_id="exp0_b0", original_text=RESUME["experience"][0]["bullets"][0], transformation="INJECT",
                target_jd_keywords_to_inject=["CEH", "Nmap"], preserved_metrics=[], strategic_instruction="x",
            )],
            plausible_skills_to_add=["CEH", "Nmap"],
        ),
        WriterOutput: WriterOutput(
            rewritten_bullets=[RewrittenBullet(bullet_id="exp0_b0", rewritten_text="Scanned the office network with Nmap for weak passwords")],
            updated_skills=["Python"],
        ),
        SemanticMatchResult: SemanticMatchResult(verdicts=[]),
        GapFillerOutput: GapFillerOutput(),
        _QuantifyOutput: _QuantifyOutput(),
        NewPointsOutput: NewPointsOutput(points=[]),
    }

    async def complete(system, user, schema, **kwargs):
        sent[kwargs.get("call_name") or schema.__name__] = user
        if schema not in replies:
            raise ValueError("no summary here")
        return replies[schema]

    provider = MagicMock()
    provider.complete_structured = AsyncMock(side_effect=complete)
    return provider


async def test_tailoring_never_offers_one_as_a_skill_or_writes_one_in():
    sent = {}
    out = await run_tailoring_pipeline(
        RESUME, POST, 50, _provider(sent), MagicMock(), cached_jd_analysis=JDAnalysis(**AGENT1), priority_skills=["Security+"],
    )
    offered = [f.text for f in out.ats_fixes if f.type == "skill"] + out.suggested_skills
    assert "Nmap" in offered and "Nessus" in offered
    assert certifications_among(offered, POST) == []
    assert "CEH" not in out.bullet_rationale["exp0_b0"]["keywords"] and "Nmap" in out.bullet_rationale["exp0_b0"]["keywords"]
    # It still counts in the match, and one that is held is still matched.
    assert "eJPT" in out.matched_skills and "CEH" in out.missing_skills


async def test_neither_does_a_run_outside_the_persons_field():
    out = await run_outside_field(RESUME, POST, _provider({}), new_points=False, cached_jd_analysis=JDAnalysis(**AGENT1))
    offered = [f.text for f in out.ats_fixes if f.type == "skill"]
    assert "Nmap" in offered and certifications_among(offered, POST) == []


def test_no_point_is_asked_to_show_one():
    assert "CEH" not in jd_hard_terms(JDAnalysis(**{**AGENT1, "exact_technical_tools": ["Nmap", "CEH"]}))


async def test_a_run_saved_before_this_no_longer_offers_one(Session):  # noqa: F811
    """Both ways the review reads a run, and only what the run offers changes."""
    def fix(kind, gap, text):
        return {"id": f"{kind}:{gap}", "type": kind, "gap": gap, "text": text, "importance": "low", "grounded": False,
                "experience_index": None, "score_delta": 1, "default_accept": False}

    jd, sid = uuid.uuid4(), uuid.uuid4()
    async with Session() as s:
        s.add(JobDescription(id=jd, user_id=USER, title="Intern", raw_text=POST, parsed={"agent1": AGENT1}))
        await s.flush()
        s.add(TailoringSession(
            id=sid, user_id=USER, jd_id=jd, status="completed", tailored_content=RESUME, ats_score=40, ats_score_before=30,
            matched_skills=["Nmap", "eJPT"], missing_skills=["Nessus", "CEH"], suggested_skills=["Nessus", "CEH"],
            ats_fixes=[fix("skill", "SC-200", "SC-200"), fix("skill", "Nessus", "Nessus"),
                       fix("bullet", "CEH", "Earned CEH"), fix("headline", "job title", "Security Intern")],
        ))
        await s.commit()
    async with _client() as c:
        for path in (f"/ai/sessions/{sid}", "/ai/sessions/latest"):
            body = (await c.get(path, headers=auth())).json()
            assert [f["text"] for f in body["ats_fixes"]] == ["Nessus", "Security Intern"]
            assert body["suggested_skills"] == ["Nessus"]
            assert body["certifications"] == ["eJPT", "CEH"]
            assert body["matched_skills"] == ["Nmap", "eJPT"] and body["ats_score"] == 40
