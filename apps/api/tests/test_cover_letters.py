import time
import uuid
import jwt as pyjwt
import pytest
from datetime import datetime, timezone
from httpx import AsyncClient, ASGITransport
from unittest.mock import AsyncMock, MagicMock, patch
from app.main import app
from app.core.config import settings
from app.core.credits import PLAN_CREDITS
from app.db.session import get_db

TEST_USER_ID = "00000000-0000-0000-0000-000000000001"




def _provider():
    """An AI provider whose calls return plain values, as the real one's do.
    A bare AsyncMock returns AsyncMocks, and the code's .model_dump() on one
    left a coroutine no one awaited."""
    provider = AsyncMock()
    provider.complete.return_value = ""
    provider.complete_structured.return_value = MagicMock()
    return provider

def make_auth_header():
    payload = {
        "sub": TEST_USER_ID,
        "email": "test@test.com",
        "aud": "authenticated",
        "app_metadata": {"provider": "google", "providers": ["google"]},
        "exp": int(time.time()) + 3600,
    }
    token = pyjwt.encode(payload, settings.supabase_jwt_secret, algorithm="HS256")
    return {"Authorization": f"Bearer {token}"}


# The start lock, then the look for the same letter still being written: none.
NOTHING_RUNNING = (MagicMock(), MagicMock(**{"scalar_one_or_none.return_value": None}))


def make_mock_db():
    mock_session = MagicMock()
    mock_session.execute = AsyncMock()
    mock_session.commit = AsyncMock()
    mock_session.refresh = AsyncMock()
    mock_session.flush = AsyncMock()
    mock_session.add = MagicMock()
    mock_session.delete = AsyncMock()

    async def _override():
        yield mock_session

    return _override, mock_session


