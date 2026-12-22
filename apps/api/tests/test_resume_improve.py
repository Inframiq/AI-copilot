"""Improve Resume (the user, 2026-12-22): a résumé reworded with no job. What
a run costs and gives back, that it is never paid for twice, that nothing
unchecked is switched on, and that the résumé it read is left alone."""
import asyncio
import uuid
from copy import deepcopy
from datetime import timedelta
from unittest.mock import patch

import pytest
from sqlalchemy import func, select, text, update

from app.core import credits
from app.db.models import Resume, ResumeImprovement, utcnow
from app.routers import improve as improve_router
from app.services import resume_improve
from app.services.ats_check import point_weaknesses
from app.services.resume_improve import ImprovedPoint, ImprovedPoints, apply_choices, check_rewrite, improve_resume
from app.services.summary_writer import SummaryDraft
from app.services.tailoring import _QuantifyOutput, _QuantifyQuestion
from tests.test_repeated_requests_at_once import USER, Session, _client, _credits, auth  # noqa: F401 (Session is a fixture)

COST = credits.CREDIT_COSTS["improve_resume"]
WEAK = "Responsible for the monthly sales reports in Excel"
STRONG = "Cut the delay report from 6 hours to 40 minutes in Python"
HELPED = "Helped the team in migration to PostgreSQL"
RESUME = {
    "contact": {"name": "A B", "email": "a@example.com", "phone": "+91 98765 43210"},
    "summary": "Data analyst with five years of weekly reporting for retail and logistics operations teams.",
    "skills": ["SQL", "Excel", "Python", "Tableau", "PostgreSQL"],
    "experience": [{"title": "Data Analyst", "company": "Example Retail", "start": "Jan 2021", "end": "Present",
                    "bullets": [WEAK, STRONG],
                    "projects": [{"name": "Move", "bullets": [HELPED]}]}],
    "education": [{"degree": "Bachelor of Commerce", "institution": "Example University", "year": "2019"}],
}
GOOD = "Prepared the monthly sales reports in Excel"


class Provider:
    def __init__(self, points=None, fail=False, questions=None):
        self.points = {"exp0_b0": GOOD} if points is None else points
        self.fail, self.questions, self.calls = fail, questions or {}, []

    async def complete_structured(self, system, user, model, **kw):
        self.calls.append((kw["call_name"], user))
        if model is ImprovedPoints:
            if self.fail:
                raise RuntimeError("model down")
            return ImprovedPoints(points=[ImprovedPoint(id=k, text=v) for k, v in self.points.items() if f'"{k}"' in user])
        if model is _QuantifyOutput:
            return _QuantifyOutput(questions=[_QuantifyQuestion(bullet_id=k, question=q) for k, q in self.questions.items()])
        if model is SummaryDraft:
            return SummaryDraft()
        raise AssertionError(model)


def by_id(out):
    return {p["id"]: p for p in out["points"]}


async def test_weak_points_are_reworded_and_the_rest_left_alone():
    out = by_id(await improve_resume(RESUME, Provider(questions={"exp0_b0": "How many reports?"})))
    assert out["exp0_b0"]["after"] == GOOD and out["exp0_b0"]["reasons"] == []
    assert out["exp0_b0"]["question"] == "How many reports?"
    assert out["exp0_b1"]["after"] is None and out["exp0_b1"]["notes"] == []
    assert out["exp0_p0_b0"]["place"] == "Data Analyst, Example Retail: Move"


async def test_a_rewrite_that_changes_a_fact_comes_with_the_reason():
    out = by_id(await improve_resume(RESUME, Provider({
        "exp0_b0": "Prepared 40 monthly sales reports in Excel",
        "exp0_p0_b0": "Led the migration to PostgreSQL",
        "exp9_b9": "Not a point of theirs",
    })))
    assert "40" in out["exp0_b0"]["reasons"][0]
    assert any("helped" in r for r in out["exp0_p0_b0"]["reasons"])
    assert "exp9_b9" not in out


@pytest.mark.parametrize("original, text, said", [
    (STRONG, "Automated the delay report in Python", "drops a number"),
    (WEAK, "Prepared the monthly sales reports", "leaves out Excel"),
    (WEAK, "Prepared the monthly sales reports in Excel and Tableau", "adds Tableau"),
    (HELPED, "Built the migration to PostgreSQL", "helped"),
    ("Tested what I shipped in Go", "Tested releases in Go", None),
])
def test_what_is_checked(original, text, said):
    reasons = check_rewrite(original, text)
    assert (any(said in r for r in reasons) if said else reasons == []), reasons


