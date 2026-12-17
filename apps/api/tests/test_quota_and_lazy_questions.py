"""POST /ai/tailor credit gate (app.core.credits.spend_credits) and
interview prep questions (made by Save to JD, never by viewing)."""
import time
import uuid
import jwt as pyjwt
import pytest
from unittest.mock import AsyncMock, MagicMock, patch
from httpx import AsyncClient, ASGITransport

from app.core.credits import CREDIT_COSTS, PLAN_CREDITS
from app.main import app
from app.core.config import settings
from app.db.session import get_db
from app.db.models import Resume, JobDescription, TailoringSession, PrepQuestion, Subscription, utcnow
from tests.test_jd_and_tailor_endpoints import no_previous_run, usage_log_offline

TEST_USER_ID = "00000000-0000-0000-0000-000000000001"


def make_auth_header():
    payload = {"sub": TEST_USER_ID, "email": "t@t.com", "aud": "authenticated",
               "exp": int(time.time()) + 3600}
    return {"Authorization": f"Bearer {pyjwt.encode(payload, settings.supabase_jwt_secret, algorithm='HS256')}"}


def make_mock_db():
    s = MagicMock()
    s.execute = AsyncMock()
    s.commit = AsyncMock()
    s.rollback = AsyncMock()
    s.flush = AsyncMock()
    s.refresh = AsyncMock(side_effect=lambda o: setattr(o, "id", uuid.uuid4()))
    s.add = MagicMock()
    s.add_all = MagicMock()

    async def _override():
        yield s

    return _override, s


def make_resume():
    return Resume(id=uuid.uuid4(), user_id=uuid.UUID(TEST_USER_ID), title="R",
                  content={"experience": [], "skills": ["Python"]}, template_id="ats_clean")


def make_jd():
    return JobDescription(id=uuid.uuid4(), user_id=uuid.UUID(TEST_USER_ID),
                          title="Senior Engineer", raw_text="Need Python and AWS.")


class _BgCtx:
    """Stand-in for AsyncSessionLocal() used by _run_tailoring_background —
    its re-fetch of the session row returns None, so the background task
    exits cleanly right after the (mocked) pipeline call."""

    async def __aenter__(self):
        s = MagicMock()
        res = MagicMock()
        res.scalar_one_or_none.return_value = None
        s.execute = AsyncMock(return_value=res)
        s.commit = AsyncMock()
        s.add_all = MagicMock()
        return s

    async def __aexit__(self, *a):
        return False


# ── credit gate ──────────────────────────────────────────────────────────────


def _sub(credits, status="active", allotment=50):
    return Subscription(id=uuid.uuid4(), user_id=uuid.UUID(TEST_USER_ID), plan="free",
                        status=status, credits_remaining=credits, credits_allotment=allotment,
                        current_period_end=None)


