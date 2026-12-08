"""Tailoring must never leave the résumé scoring lower than it started
(the user's rule, 2026-12-08).

A review opened at 31.6 for a résumé whose "before" was 61: the run was
tailored with a company name, so it parsed the post with the company's
research — but the review re-scored against the JD's no-company parse, a
different term list, and half the run's verdicts matched no term at all.
These tests hold the review to the run's own parse, and hold the run to
starting everything that lowers the score switched off.
"""
import uuid

import pytest

from app.services.ats import AtsFix, fix_lowers_score, review_score, score_content
from app.services.summary_writer import SummaryDraft
from app.services.tailoring import (
    BulletMapping, JDAnalysis, MappingPlan, RewrittenBullet, WriterOutput, run_tailoring_pipeline,
)
from tests.test_jd_and_tailor_endpoints import TEST_USER_ID, _post_project_score
from tests.test_summary_writer import GOOD, JAVA, _db, _jd, _pipeline_provider


def _parse(tools, titles=()):
    return {
        "exact_technical_tools": list(tools), "methodologies_and_frameworks": [],
        "domain_expertise_themes": [], "seniority_indicators": [], "ats_filter_phrases": [],
        "core_responsibilities": [], "target_job_titles": list(titles),
        "nice_to_have_skills": [], "importance": {},
    }


# ── the review scores with the parse the run used ───────────────────────────

def _company_run_session():
    """A run tailored with a company name: its parse (Python, Kubernetes,
    Terraform) is not the JD's cached no-company one (Python, Go). The
    run's semantic check found Terraform in other words."""
    from app.db.models import JobDescription, TailoringSession

    run_parse = _parse(["Python", "Kubernetes", "Terraform"])
    jd = JobDescription(
        id=uuid.uuid4(), user_id=uuid.UUID(TEST_USER_ID), title="T", raw_text="post",
        parsed={
            "agent1": _parse(["Python", "Go"]),
            "semantic": {"fingerprint": "x", "verdicts": {"go": "missing"}},
            "by_company": {"acme": {"agent1": run_parse}},
        },
        status="applied",
    )
    content = {"skills": [], "experience": [{"title": "E", "bullets": [
        "Ran Python services on Kubernetes, provisioned as code",
    ]}]}
    sess = TailoringSession(
        id=uuid.uuid4(), user_id=uuid.UUID(TEST_USER_ID), jd_id=jd.id, status="completed",
        ats_score=100, ats_score_before=100, matched_skills=[], missing_skills=[],
        company_keywords=[], suggested_skills=[], ats_fixes=[], bullet_rationale={},
        tailored_content=content,
        score_verdicts={
            "before": {"terraform": "matched"}, "after": {"terraform": "matched"},
            "jd_analysis": run_parse, "requirements": None,
        },
    )
    sess.jd = jd
    return sess, jd, content


@pytest.mark.asyncio
async def test_the_review_scores_with_the_runs_own_parse_not_the_jds_other_one():
    sess, jd, content = _company_run_session()
    r = await _post_project_score(sess, {
        "session_id": str(sess.id), "accepted_fix_ids": [], "content": content,
        "accepted_bullet_ids": [], "original_bullets": {},
    }, jd=jd)
    assert r.status_code == 200
    # Python + Kubernetes word for word, Terraform by the run's semantic
    # check: 100. Against the JD's other parse it was 50 (Go missing).
    assert r.json()["projected_score_exact"] == 100


@pytest.mark.asyncio
async def test_an_older_client_without_kept_ids_still_scores_with_the_runs_verdicts():
    sess, jd, content = _company_run_session()
    r = await _post_project_score(sess, {
        "session_id": str(sess.id), "accepted_fix_ids": [], "content": content,
    }, jd=jd)
    assert r.status_code == 200
    assert r.json()["projected_score_exact"] == 100


@pytest.mark.asyncio
async def test_a_session_stored_before_runs_kept_their_parse_uses_the_jds():
    sess, jd, content = _company_run_session()
    sess.score_verdicts = None
    r = await _post_project_score(sess, {
        "session_id": str(sess.id), "accepted_fix_ids": [], "content": content,
    }, jd=jd)
    assert r.status_code == 200
    assert r.json()["projected_score_exact"] == 50   # Python of Python, Go


# ── the run starts whatever lowers the score switched off ───────────────────

KAFKA_POST = "Backend Engineer, Java, Kafka, REST APIs"