@pytest.mark.asyncio
async def test_generate_creates_pending_row_and_returns_202():
    from app.db.models import Resume, JobDescription

    override, mock_session = make_mock_db()
    resume = Resume(
        id=uuid.uuid4(), user_id=uuid.UUID(TEST_USER_ID), title="R", content={}, template_id="ats_clean",
    )
    jd = JobDescription(
        id=uuid.uuid4(), user_id=uuid.UUID(TEST_USER_ID), title="Backend Engineer", raw_text="...", parsed={},
    )
    resume_result = MagicMock()
    resume_result.scalar_one_or_none.return_value = resume
    jd_result = MagicMock()
    jd_result.scalar_one_or_none.return_value = jd
    mock_session.execute = AsyncMock(side_effect=[resume_result, jd_result, *NOTHING_RUNNING, MagicMock()])  # + the stale-draft clean-up

    async def fake_refresh(obj):
        obj.id = obj.id or uuid.uuid4()
        obj.created_at = datetime.now(timezone.utc)

    mock_session.refresh = fake_refresh

    # ASGITransport runs BackgroundTasks synchronously, so
    # _run_cover_letter_background actually executes during this request and
    # opens its own AsyncSessionLocal() — fake it out the same way the
    # neighboring background-task tests do, or it'll hit a real DB.
    bg_session = MagicMock()
    bg_result = MagicMock()
    bg_result.scalar_one_or_none.return_value = None
    bg_session.execute = AsyncMock(return_value=bg_result)
    bg_session.commit = AsyncMock()
    bg_session.flush = AsyncMock()
    bg_session.add = MagicMock()

    class _FakeSessionContextManager:
        async def __aenter__(self):
            return bg_session

        async def __aexit__(self, *exc_info):
            return False

    app.dependency_overrides[get_db] = override
    try:
        with patch("app.routers.cover_letters.get_ai_provider", return_value=_provider()), patch(
            "app.routers.cover_letters.AsyncSessionLocal", new=lambda: _FakeSessionContextManager()
        ):
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
                r = await client.post(
                    "/cover-letters",
                    json={"resume_id": str(resume.id), "jd_id": str(jd.id)},
                    headers=make_auth_header(),
                )
        assert r.status_code == 202
        body = r.json()
        assert body["status"] == "pending"
        assert "cover_letter_id" in body
        mock_session.add.assert_called_once()
        added = mock_session.add.call_args.args[0]
        assert added.status == "pending"
        assert added.resume_id == resume.id
        assert added.jd_id == jd.id
        # A draft, named after its job.
        assert added.saved_at is None
        assert added.title == "Cover letter - Backend Engineer"
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.mark.asyncio
async def test_generate_deducts_three_credits(ledger):
    from app.db.models import Resume, JobDescription

    override, mock_session = make_mock_db()
    resume = Resume(
        id=uuid.uuid4(), user_id=uuid.UUID(TEST_USER_ID), title="R", content={}, template_id="ats_clean",
    )
    jd = JobDescription(
        id=uuid.uuid4(), user_id=uuid.UUID(TEST_USER_ID), title="Backend Engineer", raw_text="...", parsed={},
    )
    resume_result = MagicMock()
    resume_result.scalar_one_or_none.return_value = resume
    jd_result = MagicMock()
    jd_result.scalar_one_or_none.return_value = jd
    mock_session.execute = AsyncMock(side_effect=[resume_result, jd_result, *NOTHING_RUNNING, MagicMock()])  # + the stale-draft clean-up

    async def fake_refresh(obj):
        obj.id = obj.id or uuid.uuid4()
        obj.created_at = datetime.now(timezone.utc)

    mock_session.refresh = fake_refresh

    bg_session = MagicMock()
    bg_result = MagicMock()
    bg_result.scalar_one_or_none.return_value = None
    bg_session.execute = AsyncMock(return_value=bg_result)
    bg_session.commit = AsyncMock()
    bg_session.flush = AsyncMock()
    bg_session.add = MagicMock()

    class _FakeSessionContextManager:
        async def __aenter__(self):
            return bg_session

        async def __aexit__(self, *exc_info):
            return False

    app.dependency_overrides[get_db] = override
    try:
        with patch("app.routers.cover_letters.get_ai_provider", return_value=_provider()), patch(
            "app.routers.cover_letters.AsyncSessionLocal", new=lambda: _FakeSessionContextManager()
        ):
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
                r = await client.post(
                    "/cover-letters",
                    json={"resume_id": str(resume.id), "jd_id": str(jd.id)},
                    headers=make_auth_header(),
                )
        assert r.status_code == 202
        # Charged up front (3 credits). This test's background job can't find
        # its letter and refunds — see the refund test for that path.
        assert ledger.spent == ["cover_letter"]
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.mark.asyncio
async def test_generate_refunds_credits_when_pipeline_fails(ledger):
    from app.db.models import Resume, JobDescription

    override, mock_session = make_mock_db()
    resume = Resume(
        id=uuid.uuid4(), user_id=uuid.UUID(TEST_USER_ID), title="R", content={}, template_id="ats_clean",
    )
    jd = JobDescription(
        id=uuid.uuid4(), user_id=uuid.UUID(TEST_USER_ID), title="Backend Engineer", raw_text="...", parsed={},
    )
    resume_result = MagicMock()
    resume_result.scalar_one_or_none.return_value = resume
    jd_result = MagicMock()
    jd_result.scalar_one_or_none.return_value = jd
    mock_session.execute = AsyncMock(side_effect=[resume_result, jd_result, *NOTHING_RUNNING, MagicMock()])  # + the stale-draft clean-up

    async def fake_refresh(obj):
        obj.id = obj.id or uuid.uuid4()
        obj.created_at = datetime.now(timezone.utc)

    mock_session.refresh = fake_refresh

    from app.db.models import CoverLetter

    created_letter = CoverLetter(
        user_id=resume.user_id, resume_id=resume.id, jd_id=jd.id, humanize_level=50, status="pending",
    )

    def fake_add(obj):
        if isinstance(obj, CoverLetter) and obj.id is None:
            obj.id = uuid.uuid4()
            created_letter.id = obj.id

    mock_session.add = MagicMock(side_effect=fake_add)

    bg_letter_result = MagicMock()
    bg_letter_result.scalar_one_or_none.side_effect = lambda: created_letter
    bg_session = MagicMock()
    bg_session.execute = AsyncMock(side_effect=[bg_letter_result])
    bg_session.commit = AsyncMock()
    bg_session.flush = AsyncMock()

    class _FakeSessionContextManager:
        async def __aenter__(self):
            return bg_session

        async def __aexit__(self, *exc_info):
            return False

    pipeline_mock = AsyncMock(side_effect=RuntimeError("LLM provider timed out"))

    app.dependency_overrides[get_db] = override
    try:
        with patch("app.routers.cover_letters.get_ai_provider", return_value=_provider()), patch(
            "app.routers.cover_letters.analyze_jd_match", new=pipeline_mock
        ), patch(
            "app.routers.cover_letters.AsyncSessionLocal", new=lambda: _FakeSessionContextManager()
        ):
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
                r = await client.post(
                    "/cover-letters",
                    json={"resume_id": str(resume.id), "jd_id": str(jd.id)},
                    headers=make_auth_header(),
                )
        assert r.status_code == 202
        assert created_letter.status == "failed"
        assert ledger.refunded == ["cover_letter"]
        assert ledger.balance(TEST_USER_ID) == PLAN_CREDITS["free"]  # the 3-credit cost refunded
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.mark.asyncio
async def test_generate_404_when_resume_or_jd_not_owned():
    override, mock_session = make_mock_db()
    empty_result = MagicMock()
    empty_result.scalar_one_or_none.return_value = None
    mock_session.execute = AsyncMock(side_effect=[empty_result, empty_result])

    app.dependency_overrides[get_db] = override
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            r = await client.post(
                "/cover-letters",
                json={"resume_id": str(uuid.uuid4()), "jd_id": str(uuid.uuid4())},
                headers=make_auth_header(),
            )
        assert r.status_code == 404
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.mark.asyncio
async def test_generate_404_when_the_tailoring_session_is_not_owned(ledger):
    """Someone else's session is refused before any charge, not skipped and
    stored as the letter's link (test RLS-020)."""
    from app.db.models import Resume, JobDescription

    override, mock_session = make_mock_db()
    resume = Resume(
        id=uuid.uuid4(), user_id=uuid.UUID(TEST_USER_ID), title="R", content={}, template_id="ats_clean",
    )
    jd = JobDescription(
        id=uuid.uuid4(), user_id=uuid.UUID(TEST_USER_ID), title="Backend Engineer", raw_text="...", parsed={},
    )
    resume_result = MagicMock()
    resume_result.scalar_one_or_none.return_value = resume
    jd_result = MagicMock()
    jd_result.scalar_one_or_none.return_value = jd
    no_session = MagicMock()
    no_session.scalar_one_or_none.return_value = None
    mock_session.execute = AsyncMock(side_effect=[resume_result, jd_result, no_session])

    app.dependency_overrides[get_db] = override
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            r = await client.post(
                "/cover-letters",
                json={"resume_id": str(resume.id), "jd_id": str(jd.id), "tailoring_session_id": str(uuid.uuid4())},
                headers=make_auth_header(),
            )
        assert r.status_code == 404
        assert r.json()["detail"] == "Tailoring session not found"
        assert ledger.spent == []
        mock_session.add.assert_not_called()
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.mark.asyncio
async def test_get_cover_letter_returns_completed_content():
    from app.db.models import CoverLetter

    override, mock_session = make_mock_db()
    letter = CoverLetter(
        id=uuid.uuid4(), user_id=uuid.UUID(TEST_USER_ID),
        resume_id=uuid.uuid4(), jd_id=uuid.uuid4(),
        content="Dear Hiring Manager,...", status="completed",
        humanize_level=50, created_at=datetime.now(timezone.utc),
    )
    result = MagicMock()
    result.scalar_one_or_none.return_value = letter
    mock_session.execute = AsyncMock(return_value=result)

    app.dependency_overrides[get_db] = override
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            r = await client.get(f"/cover-letters/{letter.id}", headers=make_auth_header())
        assert r.status_code == 200
        assert r.json()["status"] == "completed"
        assert r.json()["content"] == "Dear Hiring Manager,..."
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.mark.asyncio
async def test_get_cover_letter_404_when_not_found():
    override, mock_session = make_mock_db()
    result = MagicMock()
    result.scalar_one_or_none.return_value = None
    mock_session.execute = AsyncMock(return_value=result)

    app.dependency_overrides[get_db] = override
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            r = await client.get(f"/cover-letters/{uuid.uuid4()}", headers=make_auth_header())
        assert r.status_code == 404
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.mark.asyncio
async def test_list_cover_letters_returns_only_current_user():
    override, mock_session = make_mock_db()
    result = MagicMock()
    result.scalars.return_value.all.return_value = []
    mock_session.execute = AsyncMock(return_value=result)

    app.dependency_overrides[get_db] = override
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            r = await client.get("/cover-letters", headers=make_auth_header())
        assert r.status_code == 200
        assert r.json() == []
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.mark.asyncio
async def test_update_cover_letter_saves_edited_content():
    from app.db.models import CoverLetter

    override, mock_session = make_mock_db()
    letter = CoverLetter(
        id=uuid.uuid4(), user_id=uuid.UUID(TEST_USER_ID),
        resume_id=uuid.uuid4(), jd_id=uuid.uuid4(),
        content="old text", status="completed",
        humanize_level=50, created_at=datetime.now(timezone.utc),
    )
    result = MagicMock()
    result.scalar_one_or_none.return_value = letter
    mock_session.execute = AsyncMock(return_value=result)

    app.dependency_overrides[get_db] = override
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            r = await client.patch(
                f"/cover-letters/{letter.id}",
                json={"content": "edited text"},
                headers=make_auth_header(),
            )
        assert r.status_code == 200
        assert r.json()["content"] == "edited text"
        assert letter.content == "edited text"
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.mark.asyncio
async def test_delete_cover_letter():
    from app.db.models import CoverLetter

    override, mock_session = make_mock_db()
    letter = CoverLetter(
        id=uuid.uuid4(), user_id=uuid.UUID(TEST_USER_ID),
        resume_id=uuid.uuid4(), jd_id=uuid.uuid4(),
        created_at=datetime.now(timezone.utc),
    )
    result = MagicMock()
    result.scalar_one_or_none.return_value = letter
    mock_session.execute = AsyncMock(return_value=result)

    app.dependency_overrides[get_db] = override
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            r = await client.delete(f"/cover-letters/{letter.id}", headers=make_auth_header())
        assert r.status_code == 204
        mock_session.delete.assert_called_once_with(letter)
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.mark.asyncio
async def test_generate_pdf_returns_data_url_and_persists_in_background():
    import base64
    from app.db.models import CoverLetter, Resume

    class _FakeSessionContextManager:
        def __init__(self, session):
            self._session = session

        async def __aenter__(self):
            return self._session

        async def __aexit__(self, *exc_info):
            return False

    override, mock_session = make_mock_db()
    letter = CoverLetter(
        id=uuid.uuid4(), user_id=uuid.UUID(TEST_USER_ID),
        resume_id=uuid.uuid4(), jd_id=uuid.uuid4(),
        content="Dear Hiring Manager,\n\nBody.\n\nSincerely,\nJane Doe",
        status="completed", created_at=datetime.now(timezone.utc), saved_at=datetime.now(timezone.utc),
    )
    resume = Resume(
        id=letter.resume_id, user_id=uuid.UUID(TEST_USER_ID), title="R",
        content={"contact": {"name": "Jane Doe", "email": "jane@example.com"}},
        template_id="ats_clean",
    )
    letter_result = MagicMock()
    letter_result.scalar_one_or_none.return_value = letter
    resume_result = MagicMock()
    resume_result.scalar_one_or_none.return_value = resume
    mock_session.execute = AsyncMock(side_effect=[letter_result, resume_result])

    bg_session = MagicMock()
    bg_letter_result = MagicMock()
    bg_letter_result.scalar_one_or_none.return_value = letter
    bg_session.execute = AsyncMock(return_value=bg_letter_result)
    bg_session.commit = AsyncMock()
    session_factory = MagicMock(side_effect=lambda: _FakeSessionContextManager(bg_session))

    app.dependency_overrides[get_db] = override
    try:
        with patch(
            "app.routers.cover_letters.generate_letter_pdf", return_value=b"%PDF-fake"
        ) as mock_gen, patch(
            "app.routers.cover_letters.upload_letter_pdf",
            new=AsyncMock(return_value="cover-letters/user/letter.pdf"),
        ) as mock_upload, patch(
            "app.routers.cover_letters.AsyncSessionLocal", new=session_factory
        ), patch(
            "app.routers.cover_letters._supabase", return_value=MagicMock()
        ):
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
                r = await client.post(f"/cover-letters/{letter.id}/pdf", headers=make_auth_header())
        assert r.status_code == 200
        body = r.json()
        assert body["signed_url"] == "data:application/pdf;base64," + base64.b64encode(b"%PDF-fake").decode()
        mock_gen.assert_called_once()
        mock_upload.assert_called_once()
        assert letter.pdf_url == "cover-letters/user/letter.pdf"
    finally:
        app.dependency_overrides.pop(get_db, None)