@pytest.mark.asyncio
async def test_tailor_402_when_out_of_credits(ledger):
    ledger.set(TEST_USER_ID, 4)  # < 10
    override, db = make_mock_db()
    resume, jd = make_resume(), make_jd()
    rr = MagicMock(); rr.scalar_one_or_none.return_value = resume
    jr = MagicMock(); jr.scalar_one_or_none.return_value = jd
    db.execute = AsyncMock(side_effect=[rr, jr, no_previous_run(), no_previous_run()])

    app.dependency_overrides[get_db] = override
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
            r = await c.post("/ai/tailor",
                             json={"resume_id": str(resume.id), "jd_id": str(jd.id), "humanize_level": 50},
                             headers=make_auth_header())
        assert r.status_code == 402
        assert "out of credits" in r.json()["detail"].lower()
        db.add.assert_not_called()  # no tailoring session row created
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.mark.asyncio
async def test_tailor_deducts_credits_and_proceeds_when_balance_ok(ledger):
    override, db = make_mock_db()
    resume, jd = make_resume(), make_jd()
    rr = MagicMock(); rr.scalar_one_or_none.return_value = resume
    jr = MagicMock(); jr.scalar_one_or_none.return_value = jd
    db.execute = AsyncMock(side_effect=[rr, jr, no_previous_run(), no_previous_run()])
    db.add = MagicMock(side_effect=lambda o: setattr(o, "id", uuid.uuid4())
                       if isinstance(o, TailoringSession) and o.id is None else None)

    app.dependency_overrides[get_db] = override
    try:
        with patch("app.routers.ai.run_tailoring_pipeline", new=AsyncMock()), \
             patch("app.routers.ai.AsyncSessionLocal", new=lambda: _BgCtx()):
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
                r = await c.post("/ai/tailor",
                                 json={"resume_id": str(resume.id), "jd_id": str(jd.id), "humanize_level": 50},
                                 headers=make_auth_header())
        assert r.status_code == 202
        assert ledger.spent == ["tailor"]
        assert ledger.balance(TEST_USER_ID) == PLAN_CREDITS["free"] - CREDIT_COSTS["tailor"]
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.mark.asyncio
async def test_tailor_charges_a_new_user_from_the_free_grant(ledger):
    """A user with no subscription yet is charged from the free grant (the
    row itself is created atomically — see test_credits.py)."""
    override, db = make_mock_db()
    resume, jd = make_resume(), make_jd()
    rr = MagicMock(); rr.scalar_one_or_none.return_value = resume
    jr = MagicMock(); jr.scalar_one_or_none.return_value = jd
    db.execute = AsyncMock(side_effect=[rr, jr, no_previous_run(), no_previous_run()])
    db.add = MagicMock(side_effect=lambda o: setattr(o, "id", uuid.uuid4())
                       if isinstance(o, TailoringSession) and o.id is None else None)

    app.dependency_overrides[get_db] = override
    try:
        with patch("app.routers.ai.run_tailoring_pipeline", new=AsyncMock()),              patch("app.routers.ai.AsyncSessionLocal", new=lambda: _BgCtx()):
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
                r = await c.post("/ai/tailor",
                                 json={"resume_id": str(resume.id), "jd_id": str(jd.id), "humanize_level": 50},
                                 headers=make_auth_header())
        assert r.status_code == 202
        assert ledger.balance(TEST_USER_ID) == PLAN_CREDITS["free"] - CREDIT_COSTS["tailor"]  # the free grant
    finally:
        app.dependency_overrides.pop(get_db, None)


# ── prep questions: made by Save to JD, never by viewing ─────────────────────

_AGENT1 = {
    "exact_technical_tools": ["Python"], "methodologies_and_frameworks": [],
    "domain_expertise_themes": [], "seniority_indicators": [], "ats_filter_phrases": [],
    "core_responsibilities": ["Own the pipeline"], "target_job_titles": ["Engineer"],
    "nice_to_have_skills": [], "importance": {},
}


def _gen_out():
    from app.services.tailoring import PrepQuestionData
    return [PrepQuestionData(topic="Technical", question="Tell me about the pipeline.",
                             likely_answer="Context: the pipeline.", follow_up="How did you test it?",
                             is_gap_based=False, source="requirement",
                             basis="Own the pipeline", order_index=1)]


def _scalars(rows):
    r = MagicMock()
    r.scalars.return_value.all.return_value = rows
    return r


