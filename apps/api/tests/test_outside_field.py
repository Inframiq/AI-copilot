"""A job outside the person's field (JD match under 30%): the two smaller
runs, what each costs and gives back, and that neither puts anything on the
résumé by itself."""
import asyncio
import uuid
from datetime import timedelta
from unittest.mock import patch

import pytest

from app.core import credits
from app.db.models import TailoringSession, utcnow
from app.routers import ai as ai_router
from app.services import outside_field
from app.services.ats import AtsFix, fix_deltas
from app.services.outside_field import NewPoint, NewPointsOutput, run_outside_field
from app.services.tailor_runs import RUN_ACTIONS
from app.services.tailoring import GapFillerOutput, JDAnalysis
from tests.test_analyze_and_tailor_once import _sessions, job  # noqa: F401 (job is a fixture)
from tests.test_repeated_requests_at_once import USER, Session, _client, _credits, auth  # noqa: F401

BASICS = credits.CREDIT_COSTS["tailor_basics"]
NEW_POINTS = credits.CREDIT_COSTS["tailor_new_points"]
RESUME = {
    "headline": "Marketing Coordinator", "summary": "Runs campaigns.", "skills": ["Excel"],
    "experience": [{"title": "Marketing Coordinator", "company": "Brightline", "bullets": ["Ran email campaigns for new products"]}],
    "education": [],
}
JD = JDAnalysis(
    exact_technical_tools=["SQL", "Tableau"], methodologies_and_frameworks=[], domain_expertise_themes=[],
    seniority_indicators=[], ats_filter_phrases=[], core_responsibilities=["build dashboards for finance"],
    target_job_titles=["Data Analyst"],
)
MISSING = {"sql": "missing", "tableau": "missing", "build dashboards for finance": "missing"}


class Provider:
    """Answers each call by the shape it asks for."""

    def __init__(self, points=(), headline="Data Analyst | Excel", fail=()):
        self.points, self.headline, self.fail, self.calls = points, headline, fail, []

    async def complete_structured(self, system, user, model, **kw):
        self.calls.append(kw["call_name"])
        if kw["call_name"] in self.fail:
            raise RuntimeError("model down")
        if model is NewPointsOutput:
            return NewPointsOutput(points=[NewPoint(gap=g, section=s, text=t) for g, s, t in self.points])
        if model is GapFillerOutput:
            return GapFillerOutput(headline=self.headline)
        return model()


async def run(provider, new_points=True):
    return await run_outside_field(
        RESUME, "Data Analyst", provider, new_points=new_points,
        cached_jd_analysis=JD, cached_semantic_verdicts=MISSING,
    )


SQL_POINT = ("SQL", "project", "Queried sample sales tables with SQL to list late orders for a class project")


async def test_skills_and_headline_only_leaves_the_resume_alone():
    provider = Provider()
    out = await run(provider, new_points=False)
    assert provider.calls == ["agent_gap_filler"]
    assert out.tailored_content == RESUME
    assert {f.type for f in out.ats_fixes} == {"skill", "headline"}
    assert not any(f.default_accept for f in out.ats_fixes)  # every one waits for a yes
    assert out.ats_score == out.ats_score_before < 30


async def test_new_points_start_off_and_have_no_place():
    out = await run(Provider([SQL_POINT]))
    [point] = [f for f in out.ats_fixes if f.type == "bullet"]
    assert (point.gap, point.section, point.experience_index, point.default_accept) == ("SQL", "project", None, False)
    assert out.tailored_content == RESUME


async def test_points_that_assume_a_figure_or_repeat_are_dropped():
    out = await run(Provider([
        SQL_POINT,
        ("sql", "project", "Wrote other SQL queries against a practice database for a course"),  # the same gap
        ("Tableau", "nowhere", "Built Tableau charts for 40 sales managers in a class project"),  # an assumed figure
        ("build dashboards for finance", "nowhere", "Ran email campaigns for new products"),  # already on the résumé
    ]))
    assert [f.gap for f in out.ats_fixes if f.type == "bullet"] == ["SQL"]