def _rewrite_provider(rewritten_text, summary_drafts=(GOOD,)):
    """The summary harness's fake provider, with one rewrite of exp0_b0 and
    a post that asks for REST APIs."""
    from app.services.tailoring import _JDAnalysisWire

    p = _pipeline_provider([SummaryDraft(summary=s) for s in summary_drafts])
    fake = p.complete_structured.side_effect
    original = JAVA["experience"][0]["bullets"][0]

    async def with_rewrite(system, user, schema, **kw):
        if schema is _JDAnalysisWire:
            return _jd(["Backend Engineer"], ["Java", "Kafka", "REST APIs"])
        if schema is MappingPlan:
            return MappingPlan(mapping_plan=[BulletMapping(
                original_bullet_id="exp0_b0", original_text=original, transformation="REFRAME",
                target_jd_keywords_to_inject=[], preserved_metrics=["400"],
                strategic_instruction="reword",
            )], plausible_skills_to_add=[])
        if schema is WriterOutput:
            return WriterOutput(rewritten_bullets=[
                RewrittenBullet(bullet_id="exp0_b0", rewritten_text=rewritten_text),
            ], updated_skills=[])
        return await fake(system, user, schema, **kw)

    p.complete_structured.side_effect = with_rewrite
    return p


@pytest.mark.asyncio
async def test_a_rewrite_that_drops_a_job_term_starts_switched_off():
    # "REST APIs" is only in this point; the rewrite says "service layer".
    # The fact-lock catches a term dropped word for word; lowers_score
    # catches what it can't see. Either way the review starts it unticked.
    result = await run_tailoring_pipeline(
        JAVA, KAFKA_POST, 50,
        _rewrite_provider("Built the service layer for the inventory system used by 400 stores."), _db(),
    )
    flagged = {r["bullet_id"] for r in result.reverted_bullets}
    assert "exp0_b0" in flagged or result.bullet_rationale["exp0_b0"].get("lowers_score") is True


@pytest.mark.asyncio
async def test_a_rewrite_that_keeps_its_job_terms_is_not_marked():
    result = await run_tailoring_pipeline(
        JAVA, KAFKA_POST, 50,
        _rewrite_provider("Built REST APIs for an inventory system serving 400 stores."), _db(),
    )
    assert result.bullet_rationale["exp0_b0"]["lowers_score"] is False


@pytest.mark.asyncio
async def test_a_summary_that_drops_a_job_term_the_current_one_names_starts_off():
    own = {**JAVA, "summary": "Java engineer who designs REST APIs and Kafka pipelines.",
           "experience": [{**JAVA["experience"][0], "bullets": [
               "Cut the nightly stock sync from 3 hours to 40 minutes."]}, JAVA["experience"][1]]}
    no_rest = GOOD.replace("Built REST APIs used by 400 stores and cut", "Cut")
    p = _pipeline_provider([SummaryDraft(summary=no_rest)])
    from app.services.tailoring import _JDAnalysisWire
    fake = p.complete_structured.side_effect

    async def post_with_rest(system, user, schema, **kw):
        if schema is _JDAnalysisWire:
            return _jd(["Backend Engineer"], ["Java", "Kafka", "REST APIs"])
        return await fake(system, user, schema, **kw)

    p.complete_structured.side_effect = post_with_rest
    result = await run_tailoring_pipeline(own, KAFKA_POST, 50, p, _db())
    flag = next(r for r in result.reverted_bullets if r["bullet_id"] == "summary")
    assert any("REST APIs" in reason for reason in flag["reasons"])


def test_a_headline_that_drops_a_side_term_only_it_named_lowers_the_score():
    jd = JDAnalysis(**_parse(["Kafka"], titles=["Java Engineer"]))
    content = {"headline": "Java Developer | Kafka", "experience": [{"title": "Developer", "bullets": ["Wrote code."]}]}
    worse = AtsFix(id="headline:job-title", type="headline", gap="job title", importance="high",
                   grounded=True, text="Java Developer", default_accept=True)
    # A better title can outweigh the term it drops: that one may start on.
    better = worse.model_copy(update={"text": "Java Engineer"})
    assert fix_lowers_score(content, jd, {}, worse)
    assert not fix_lowers_score(content, jd, {}, better)


def test_unchanged_review_of_the_runs_parse_is_exactly_the_before_score():
    """Nothing kept, nothing added: the review's number is the run's before."""
    jd = JDAnalysis(**_parse(["Python", "Kubernetes", "Terraform"]))
    original = {"experience": [{"title": "E", "bullets": ["Ran Python services on Kubernetes"]}]}
    before = {"terraform": "partial"}
    expected = score_content(original, jd, before).exact
    assert review_score(original, jd, before, {"terraform": "matched"}, {}, [], []) == round(expected, 1)