@pytest.mark.asyncio
async def test_viewing_a_sessions_questions_never_generates_any():
    """The Interview Center lists and never generates; this page used to be
    the only thing that generated, so new runs showed no questions anywhere."""
    override, db = make_mock_db()
    sess = TailoringSession(id=uuid.uuid4(), user_id=uuid.UUID(TEST_USER_ID), jd_id=uuid.uuid4(),
                            status="completed")
    sr = MagicMock(); sr.scalar_one_or_none.return_value = sess
    db.execute = AsyncMock(side_effect=[sr, _scalars([])])

    app.dependency_overrides[get_db] = override
    try:
        with patch("app.services.prep_questions.get_or_generate_prep_questions", new=AsyncMock()) as gen:
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
                r = await c.get(f"/ai/sessions/{sess.id}/questions", headers=make_auth_header())
        assert r.status_code == 200
        assert r.json() == []
        gen.assert_not_awaited()
        db.add_all.assert_not_called()
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.mark.asyncio
async def test_viewing_returns_the_existing_set():
    override, db = make_mock_db()
    sess = TailoringSession(id=uuid.uuid4(), user_id=uuid.UUID(TEST_USER_ID),
                            jd_id=uuid.uuid4(), status="completed")
    existing = [PrepQuestion(id=uuid.uuid4(), session_id=sess.id, topic="Technical", question="Q1",
                             answer_framework="STAR", is_gap_based=False, source="requirement",
                             basis="x", order_index=1)]
    sr = MagicMock(); sr.scalar_one_or_none.return_value = sess
    db.execute = AsyncMock(side_effect=[sr, _scalars(existing), _scalars([])])

    app.dependency_overrides[get_db] = override
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
            r = await c.get(f"/ai/sessions/{sess.id}/questions", headers=make_auth_header())
        assert r.status_code == 200
        assert [q["question"] for q in r.json()] == ["Q1"]
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.mark.asyncio
async def test_generation_ends_its_read_before_the_model_runs():
    """No connection held through the two model calls (app.db.session's pool
    is small, REQUIRED-FIXES A1): the set check's read is committed first."""
    from app.services import prep_questions

    order = []
    db = MagicMock()
    db.execute = AsyncMock(side_effect=[
        _scalars([]), _scalars([]), MagicMock(), _scalars([]), _scalars([]), MagicMock(),
    ])
    db.commit = AsyncMock(side_effect=lambda: order.append("commit"))
    db.refresh = AsyncMock(); db.flush = AsyncMock(); db.add_all = MagicMock()
    db.in_transaction = MagicMock(return_value=True)  # the set check's read
    jd = make_jd(); jd.parsed = {"agent1": _AGENT1}

    async def generate(*a, **k):
        order.append("model")
        return _gen_out()

    with patch.object(prep_questions, "get_or_generate_prep_questions", new=generate), \
         patch.object(prep_questions, "get_ai_provider", return_value=MagicMock()), \
         patch.object(prep_questions, "record_ai_usage"):
        await prep_questions.generate_for_session(db, _session(), jd, {"experience": ["x"]})

    assert order[:2] == ["commit", "model"]


def _session():
    return TailoringSession(id=uuid.uuid4(), user_id=uuid.UUID(TEST_USER_ID), jd_id=uuid.uuid4(),
                            status="completed", matched_skills=["Python"], missing_skills=["AWS"],
                            tailored_content={"experience": ["from the run"]})


@pytest.mark.asyncio
async def test_generation_writes_questions_from_the_saved_resume_and_cached_analysis():
    from app.services import prep_questions

    db = MagicMock()
    # The set check (the run's own, then the same résumé's on another run),
    # the JD's lock, the set check again under the lock, other runs' sets out.
    db.execute = AsyncMock(side_effect=[
        _scalars([]), _scalars([]), MagicMock(), _scalars([]), _scalars([]), MagicMock(),
    ])
    db.commit = AsyncMock(); db.refresh = AsyncMock(); db.flush = AsyncMock(); db.add_all = MagicMock()
    jd = make_jd(); jd.parsed = {"agent1": _AGENT1}; jd.company_name = "Acme"
    sess = _session()
    saved = {"experience": ["as saved"]}
    out = _gen_out()
    out[0].interviewer_intent = "Mid level: owning a pipeline end to end."

    with patch.object(prep_questions, "get_or_generate_prep_questions",
                      new=AsyncMock(return_value=out)) as gen, \
         patch.object(prep_questions, "_agent1_parse_jd", new=AsyncMock()) as parse, \
         patch.object(prep_questions, "get_ai_provider", return_value=MagicMock()), \
         patch.object(prep_questions, "record_ai_usage"):
        rows, made = await prep_questions.generate_for_session(db, sess, jd, saved)

    assert made is True
    assert [r.question for r in rows] == ["Tell me about the pipeline."]
    assert all(r.session_id == sess.id for r in rows)
    parse.assert_not_awaited()
    args, kwargs = gen.call_args
    assert args[0] == ["AWS"] and args[1] == saved  # the résumé as saved, not the raw run
    assert kwargs["jd_analysis"].core_responsibilities == ["Own the pipeline"]
    # The target company saved for the JD reaches the generator.
    assert kwargs["company_name"] == "Acme"
    # What the question tests is kept, and so is which résumé it came from.
    assert rows[0].interviewer_intent == "Mid level: owning a pipeline end to end."
    assert rows[0].resume_fingerprint == prep_questions.resume_fingerprint(saved)
    (questions,), (followups,) = [c.args for c in db.add_all.call_args_list]
    assert questions == rows
    # Each question's first follow-up is stored with it, unanswered.
    assert [(f.question_id, f.position, f.question, f.answer) for f in followups] == [
        (rows[0].id, 1, "How did you test it?", None)
    ]
    assert rows[0].likely_answer == "Context: the pipeline."


