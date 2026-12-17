"""A set of interview questions, or a follow-up's answer, asked for again
while it is being written is one piece of work and one charge; one the server
lost mid-write gives its credits back, once. On a real Postgres: mocks can't
show two requests at the same moment."""
import asyncio
import uuid
from datetime import timedelta
from unittest.mock import patch

from sqlalchemy import select, update

from app.core import credits
from app.core.usage import record_call
from app.db.models import JobDescription, PrepFollowup, PrepQuestion, utcnow
from app.services import prep_questions
from app.services.tailoring import FollowupAnswerData
from tests.test_repeated_requests_at_once import (  # noqa: F401 (Session is a fixture)
    USER, Session, _client, _credits, _jd_questions, _questions, _saved_jd, _ten_questions, auth, question_model,
)

SET = credits.CREDIT_COSTS["prep_questions"]
ANSWER = credits.CREDIT_COSTS["followup_answer"]


async def _made(Session, jd_id):
    with question_model(1):
        async with _client() as c:
            r = await c.post(f"/jd/{jd_id}/prep-questions", headers=auth(), json={})
    assert r.status_code == 200, r.text


async def _ids(Session, run_id):
    async with Session() as s:
        return set((await s.execute(select(PrepQuestion.id).where(PrepQuestion.session_id == run_id))).scalars())


async def _claim(Session, jd_id, minutes_ago):
    """A set being made, started this long ago by a request that isn't here."""
    async with Session() as s:
        at = None if minutes_ago is None else utcnow() - timedelta(minutes=minutes_ago)
        await s.execute(update(JobDescription).where(JobDescription.id == jd_id).values(prep_claimed_at=at))
        await s.commit()


async def test_regenerate_pressed_again_while_it_runs_is_one_new_set_and_one_charge(Session):
    """Refreshing the page, or a reply lost on the way, showed the old set
    with its button ready: pressing it again made and charged a second set."""
    jd_id, run_id = await _saved_jd(Session)
    await _made(Session, jd_id)
    old = await _ids(Session, run_id)
    started, finish = asyncio.Event(), asyncio.Event()

    async def slow(*a, **k):
        record_call(call_name="prep_questions_interview", model="m", model_tier="premium",
                    input_tokens=1, output_tokens=1, reasoning_tokens=0, total_tokens=2)
        started.set()
        await asyncio.wait_for(finish.wait(), timeout=5)
        return _ten_questions()

    with question_model(1), patch.object(prep_questions, "get_or_generate_prep_questions", slow):
        async with _client() as c:
            first = asyncio.create_task(
                c.post(f"/jd/{jd_id}/prep-questions", headers=auth(), json={"regenerate": True}))
            await asyncio.wait_for(started.wait(), timeout=5)
            seen = [j for j in (await c.get("/jd", headers=auth())).json() if j["id"] == str(jd_id)][0]
            details = (await c.get(f"/jd/{jd_id}/details", headers=auth())).json()
            again = asyncio.create_task(
                c.post(f"/jd/{jd_id}/prep-questions", headers=auth(), json={"regenerate": True}))
            await asyncio.sleep(0.4)
            finish.set()
            a, b = await first, await again
            after = (await c.get(f"/jd/{jd_id}/details", headers=auth())).json()
    assert await _credits(Session) == 50 - 2 * SET  # the first set and one new one
    assert (a.status_code, b.status_code) == (200, 202), (a.text, b.text)
    assert b.json()["pending"] is True
    # Every page can say it is being made, after a refresh too.
    assert seen["questions_pending"] is details["questions_pending"] is True
    assert after["questions_pending"] is False
    new = await _ids(Session, run_id)
    assert len(new) == 10 and not new & old


async def test_a_set_lost_mid_write_is_refunded_once(Session):
    jd_id, run_id = await _saved_jd(Session)
    await _claim(Session, jd_id, 6)
    async with Session() as s:
        await credits.spend_credits(s, USER, "prep_questions")
        await s.commit()
    async with _client() as c:
        replies = await asyncio.gather(*(
            c.get(path, headers=auth()) for path in ("/jd", f"/jd/{jd_id}/details") * 3
        ))
    assert {r.status_code for r in replies} == {200}
    assert await _credits(Session) == 50
    # And it can be made again, for its own price.
    await _made(Session, jd_id)
    assert await _credits(Session) == 50 - SET


async def test_a_lost_set_asked_for_again_is_refunded_then_charged(Session):
    jd_id, run_id = await _saved_jd(Session)
    async with Session() as s:
        await credits.spend_credits(s, USER, "prep_questions")
        await s.commit()
    await _claim(Session, jd_id, 6)
    await _made(Session, jd_id)
    assert await _credits(Session) == 50 - SET
    assert await _questions(Session, run_id) == 10