def test_what_reads_weakly():
    assert point_weaknesses(STRONG) == []
    assert point_weaknesses(WEAK) and point_weaknesses(HELPED)
    assert point_weaknesses("Working on bug fixing for the web app")
    # No number is the person's to supply, not a wording fault.
    assert point_weaknesses("Designed the login page for the web app") == []


async def test_long_resumes_are_read_in_parts():
    long = deepcopy(RESUME)
    long["experience"][0]["bullets"] = [WEAK] * 25
    provider = Provider({f"exp0_b{i}": f"{GOOD} {chr(97 + i)}" for i in range(25)})
    out = by_id(await improve_resume(long, provider))
    assert [n for n, _ in provider.calls].count("improve_points") == 3
    assert all(out[f"exp0_b{i}"]["after"] for i in range(25))


async def test_nothing_to_change_is_nothing():
    assert await improve_resume(RESUME, Provider({})) is None


def test_the_choices_go_in_and_the_original_stays():
    before = deepcopy(RESUME)
    out = apply_choices(RESUME, {"exp0_b0": GOOD, "exp0_p0_b0": "X"}, "New summary")
    assert RESUME == before
    assert out["experience"][0]["bullets"] == [GOOD, STRONG]
    assert out["experience"][0]["projects"][0]["bullets"] == ["X"] and out["summary"] == "New summary"


# ── The routes, on a real Postgres ──────────────────────────────────────────

@pytest.fixture
async def resume(Session, monkeypatch):  # noqa: F811
    monkeypatch.setattr(improve_router, "spend_credits", credits.spend_credits)
    monkeypatch.setattr(improve_router, "refund_credits", credits.refund_credits)
    monkeypatch.setattr(improve_router, "AsyncSessionLocal", Session)

    async def score(db, user, content, look):
        await asyncio.sleep(0.05)
        return 80 if GOOD in content["experience"][0]["bullets"] else 60

    monkeypatch.setattr(improve_router, "_export_score", score)
    rid = uuid.uuid4()
    async with Session() as s:
        await s.execute(text("TRUNCATE resume_improvements"))
        s.add(Resume(id=rid, user_id=USER, title="Mine", content=RESUME, template_id="ats_modern", accent_color="#112233"))
        await s.commit()
    return str(rid)


def using(provider):
    return patch.object(improve_router, "get_ai_provider", lambda: provider)


async def _start(c, resume, **x):
    return await c.post("/improve", headers=auth(), json={"resume_id": resume, **x})


async def test_a_run_is_charged_once_and_scored_with_the_choices(Session, resume):  # noqa: F811
    with using(Provider()):
        async with _client() as c:
            run = (await _start(c, resume)).json()["id"]
            again = await _start(c, resume)
            out = (await c.get(f"/improve/{run}", headers=auth())).json()
            new = await c.post(f"/improve/{run}/score", headers=auth(), json={"points": {"exp0_b0": GOOD}})
    assert (again.status_code, again.json()) == (200, {"id": run, "status": "completed"})
    assert (out["status"], out["score_before"], out["scored_file"]) == ("completed", 60, False)
    assert new.json() == {"score": 80, "numbers_needed": 1}
    assert await _credits(Session) == 50 - COST


async def test_started_twice_at_once_is_one_run(Session, resume):  # noqa: F811
    with using(Provider()):
        async with _client() as c:
            replies = await asyncio.gather(*(_start(c, resume) for _ in range(4)))
    assert len({r.json()["id"] for r in replies}) == 1, [r.text for r in replies]
    assert await _credits(Session) == 50 - COST


@pytest.mark.parametrize("provider, status", [(Provider(fail=True), "failed"), (Provider({}), "nothing")])
async def test_nothing_delivered_is_refunded(Session, resume, provider, status):  # noqa: F811
    with using(provider):
        async with _client() as c:
            run = (await _start(c, resume)).json()["id"]
            assert (await c.get(f"/improve/{run}", headers=auth())).json()["status"] == status
    assert await _credits(Session) == 50