@pytest.mark.asyncio
async def test_generation_parses_the_jd_when_no_analysis_is_cached():
    """A run made with a target company caches no JD analysis — that used to
    mean no questions at all."""
    from app.services import prep_questions
    from app.services.tailoring import JDAnalysis

    db = MagicMock()
    db.execute = AsyncMock(side_effect=[
        _scalars([]), _scalars([]), MagicMock(), _scalars([]), _scalars([]), MagicMock(),
    ])
    db.commit = AsyncMock(); db.refresh = AsyncMock(); db.flush = AsyncMock(); db.add_all = MagicMock()
    jd = make_jd(); jd.parsed = {}

    with patch.object(prep_questions, "get_or_generate_prep_questions",
                      new=AsyncMock(return_value=_gen_out())), \
         patch.object(prep_questions, "_agent1_parse_jd",
                      new=AsyncMock(return_value=JDAnalysis(**_AGENT1))) as parse, \
         patch.object(prep_questions, "get_ai_provider", return_value=MagicMock()), \
         patch.object(prep_questions, "record_ai_usage"):
        rows, _ = await prep_questions.generate_for_session(db, _session(), jd, {"experience": []})

    parse.assert_awaited_once()
    assert len(rows) == 1
    assert jd.parsed == {}  # the score's cache is not written from here


@pytest.mark.asyncio
async def test_generation_keeps_a_set_that_already_exists():
    from app.services import prep_questions

    sess = _session()
    have = [PrepQuestion(id=uuid.uuid4(), session_id=sess.id, topic="Technical", question="Old",
                         answer_framework="STAR", is_gap_based=False, source="requirement",
                         basis="x", order_index=1)]
    db = MagicMock(); db.execute = AsyncMock(return_value=_scalars(have)); db.add_all = MagicMock()

    with patch.object(prep_questions, "get_or_generate_prep_questions", new=AsyncMock()) as gen:
        rows, made = await prep_questions.generate_for_session(db, sess, make_jd(), {})

    assert [r.question for r in rows] == ["Old"] and made is False
    gen.assert_not_awaited()
    db.add_all.assert_not_called()


@pytest.mark.asyncio
async def test_regeneration_swaps_in_a_new_set_in_one_commit():
    from app.services import prep_questions

    sess = _session()
    old = [PrepQuestion(id=uuid.uuid4(), session_id=sess.id, topic="Technical", question="Old",
                        answer_framework="STAR", is_gap_based=False, source="requirement",
                        basis="x", order_index=1)]
    db = MagicMock()
    db.execute = AsyncMock(return_value=_scalars(old))
    db.commit = AsyncMock(); db.refresh = AsyncMock(); db.flush = AsyncMock(); db.add_all = MagicMock()
    db.in_transaction = MagicMock(return_value=False)  # read nothing before the model
    jd = make_jd(); jd.parsed = {"agent1": _AGENT1}

    with patch.object(prep_questions, "get_or_generate_prep_questions",
                      new=AsyncMock(return_value=_gen_out())) as gen,          patch.object(prep_questions, "get_ai_provider", return_value=MagicMock()),          patch.object(prep_questions, "record_ai_usage"):
        rows, made = await prep_questions.generate_for_session(db, sess, jd, {}, replace=True)

    assert made is True
    gen.assert_awaited_once()  # an existing set doesn't short-circuit it
    assert [r.question for r in rows] == ["Tell me about the pipeline."]
    deletes = [str(c.args[0]) for c in db.execute.call_args_list if "DELETE" in str(c.args[0]).upper()]
    # This run's old set, then any other run's: one set per JD.
    assert len(deletes) == 2 and all("prep_questions" in d for d in deletes)
    assert "tailoring_sessions" in deletes[1]
    assert db.add_all.call_args_list[0].args[0] == rows
    db.commit.assert_awaited_once()