# ── A letter is a draft until the user saves it ──────────────────────────────

def _letter(**kw):
    from app.db.models import CoverLetter
    base = dict(
        id=uuid.uuid4(), user_id=uuid.UUID(TEST_USER_ID), resume_id=uuid.uuid4(), jd_id=uuid.uuid4(),
        content="Dear Hiring Manager, body.", status="completed", humanize_level=50,
        created_at=datetime.now(timezone.utc),
    )
    base.update(kw)
    return CoverLetter(**base)


@pytest.mark.asyncio
async def test_save_marks_the_letter_saved():
    override, mock_session = make_mock_db()
    letter = _letter()
    result = MagicMock()
    result.scalar_one_or_none.return_value = letter
    mock_session.execute = AsyncMock(return_value=result)
    app.dependency_overrides[get_db] = override
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            r = await client.patch(f"/cover-letters/{letter.id}", json={"content": "Edited."}, headers=make_auth_header())
        assert r.status_code == 200
        assert letter.content == "Edited."
        assert letter.saved_at is not None
        assert r.json()["saved_at"] is not None
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.mark.asyncio
async def test_the_list_shows_saved_letters_only():
    override, mock_session = make_mock_db()
    result = MagicMock()
    result.scalars.return_value.all.return_value = []
    mock_session.execute = AsyncMock(return_value=result)
    app.dependency_overrides[get_db] = override
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            r = await client.get("/cover-letters", headers=make_auth_header())
        assert r.status_code == 200
        stmt = str(mock_session.execute.call_args.args[0])
        assert "cover_letters.saved_at IS NOT NULL" in stmt
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.mark.asyncio
async def test_a_draft_downloads_the_text_on_screen_and_keeps_nothing():
    override, mock_session = make_mock_db()
    letter = _letter(saved_at=None)
    letter_result = MagicMock()
    letter_result.scalar_one_or_none.return_value = letter
    resume_result = MagicMock()
    resume_result.scalar_one_or_none.return_value = None
    mock_session.execute = AsyncMock(side_effect=[letter_result, resume_result])
    app.dependency_overrides[get_db] = override
    try:
        with patch("app.routers.cover_letters.generate_letter_pdf", return_value=b"%PDF-fake") as gen, patch(
            "app.routers.cover_letters.upload_letter_pdf", new=AsyncMock()
        ) as upload:
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
                r = await client.post(
                    f"/cover-letters/{letter.id}/pdf", json={"content": "On screen."}, headers=make_auth_header(),
                )
        assert r.status_code == 200
        assert gen.call_args.args[2] == "On screen."
        upload.assert_not_called()
        assert letter.content == "Dear Hiring Manager, body."
        assert letter.saved_at is None
    finally:
        app.dependency_overrides.pop(get_db, None)


