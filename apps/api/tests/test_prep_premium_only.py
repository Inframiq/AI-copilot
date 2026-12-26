"""Interview prep is Premium's alone (the user, 2026-12-26): the server
refuses every way in, charges nothing, and keeps the sets already made.
On a real Postgres."""
import uuid
from datetime import timedelta
from unittest.mock import patch

import pytest
from sqlalchemy import select, update

from app.core import credits
from app.db.models import PrepQuestion, Subscription, utcnow
from app.main import app
from app.services import prep_questions
from app.services.prep_access import PREMIUM_ONLY, require_prep
from tests.test_admin_routes_guarded import _calls, _flatten
from tests.test_prep_questions_once import _followup
from tests.test_repeated_requests_at_once import (  # noqa: F401 (Session is a fixture)
    USER, Session, _client, _credits, _saved_jd, auth, question_model,
)

pytestmark = pytest.mark.real_prep_access


async def _plan(Session, **values):
    async with Session() as s:
        await s.execute(update(Subscription).where(Subscription.user_id == USER).values(**values))
        await s.commit()


PREMIUM = {"plan": "premium", "status": "active", "provider": "razorpay"}


async def _every_way_in(c, jd_id, run_id, qid, fid):
    return [
        await c.post(f"/jd/{jd_id}/prep-questions", headers=auth(), json={"regenerate": True}),
        await c.get(f"/ai/sessions/{run_id}/questions", headers=auth()),
        await c.patch(f"/ai/questions/{qid}/practice", headers=auth()),
        await c.post(f"/ai/followups/{fid}/answer", headers=auth()),
    ]


@pytest.mark.parametrize("state", ["free", "ended", "paused"])
async def test_without_running_premium_nothing_opens_runs_or_is_charged(Session, state):
    jd_id, run_id, qid, fid = await _followup(Session, claimed_minutes_ago=None)
    if state == "ended":
        await _plan(Session, **PREMIUM, free_credits=50, current_period_end=utcnow() - timedelta(minutes=1))
    if state == "paused":
        await _plan(Session, **{**PREMIUM, "status": credits.PAUSED}, current_period_end=utcnow() + timedelta(days=9))
    before = await _credits(Session)

    async def never(*a, **k):
        raise AssertionError("a model ran")

    with question_model(1), patch.object(prep_questions, "get_or_generate_prep_questions", never), \
         patch.object(prep_questions, "answer_followup", never):
        async with _client() as c:
            replies = await _every_way_in(c, jd_id, run_id, qid, fid)
            mine = await c.get("/ai/questions/mine", headers=auth())
    why = credits.PAUSED_DETAIL if state == "paused" else PREMIUM_ONLY
    assert [(r.status_code, r.json()["detail"]) for r in replies] == [(403, why)] * 4
    # Asked for by the Dashboard and search too: empty, not an error.
    assert (mine.status_code, mine.json()) == (200, [])
    assert await _credits(Session) == before
    async with Session() as s:
        assert (await s.execute(select(PrepQuestion.practiced_at).where(PrepQuestion.id == qid))).all() == [(None,)]


async def test_a_set_made_before_opens_again_with_premium(Session):
    _, run_id, qid, _ = await _followup(Session, claimed_minutes_ago=None)
    await _plan(Session, **PREMIUM, current_period_end=utcnow() + timedelta(days=9))
    async with _client() as c:
        assert [q["id"] for q in (await c.get("/ai/questions/mine", headers=auth())).json()] == [str(qid)]
        assert (await c.get(f"/ai/sessions/{run_id}/questions", headers=auth())).status_code == 200
        assert (await c.patch(f"/ai/questions/{qid}/practice", headers=auth())).status_code == 200


def test_every_route_for_questions_and_follow_ups_is_behind_the_gate():
    """A new one can't be added without it."""
    routes = [
        (path, _calls(route.dependant)) for path, route, _ in _flatten(app.routes) if "questions" in path or "followups" in path
    ]
    assert len(routes) >= 5
    assert [path for path, deps in routes if require_prep not in deps] == ["/ai/questions/mine"]