async def test_a_set_failing_after_it_was_given_up_on_is_not_refunded_twice(Session):
    jd_id, _ = await _saved_jd(Session)
    async with Session() as s:  # room under the allotment for a second refund to show
        await credits.spend_credits(s, USER, "tailor")
        await s.commit()

    async def late(*a, **k):
        await _claim(Session, jd_id, 6)
        async with _client() as other:
            await other.get("/jd", headers=auth())
        raise RuntimeError("late")

    with question_model(1), patch.object(prep_questions, "get_or_generate_prep_questions", late):
        async with _client() as c:
            try:
                await c.post(f"/jd/{jd_id}/prep-questions", headers=auth(), json={})
            except RuntimeError:
                pass
    assert await _credits(Session) == 50 - credits.CREDIT_COSTS["tailor"]


async def test_a_failed_or_refused_set_can_be_asked_for_again_at_once(Session):
    jd_id, _ = await _saved_jd(Session)

    async def fails(*a, **k):
        raise RuntimeError("down")

    with question_model(1), patch.object(prep_questions, "get_or_generate_prep_questions", fails):
        async with _client() as c:
            try:
                await c.post(f"/jd/{jd_id}/prep-questions", headers=auth(), json={})
            except RuntimeError:
                pass
    assert await _credits(Session) == 50
    with patch.dict(credits.CREDIT_COSTS, {"prep_questions": 51}):
        async with _client() as c:
            assert (await c.post(f"/jd/{jd_id}/prep-questions", headers=auth(), json={})).status_code == 402
    await _made(Session, jd_id)
    assert await _credits(Session) == 50 - SET


async def test_a_job_deleted_while_its_set_is_made_gets_the_credits_back(Session):
    jd_id, _ = await _saved_jd(Session)

    async def deleted_meanwhile(*a, **k):
        async with _client() as other:
            assert (await other.delete(f"/jd/{jd_id}", headers=auth())).status_code == 204
        return _ten_questions()

    with question_model(1), patch.object(prep_questions, "get_or_generate_prep_questions", deleted_meanwhile), \
         patch("app.routers.jd.remove_letter_files"):
        async with _client() as c:
            r = await c.post(f"/jd/{jd_id}/prep-questions", headers=auth(), json={})
    assert r.status_code == 404
    assert await _credits(Session) == 50


# ── Follow-up answers ───────────────────────────────────────────────────────

async def _followup(Session, *, claimed_minutes_ago=None):
    jd_id, run_id = await _saved_jd(Session)
    async with Session() as s:
        q = PrepQuestion(
            id=uuid.uuid4(), session_id=run_id, topic="Technical", question="Q?", answer_framework="",
            likely_answer="Context: x.", is_gap_based=False, source="requirement", basis="x", order_index=1,
        )
        s.add(q)
        await s.flush()
        f = PrepFollowup(id=uuid.uuid4(), question_id=q.id, position=1, question="Why?")
        if claimed_minutes_ago is not None:
            f.claimed_at = utcnow() - timedelta(minutes=claimed_minutes_ago)
            await credits.spend_credits(s, USER, "followup_answer")
        s.add(f)
        await s.commit()
        return jd_id, run_id, q.id, f.id


async def test_an_answer_being_written_says_so_wherever_its_question_is_read(Session):
    _, run_id, _, _ = await _followup(Session, claimed_minutes_ago=1)
    async with _client() as c:
        for path in ("/ai/questions/mine", f"/ai/sessions/{run_id}/questions"):
            (q,) = (await c.get(path, headers=auth())).json()
            assert q["followups"][0]["writing"] is True, path
    assert await _credits(Session) == 50 - ANSWER


async def test_an_answer_lost_mid_write_is_refunded_once(Session):
    _, run_id, _, _ = await _followup(Session, claimed_minutes_ago=4)
    async with _client() as c:
        replies = await asyncio.gather(*(
            c.get(p, headers=auth()) for p in ("/ai/questions/mine", f"/ai/sessions/{run_id}/questions") * 3
        ))
    assert {r.status_code for r in replies} == {200}
    assert not any(r.json()[0]["followups"][0]["writing"] for r in replies)
    assert await _credits(Session) == 50


async def test_a_lost_answer_asked_for_again_is_one_charge(Session):
    _, _, _, fid = await _followup(Session, claimed_minutes_ago=4)

    async def answer(**k):
        return FollowupAnswerData(likely_answer="Direct answer: yes.", next_follow_up="")

    with question_model(1), patch.object(prep_questions, "answer_followup", answer):
        async with _client() as c:
            r = await c.post(f"/ai/followups/{fid}/answer", headers=auth())
    assert r.status_code == 200 and r.json()[0]["answer"]
    assert await _credits(Session) == 50 - ANSWER


# ── Practice ────────────────────────────────────────────────────────────────

async def test_a_question_marked_by_mistake_can_be_unmarked(Session):
    _, _, qid, _ = await _followup(Session)
    async with _client() as c:
        on = await c.patch(f"/ai/questions/{qid}/practice", headers=auth())
        off = await c.patch(f"/ai/questions/{qid}/practice", headers=auth(), json={"practiced": False})
    assert on.json()["practiced_at"] and off.status_code == 200
    assert off.json()["practiced_at"] is None