@pytest.mark.asyncio
async def test_regeneration_that_makes_nothing_keeps_the_old_set():
    from app.services import prep_questions

    db = MagicMock()
    db.execute = AsyncMock(return_value=_scalars([]))
    db.commit = AsyncMock(); db.add_all = MagicMock()
    db.in_transaction = MagicMock(return_value=False)  # read nothing before the model
    jd = make_jd(); jd.parsed = {"agent1": _AGENT1}

    with patch.object(prep_questions, "get_or_generate_prep_questions", new=AsyncMock(return_value=[])),          patch.object(prep_questions, "get_ai_provider", return_value=MagicMock()),          patch.object(prep_questions, "record_ai_usage"):
        rows, made = await prep_questions.generate_for_session(db, _session(), jd, {}, replace=True)

    assert rows == [] and made is False
    assert not any("DELETE" in str(c.args[0]).upper() for c in db.execute.call_args_list)
    db.add_all.assert_not_called()
    db.commit.assert_not_awaited()


def _made(rows, *, kept=None):
    """Stands in for generate_for_session: records the model call it makes
    (as the real one does), then returns `rows` and whether it made them
    (kept=False: a set another request made meanwhile came back instead)."""
    from app.core.usage import record_call

    async def run(*args, **kwargs):
        record_call(call_name="prep_questions_interview", model="m", model_tier="premium",
                    input_tokens=1, output_tokens=1, reasoning_tokens=0, total_tokens=2)
        return rows, bool(rows) if kept is None else kept
    return AsyncMock(side_effect=run)


def _regen_db(db, *, have, credits, ledger):
    saved = make_resume()
    jd = make_jd(); jd.tailored_resume_id = saved.id
    sess = _session(); sess.jd_id = jd.id
    jr = MagicMock(); jr.scalar_one_or_none.return_value = jd
    rr = MagicMock(); rr.scalar_one_or_none.return_value = saved
    run = MagicMock(); run.scalars.return_value.first.return_value = sess
    ledger.set(TEST_USER_ID, credits)
    db.execute = AsyncMock(side_effect=[jr, rr, run])
    jd._test_have = have
    return jd, sess


async def _post_prep(jd, body=None, *, raise_app_exceptions=True):
    # record_ai_usage writes its rows through its own session — kept off the DB.
    # The JD's existing set for the saved résumé: as many as the helper set up.
    have = [MagicMock()] * getattr(jd, "_test_have", 0)
    # The claim on the job is real Postgres work: test_prep_questions_once.py.
    with usage_log_offline(), \
         patch("app.routers.jd.set_for_saved_resume", new=AsyncMock(return_value=have)), \
         patch("app.routers.jd.claim_set", new=AsyncMock(return_value=utcnow())), \
         patch("app.routers.jd.release_set", new=AsyncMock(return_value=True)):
        transport = ASGITransport(app=app, raise_app_exceptions=raise_app_exceptions)
        async with AsyncClient(transport=transport, base_url="http://test") as c:
            return await c.post(f"/jd/{jd.id}/prep-questions", json=body, headers=make_auth_header())