def test_a_letter_is_named_after_its_job():
    from app.routers.cover_letters import letter_title
    assert letter_title("Platform Engineer", "Stripe") == "Cover letter - Platform Engineer, Stripe"
    assert letter_title(" Platform Engineer ", "  ") == "Cover letter - Platform Engineer"
    assert len(letter_title("x" * 400, None)) == 255


@pytest.mark.asyncio
async def test_save_can_rename_the_letter_and_a_blank_name_keeps_it():
    override, mock_session = make_mock_db()
    letter = _letter(title="Cover letter — Backend Engineer", saved_at=datetime.now(timezone.utc))
    result = MagicMock()
    result.scalar_one_or_none.return_value = letter
    mock_session.execute = AsyncMock(return_value=result)
    app.dependency_overrides[get_db] = override
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            await client.patch(f"/cover-letters/{letter.id}", json={"content": "x", "title": "   "}, headers=make_auth_header())
            assert letter.title == "Cover letter - Backend Engineer"
            r = await client.patch(
                f"/cover-letters/{letter.id}", json={"content": "x", "title": " Stripe letter "}, headers=make_auth_header(),
            )
        assert letter.title == "Stripe letter"
        assert r.json()["title"] == "Stripe letter"
    finally:
        app.dependency_overrides.pop(get_db, None)