async def test_never_more_than_six_points():
    words = ["cedar", "maple", "birch", "aspen", "willow", "hazel", "rowan", "alder"]
    out = await run(Provider([(w, "nowhere", f"Sorted {w} {w}wood {w}leaf {w}seed samples") for w in words]))
    points = [f for f in out.ats_fixes if f.type == "bullet"]
    assert len(points) == outside_field.MAX_POINTS == 6
    assert {f.section for f in points} == {"experience"}  # an unknown section falls back


@pytest.mark.parametrize("provider", [
    Provider([SQL_POINT], fail=("new_points",)), Provider([]), Provider([SQL_POINT], fail=("agent_gap_filler",)),
])
async def test_a_run_with_nothing_to_show_fails_rather_than_charge(provider):
    with pytest.raises((RuntimeError, ValueError)):
        await run(provider)


def test_a_point_placed_in_a_list_section_can_be_taken_back_out():
    fix = AtsFix(id="bullet:sql", type="bullet", gap="SQL", importance="high", grounded=False, text=SQL_POINT[2])
    on = {**RESUME, "volunteer": [fix.text]}
    assert fix_deltas(on, JD, MISSING, [fix], [fix])["bullet:sql"] > 0


@pytest.mark.parametrize("mode,cost", [("basics", BASICS), ("new_points", NEW_POINTS)])
async def test_each_run_costs_its_own_price_and_is_reused_free(Session, job, mode, cost):  # noqa: F811
    async def ready(*a, **kw):
        return await run(Provider([SQL_POINT]), kw["new_points"])

    press = {**job, "mode": mode}
    with patch.object(ai_router, "run_outside_field", ready):
        async with _client() as c:
            sid = (await c.post("/ai/tailor", headers=auth(), json=press)).json()["session_id"]
            seen = (await c.get(f"/ai/sessions/{sid}", headers=auth())).json()
            again = (await c.post("/ai/tailor", headers=auth(), json=press)).json()
            opened = (await c.post("/ai/tailor", headers=auth(), json={**job, "start": False})).json()
    assert (seen["status"], seen["mode"]) == ("completed", mode)
    assert again == {"session_id": sid, "status": "completed", "reused": True}
    assert opened["session_id"] == sid  # a refresh finds it whatever kind it is
    assert await _credits(Session) == 50 - cost


async def test_each_kind_of_run_is_its_own(Session, job):  # noqa: F811
    """Skills only, then new points: the second is made, not the first again."""
    async def ready(*a, **kw):
        return await run(Provider([SQL_POINT]), kw["new_points"])

    with patch.object(ai_router, "run_outside_field", ready):
        async with _client() as c:
            for mode in ("basics", "new_points"):
                assert (await c.post("/ai/tailor", headers=auth(), json={**job, "mode": mode})).status_code == 202
    assert [s.mode for s in await _sessions(Session)] == ["basics", "new_points"]
    assert await _credits(Session) == 50 - BASICS - NEW_POINTS


@pytest.mark.parametrize("mode", ["basics", "new_points"])
async def test_a_failed_run_gives_back_what_it_cost(Session, job, mode):  # noqa: F811
    async def down(*a, **kw):
        raise RuntimeError("down")

    async with Session() as s:  # room under the allotment for too large a refund to show
        await credits.spend_credits(s, USER, "tailor")
        await s.commit()
    with patch.object(ai_router, "run_outside_field", down):
        async with _client() as c:
            await c.post("/ai/tailor", headers=auth(), json={**job, "mode": mode})
    assert [s.status for s in await _sessions(Session)] == ["failed"]
    assert await _credits(Session) == 40


async def test_lost_runs_give_back_what_each_cost(Session, job):  # noqa: F811
    async with Session() as s:
        await credits.spend_credits(s, USER, "tailor")
        for mode in ("basics", "new_points"):
            s.add(TailoringSession(
                id=uuid.uuid4(), user_id=USER, resume_id=uuid.UUID(job["resume_id"]), jd_id=uuid.UUID(job["jd_id"]),
                humanize_level=50, status="pending", mode=mode, created_at=utcnow() - timedelta(minutes=10),
            ))
            await credits.spend_credits(s, USER, RUN_ACTIONS[mode])
        await s.commit()
    async with _client() as c:
        await asyncio.gather(*(c.get("/jd", headers=auth()) for _ in range(3)))
    assert await _credits(Session) == 40