def _saved_jd_db(db, *, have=0, named=None):
    """jd, saved résumé, run (latest, or the one named), existing-count."""
    saved = make_resume(); saved.content = {"experience": ["saved"]}
    jd = make_jd(); jd.tailored_resume_id = saved.id
    sess = named or _session(); sess.jd_id = jd.id
    jr = MagicMock(); jr.scalar_one_or_none.return_value = jd
    rr = MagicMock(); rr.scalar_one_or_none.return_value = saved
    run = MagicMock()
    if named is not None:
        run.scalar_one_or_none.return_value = named
    else:
        run.scalars.return_value.first.return_value = sess
    db.execute = AsyncMock(side_effect=[jr, rr, run])
    jd._test_have = have
    return jd, sess


@pytest.mark.asyncio
async def test_regenerate_replaces_an_existing_set_and_charges_for_it(ledger):
    override, db = make_mock_db()
    jd, sess = _regen_db(db, have=10, credits=50, ledger=ledger)
    gen = _made([MagicMock(session_id=sess.id)] * 9)
    app.dependency_overrides[get_db] = override
    try:
        with patch("app.routers.jd.generate_for_session", new=gen):
            r = await _post_prep(jd, {"regenerate": True})
        assert r.status_code == 200
        assert r.json() == {"session_id": str(sess.id), "questions_total": 9}
        assert gen.call_args.kwargs["replace"] is True
        assert ledger.balance(TEST_USER_ID) == 50 - CREDIT_COSTS["prep_questions"] and ledger.refunded == []
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.mark.asyncio
async def test_regenerate_402_before_any_model_call_when_out_of_credits(ledger):
    override, db = make_mock_db()
    jd, _ = _regen_db(db, have=10, credits=1, ledger=ledger)
    app.dependency_overrides[get_db] = override
    try:
        with patch("app.routers.jd.generate_for_session", new=AsyncMock()) as gen:
            r = await _post_prep(jd, {"regenerate": True})
        assert r.status_code == 402
        gen.assert_not_awaited()
        assert ledger.balance(TEST_USER_ID) == 1
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.mark.asyncio
async def test_regenerate_that_makes_nothing_is_not_charged(ledger):
    override, db = make_mock_db()
    jd, _ = _regen_db(db, have=10, credits=50, ledger=ledger)
    app.dependency_overrides[get_db] = override
    try:
        with patch("app.routers.jd.generate_for_session", new=_made([])):
            r = await _post_prep(jd, {"regenerate": True})
        assert r.status_code == 502
        assert "unchanged" in r.json()["detail"]
        assert ledger.refunded == ["prep_questions"]
        assert ledger.balance(TEST_USER_ID) == 50
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.mark.asyncio
async def test_regenerate_refunds_when_the_model_call_fails(ledger):
    override, db = make_mock_db()
    jd, _ = _regen_db(db, have=10, credits=50, ledger=ledger)
    app.dependency_overrides[get_db] = override
    try:
        with patch("app.routers.jd.generate_for_session", new=AsyncMock(side_effect=RuntimeError("down"))):
            r = await _post_prep(jd, {"regenerate": True}, raise_app_exceptions=False)
        assert r.status_code == 502
        assert "no credits were used" in r.json()["detail"]
        assert ledger.refunded == ["prep_questions"]
        assert ledger.balance(TEST_USER_ID) == 50
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.mark.asyncio
async def test_generate_endpoint_refuses_a_jd_that_was_only_analyzed():
    override, db = make_mock_db()
    jd = make_jd(); jd.tailored_resume_id = None
    jr = MagicMock(); jr.scalar_one_or_none.return_value = jd
    no_run = MagicMock(); no_run.scalars.return_value.first.return_value = None
    db.execute = AsyncMock(side_effect=[jr, no_run])

    app.dependency_overrides[get_db] = override
    try:
        with patch("app.routers.jd.generate_for_session", new=AsyncMock()) as gen:
            r = await _post_prep(jd)
        assert r.status_code == 409
        assert "save it to the JD" in r.json()["detail"]
        gen.assert_not_awaited()
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.mark.asyncio
async def test_generate_endpoint_makes_questions_for_a_saved_jd(ledger):
    override, db = make_mock_db()
    jd, sess = _saved_jd_db(db)
    gen = _made([MagicMock(session_id=sess.id)] * 2)
    app.dependency_overrides[get_db] = override
    try:
        with patch("app.routers.jd.generate_for_session", new=gen):
            r = await _post_prep(jd)
        assert r.status_code == 200
        assert r.json() == {"session_id": str(sess.id), "questions_total": 2}
        gen.assert_awaited_once()
        assert gen.call_args.args[3] == {"experience": ["saved"]}
        # Making the set is a model call, so it is charged.
        assert ledger.balance(TEST_USER_ID) == PLAN_CREDITS["free"] - CREDIT_COSTS["prep_questions"] and ledger.refunded == []
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.mark.asyncio
async def test_generate_endpoint_uses_the_run_the_saved_resume_came_from(ledger):
    """Called by the client straight after Save to JD, naming the run it
    reviewed — which need not be the JD's latest."""
    override, db = make_mock_db()
    named = _session()
    jd, _ = _saved_jd_db(db, named=named)
    app.dependency_overrides[get_db] = override
    try:
        with patch("app.routers.jd.generate_for_session", new=_made([MagicMock(session_id=named.id)])) as gen:
            r = await _post_prep(jd, {"tailoring_session_id": str(named.id)})
        assert r.status_code == 200
        assert r.json()["session_id"] == str(named.id)
        assert gen.call_args.args[1] is named
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.mark.asyncio
async def test_generate_endpoint_returns_an_existing_set_free_even_with_no_credits(ledger):
    ledger.set(TEST_USER_ID, 0)
    override, db = make_mock_db()
    jd, _ = _saved_jd_db(db, have=10)
    app.dependency_overrides[get_db] = override
    try:
        with patch("app.routers.jd.generate_for_session",
                   new=AsyncMock(return_value=([MagicMock()] * 10, False))):
            r = await _post_prep(jd)
        assert r.status_code == 200
        assert r.json()["questions_total"] == 10
        assert ledger.spent == [] and ledger.balance(TEST_USER_ID) == 0
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.mark.asyncio
async def test_a_set_made_by_a_simultaneous_request_is_not_charged_twice(ledger):
    """A set finished by another request between this one's check and its
    claim comes back instead of a new one, so the credits come back too
    (test ATK-038)."""
    override, db = make_mock_db()
    jd, _ = _saved_jd_db(db)
    app.dependency_overrides[get_db] = override
    try:
        with patch("app.routers.jd.generate_for_session",
                   new=_made([MagicMock()] * 10, kept=False)):
            r = await _post_prep(jd)
        assert r.status_code == 200
        assert ledger.spent == ["prep_questions"] and ledger.refunded == ["prep_questions"]
        assert ledger.balance(TEST_USER_ID) == PLAN_CREDITS["free"]
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.mark.asyncio
async def test_generate_endpoint_402_before_any_model_call_when_out_of_credits(ledger):
    ledger.set(TEST_USER_ID, 1)
    override, db = make_mock_db()
    jd, _ = _saved_jd_db(db)
    app.dependency_overrides[get_db] = override
    try:
        with patch("app.routers.jd.generate_for_session", new=AsyncMock()) as gen:
            r = await _post_prep(jd)
        assert r.status_code == 402
        assert f"Interview questions costs {CREDIT_COSTS['prep_questions']} credits" in r.json()["detail"]
        gen.assert_not_awaited()
    finally:
        app.dependency_overrides.pop(get_db, None)