async def test_a_run_the_server_lost_is_refunded_once(Session, resume):  # noqa: F811
    async def lost(*a):
        pass
    with patch.object(improve_router, "_run", lost):
        async with _client() as c:
            run = (await _start(c, resume)).json()["id"]
            assert await _credits(Session) == 50 - COST
            async with Session() as s:
                await s.execute(update(ResumeImprovement).values(created_at=utcnow() - timedelta(minutes=10)))
                await s.commit()
            replies = await asyncio.gather(*(c.get(f"/improve/{run}", headers=auth()) for _ in range(4)))
    assert {r.json()["status"] for r in replies} == {"failed"}
    assert await _credits(Session) == 50


async def test_saving_makes_one_new_resume_and_leaves_the_original(Session, resume):  # noqa: F811
    choices = {"points": {"exp0_b0": GOOD, "exp7_b7": "Not a point"}}
    with using(Provider()):
        async with _client() as c:
            run = (await _start(c, resume)).json()["id"]
            saves = await asyncio.gather(*(c.post(f"/improve/{run}/save", headers=auth(), json=choices) for _ in range(3)))
    assert len({r.json()["id"] for r in saves}) == 1, [r.text for r in saves]
    async with Session() as s:
        assert (await s.execute(select(func.count()).select_from(Resume))).scalar() == 2
        old = await s.get(Resume, uuid.UUID(resume))
        new = await s.get(Resume, uuid.UUID(saves[0].json()["id"]))
    assert old.content == RESUME
    assert (new.title, new.template_id, new.accent_color, new.origin) == ("Mine - Improved", "ats_modern", "#112233", "built")
    assert new.content["experience"][0]["bullets"] == [GOOD, STRONG]


async def test_someone_elses_run_and_resume_are_not_found(Session, resume):  # noqa: F811
    with using(Provider()):
        async with _client() as c:
            run = (await _start(c, resume)).json()["id"]
            async with Session() as s:
                await s.execute(update(ResumeImprovement).values(user_id=uuid.uuid4()))
                await s.execute(update(Resume).values(user_id=uuid.uuid4()))
                await s.commit()
            assert (await _start(c, resume)).status_code == 404
            assert (await c.get(f"/improve/{run}", headers=auth())).status_code == 404
            for action in ("score", "save"):
                assert (await c.post(f"/improve/{run}/{action}", headers=auth(), json={})).status_code == 404


async def test_a_resume_without_points_is_refused_free(Session, resume):  # noqa: F811
    async with Session() as s:
        await s.execute(update(Resume).values(content={**RESUME, "experience": []}))
        await s.commit()
    async with _client() as c:
        assert (await _start(c, resume)).status_code == 422
    assert await _credits(Session) == 50


async def test_an_upload_is_scored_as_the_file_it_was(Session, resume, monkeypatch):  # noqa: F811
    async def file_score(_):
        return 41
    monkeypatch.setattr(improve_router, "_file_score", file_score)
    with using(Provider()):
        async with _client() as c:
            run = (await _start(c, resume, from_upload=True)).json()["id"]
            out = (await c.get(f"/improve/{run}", headers=auth())).json()
    assert (out["score_before"], out["scored_file"]) == (41, True)


# ── The score never goes down (the user, 2026-12-22) ────────────────────────

LOOK = {"template_id": "ats_standard", "line_spacing": 1.15, "paragraph_spacing": 12, "font_choice": "sans",
        "page_size": "A4", "heading_size_delta": 0, "body_size_delta": 0, "accent_color": None}


@pytest.fixture
def real_score(monkeypatch):
    """The ATS Checker's own score of the PDF, no database."""
    from app.routers import resumes

    async def load(db, user):
        return None
    monkeypatch.setattr(resumes.account_contact, "load", load)
    monkeypatch.setattr(resumes.account_contact, "onto", lambda c, a: c)
    return lambda c: improve_router._export_score(None, {"sub": str(USER)}, c, LOOK)


# Each worse than the point it replaces, and none caught by the fact checks.
WORSE = {
    "exp0_b0": "Responsible for monthly sales reports in Excel, a passionate team player",
    "exp0_b1": "Worked on the delay report from 6 hours to 40 minutes in Python",
    "exp0_p0_b0": "Migration to PostgreSQL was completed by the team",
}