async def _first_save(letter, taken: list, title: str | None = None):
    override, mock_session = make_mock_db()
    found = MagicMock()
    found.scalar_one_or_none.return_value = letter
    titles = MagicMock()
    titles.scalars.return_value.all.return_value = taken
    # The letter (locked), the job's numbering lock, the names taken.
    mock_session.execute = AsyncMock(side_effect=[found, MagicMock(), titles])
    app.dependency_overrides[get_db] = override
    try:
        body = {"content": "x"} if title is None else {"content": "x", "title": title}
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            await client.patch(f"/cover-letters/{letter.id}", json=body, headers=make_auth_header())
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.mark.asyncio
async def test_a_second_letter_for_the_same_job_is_numbered_when_saved():
    letter = _letter(title="Cover letter — Backend Engineer", saved_at=None)
    await _first_save(letter, ["Cover letter — Backend Engineer"], title="Cover letter — Backend Engineer")
    assert letter.title == "Cover letter - Backend Engineer (2)"


@pytest.mark.asyncio
async def test_a_letter_saved_before_plain_text_still_takes_its_name():
    # Saved letters from before services/plain_text.py hold "Cover letter —";
    # they read back as "-", so a new letter beside one is still numbered.
    letter = _letter(title="Cover letter - Backend Engineer", saved_at=None)
    await _first_save(letter, ["Cover letter — Backend Engineer"])
    assert letter.title == "Cover letter - Backend Engineer (2)"