# ── Tailoring caches its JD analysis, like analyze does ──────────────────────
# Without it, POST /ai/project-score 409s ("Session JD has no cached analysis")
# and the review screen's live before->now score silently stops responding to
# the user's selections. 14 of 40 real completed sessions were in this state.

@pytest.mark.asyncio
async def test_tailoring_persists_the_jd_analysis_when_the_jd_has_none():
    from app.services.tailoring import TailoringResult, JDAnalysis

    jd = make_jd()
    jd.parsed = {}
    session = TailoringSession(id=uuid.uuid4(), user_id=uuid.UUID(TEST_USER_ID),
                               jd_id=jd.id, status="pending")
    analysis = JDAnalysis(
        exact_technical_tools=["Python"], methodologies_and_frameworks=[],
        domain_expertise_themes=[], seniority_indicators=[], ats_filter_phrases=[],
        core_responsibilities=[], target_job_titles=[], nice_to_have_skills=[],
    )
    result = TailoringResult(
        tailored_content={"experience": []}, matched_skills=[], missing_skills=[],
        ats_score=70, prep_questions=[], company_keywords=[], suggested_skills=[],
        jd_analysis=analysis,
    )

    db = MagicMock()
    db.commit = AsyncMock()
    db.add_all = MagicMock()

    async def execute(stmt):
        r = MagicMock()
        # first lookup is the session, second is the JD row
        r.scalar_one_or_none.return_value = session if execute.n == 0 else jd
        execute.n += 1
        return r
    execute.n = 0
    db.execute = AsyncMock(side_effect=execute)

    from app.routers import ai as ai_router
    with patch.object(ai_router, "AsyncSessionLocal") as sl, \
         patch.object(ai_router, "run_tailoring_pipeline", new=AsyncMock(return_value=result)), \
         patch.object(ai_router, "record_ai_usage"):
        sl.return_value.__aenter__ = AsyncMock(return_value=db)
        sl.return_value.__aexit__ = AsyncMock(return_value=False)
        await ai_router._run_tailoring_background(
            session.id, uuid.UUID(TEST_USER_ID), {"experience": []}, "jd text",
            50, MagicMock(), None, [], None,
        )

    assert jd.parsed.get("agent1"), "Agent 1 analysis was not cached onto the JD"
    assert jd.parsed["agent1"]["exact_technical_tools"] == ["Python"]