async def test_wording_that_scores_lower_is_never_offered_as_ready(real_score):
    floor = await real_score(RESUME)
    out = await improve_resume(RESUME, Provider(WORSE, questions={"exp0_b0": "How many?"}), real_score, floor)
    chosen, summary = resume_improve.default_choices(out)
    assert "exp0_b1" not in chosen
    assert await real_score(apply_choices(RESUME, chosen, summary)) >= floor


async def test_a_good_run_raises_the_real_score(real_score):
    floor = await real_score(RESUME)
    out = await improve_resume(RESUME, Provider({
        "exp0_b0": GOOD, "exp0_p0_b0": "Collaborated with the team on migrating to PostgreSQL"}), real_score, floor)
    assert await real_score(apply_choices(RESUME, *resume_improve.default_choices(out))) > floor


async def test_a_change_the_pdf_scores_lower_is_dropped():
    longer = f"{GOOD} for managers"

    async def score(c):
        return 50 if longer in c["experience"][0]["bullets"] else 60
    out = by_id(await improve_resume(
        RESUME, Provider({"exp0_b0": longer, "exp0_p0_b0": "Migrated to PostgreSQL"}), score, 60))
    assert out["exp0_b0"]["after"] is None


async def test_no_way_to_match_the_score_is_nothing():
    async def score(_):
        return 59
    assert await improve_resume(RESUME, Provider(), score, 60) is None


async def test_an_upload_must_match_its_file_and_its_saved_copy(Session, resume, monkeypatch):  # noqa: F811
    for file, status, floor in ((41, "completed", 60), (95, "nothing", 95)):
        async def file_score(_, file=file):
            return file
        monkeypatch.setattr(improve_router, "_file_score", file_score)
        async with Session() as s:
            await s.execute(text("TRUNCATE resume_improvements"))
            await s.commit()
        with using(Provider()):
            async with _client() as c:
                run = (await _start(c, resume, from_upload=True)).json()["id"]
                out = (await c.get(f"/improve/{run}", headers=auth())).json()
        assert (out["status"], out["score_floor"]) == (status, floor)
    assert await _credits(Session) == 50 - COST  # the second gave its credits back


async def test_choices_that_score_lower_are_not_saved(Session, resume, monkeypatch):  # noqa: F811
    async def score(db, user, content, look):
        first = content["experience"][0]["bullets"][0]
        return {GOOD: 80, WEAK: 60}.get(first, 40)
    monkeypatch.setattr(improve_router, "_export_score", score)
    with using(Provider()):
        async with _client() as c:
            run = (await _start(c, resume)).json()["id"]
            low = await c.post(f"/improve/{run}/save", headers=auth(), json={"points": {"exp0_b0": "Did things"}})
            own = await c.post(f"/improve/{run}/save", headers=auth(), json={"points": {}})
    assert (low.status_code, own.status_code) == (409, 200), low.text


# ── Numbers are asked for where the score needs them ────────────────────────

async def test_enough_points_are_asked_about_to_meet_the_score():
    long = deepcopy(RESUME)
    long["experience"][0]["bullets"] = [f"Prepared the {w} reports in Excel" for w in (
        "sales", "stock", "returns", "delay", "vendor", "store", "price", "audit", "tax", "cost")]
    asked = {f"exp0_b{i}": "How many reports?" for i in range(3)}
    points = (await improve_resume(long, Provider({"exp0_p0_b0": "Migrated to PostgreSQL"}, questions=asked)))["points"]
    questions = [p["question"] for p in points if p["question"]]
    assert len(questions) == resume_improve.numbers_needed(long) == 7
    assert questions.count("How many reports?") == 3 and questions.count(resume_improve.ANY_FIGURE) == 4


async def test_points_past_the_twentieth_are_asked_about_too():
    long = deepcopy(RESUME)
    long["experience"][0]["bullets"] = [WEAK] * 45
    provider = Provider({}, questions={"exp0_b44": "How many reports?"})
    assert by_id(await improve_resume(long, provider))["exp0_b44"]["question"] == "How many reports?"
    assert [n for n, _ in provider.calls].count("quantify_questions") == 3


async def test_a_point_that_measures_something_is_not_asked_about():
    out = by_id(await improve_resume(RESUME, Provider()))
    assert out["exp0_b1"]["question"] is None and out["exp0_b0"]["question"]


def test_the_prompt_asks_for_no_invention():
    assert "never add a number" in resume_improve.IMPROVE_SYSTEM and "—" not in resume_improve.IMPROVE_SYSTEM