@pytest.mark.asyncio
async def test_a_deleted_letters_number_is_reused_not_doubled():
    # Letters "X" and "X (2)" existed; "X" was deleted. The next is "X", not
    # a second "X (2)".
    letter = _letter(title="Cover letter — Backend Engineer", saved_at=None)
    await _first_save(letter, ["Cover letter — Backend Engineer (2)"])
    assert letter.title == "Cover letter - Backend Engineer"
    letter = _letter(title="Cover letter — Backend Engineer", saved_at=None)
    await _first_save(letter, ["Cover letter — Backend Engineer", "Cover letter — Backend Engineer (3)"])
    assert letter.title == "Cover letter - Backend Engineer (2)"


@pytest.mark.asyncio
async def test_the_first_letter_for_a_job_keeps_its_plain_name():
    letter = _letter(title="Cover letter — Backend Engineer", saved_at=None)
    await _first_save(letter, [])
    assert letter.title == "Cover letter - Backend Engineer"


@pytest.mark.asyncio
async def test_a_name_the_user_chose_is_not_numbered():
    letter = _letter(title="Cover letter — Backend Engineer", saved_at=None)
    override, mock_session = make_mock_db()
    found = MagicMock()
    found.scalar_one_or_none.return_value = letter
    mock_session.execute = AsyncMock(return_value=found)
    app.dependency_overrides[get_db] = override
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            await client.patch(
                f"/cover-letters/{letter.id}", json={"content": "x", "title": "For Stripe"}, headers=make_auth_header(),
            )
        assert letter.title == "For Stripe"
        assert mock_session.execute.await_count == 1  # no count: nothing to number
    finally:
        app.dependency_overrides.pop(get_db, None)