@pytest.mark.asyncio
async def test_tailoring_does_not_overwrite_an_existing_jd_analysis_cache():
    """An analysis already cached by /ai/analyze is what the user's displayed
    score was computed from — replacing it would make the score jump for no
    visible reason."""
    from app.services.tailoring import TailoringResult, JDAnalysis

    jd = make_jd()
    jd.parsed = {"agent1": {"exact_technical_tools": ["Original"],
                            "methodologies_and_frameworks": [], "domain_expertise_themes": [],
                            "seniority_indicators": [], "ats_filter_phrases": [],
                            "core_responsibilities": [], "target_job_titles": [],
                            "nice_to_have_skills": [], "importance": {}}}
    session = TailoringSession(id=uuid.uuid4(), user_id=uuid.UUID(TEST_USER_ID),
                               jd_id=jd.id, status="pending")
    result = TailoringResult(
        tailored_content={"experience": []}, matched_skills=[], missing_skills=[],
        ats_score=70, prep_questions=[], company_keywords=[], suggested_skills=[],
        jd_analysis=JDAnalysis(
            exact_technical_tools=["Replacement"], methodologies_and_frameworks=[],
            domain_expertise_themes=[], seniority_indicators=[], ats_filter_phrases=[],
            core_responsibilities=[], target_job_titles=[], nice_to_have_skills=[]),
    )

    db = MagicMock(); db.commit = AsyncMock(); db.add_all = MagicMock()

    async def execute(stmt):
        r = MagicMock()
        r.scalar_one_or_none.return_value = session if execute.n == 0 else jd
        execute.n += 1
        return r
    execute.n = 0
    db.execute = AsyncMock(side_effect=execute)

    from app.routers import ai as ai_router
    with patch.object(ai_router, "AsyncSessionLocal") as sl, \
         patch.object(ai_router, "run_tailoring_pipeline", new=AsyncMock(return_value=result)), \
         patch.object(ai_router, "record_ai_usage"):
        sl.return_value.__aenter__ = AsyncMock(return_value=db)
        sl.return_value.__aexit__ = AsyncMock(return_value=False)
        await ai_router._run_tailoring_background(
            session.id, uuid.UUID(TEST_USER_ID), {"experience": []}, "jd text",
            50, MagicMock(), None, [], None,
        )

    assert jd.parsed["agent1"]["exact_technical_tools"] == ["Original"]
