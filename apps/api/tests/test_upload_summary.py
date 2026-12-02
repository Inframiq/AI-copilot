"""An upload with no professional summary gets one (the user's call,
2026-12-03): written, checked and charged as "Generate with KripaX" does,
and never in the way of the upload."""
import asyncio
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi import HTTPException

from app.routers import resumes
from app.services.summary_writer import SummaryResult, style_problems, summary_facts
from tests.test_resumes_more import TEST_USER_ID
from tests.test_upload_saved_with_profile import PARSED, _finding, _post
from tests.test_upload_saved_with_profile import room_for_resumes  # noqa: F401

READ = {**PARSED, "experience": [{"title": "Engineer", "company": "Acme", "start": "Jan 2020", "end": "Present",
                                  "bullets": ["Built a billing service in Python"]}]}
USER = {"sub": TEST_USER_ID}
TEXT = ("Engineer who builds billing services in Python at Acme. Built a billing service end to end and keeps it "
        "running. Brings Python and service design to backend engineering work.")


@pytest.fixture(autouse=True)
def usage(monkeypatch):
    block = MagicMock()
    block.return_value.__aenter__ = AsyncMock()
    block.return_value.__aexit__ = AsyncMock(return_value=False)
    monkeypatch.setattr(resumes, "record_ai_usage", block)
    monkeypatch.setattr(resumes, "get_ai_provider", MagicMock())
    return block


def _writer(monkeypatch, text=TEXT, problems=(), error=None):
    async def write(content, provider, *args, **kwargs):
        if error:
            raise error
        return SummaryResult(text=text, problems=list(problems), facts=summary_facts(content))

    mock = AsyncMock(side_effect=write)
    monkeypatch.setattr(resumes, "write_summary", mock)
    return mock


async def test_a_missing_summary_is_written_and_said_so(monkeypatch, usage):
    _writer(monkeypatch)
    res = await _post("/resumes/read-upload", _finding(None), MagicMock(), {}, parse=AsyncMock(return_value=dict(READ)))
    assert res.status_code == 200, res.text
    assert res.json()["content"]["summary"] == TEXT and res.json()["summary_written"] is True
    assert usage.call_args.args[1] == "write_summary"


@pytest.fixture
def moves(monkeypatch):
    """What was charged (+) and given back (-)."""
    log = []

    async def spend(db, user_id, action, **kwargs):
        log.append(f"+{action}")

    async def refund(db, user_id, action, **kwargs):
        log.append(f"-{action}")

    monkeypatch.setattr(resumes, "spend_credits", spend)
    monkeypatch.setattr(resumes, "refund_credits", refund)
    return log


async def test_the_summary_is_charged_as_one(monkeypatch, moves):
    _writer(monkeypatch)
    res = await _post("/resumes/read-upload", _finding(None), MagicMock(), {}, parse=AsyncMock(return_value=dict(READ)))
    assert res.status_code == 200 and moves == ["+parse_resume", "+write_summary"]


async def test_without_the_credits_the_upload_goes_on_without_one(monkeypatch):
    write = _writer(monkeypatch)

    async def spend(db, user_id, action, **kwargs):
        if action == "write_summary":
            raise HTTPException(status_code=402, detail="Out of credits")

    monkeypatch.setattr(resumes, "spend_credits", spend)
    res = await _post("/resumes/read-upload", _finding(None), MagicMock(), {}, parse=AsyncMock(return_value=dict(READ)))
    assert res.status_code == 200 and res.json()["summary_written"] is False
    write.assert_not_called()


async def test_an_upload_that_fails_after_it_gives_both_back(monkeypatch, moves):
    _writer(monkeypatch)
    monkeypatch.setattr(resumes, "_claim_room_for_a_new_resume", AsyncMock(side_effect=RuntimeError("db")))
    await _post("/resumes/parse-upload", _finding(None), MagicMock(), {}, parse=AsyncMock(return_value=dict(READ)), raise_errors=False)
    assert moves == ["+parse_resume", "+write_summary", "-parse_resume", "-write_summary"]


@pytest.mark.parametrize("read", [
    {**READ, "summary": "My own words."},
    PARSED,     # nothing to write from
])
async def test_the_persons_own_is_kept_and_nothing_is_written_from_nothing(monkeypatch, read):
    write = _writer(monkeypatch)
    parsed = dict(read)
    assert await resumes._with_summary(AsyncMock(), USER, parsed) is False
    assert parsed == read
    write.assert_not_called()


@pytest.mark.parametrize("kwargs", [
    {"text": ""},
    {"problems": ["has a number that isn't on the résumé: 40"]},
    {"error": RuntimeError("model down")},
])
async def test_a_draft_that_fails_its_facts_or_a_failure_leaves_the_upload_as_read(monkeypatch, moves, kwargs):
    _writer(monkeypatch, **kwargs)
    parsed = dict(READ)
    assert await resumes._with_summary(AsyncMock(), USER, parsed) is False
    assert parsed == READ and moves == ["+write_summary", "-write_summary"]


async def test_wording_the_guide_would_polish_still_counts(monkeypatch):
    short = "Engineer in Python."
    problems = style_problems(short, summary_facts(READ))
    assert problems
    _writer(monkeypatch, text=short, problems=problems)
    assert await resumes._with_summary(AsyncMock(), USER, dict(READ)) is True


async def test_a_slow_writer_never_holds_the_upload(monkeypatch, moves):
    async def slow(*args, **kwargs):
        await asyncio.sleep(60)

    monkeypatch.setattr(resumes, "write_summary", slow)
    monkeypatch.setattr(resumes, "_SUMMARY_WAIT_S", 0.01)
    assert await resumes._with_summary(AsyncMock(), USER, dict(READ)) is False


async def test_an_objective_stays_beside_the_summary(monkeypatch):
    _writer(monkeypatch)
    parsed = {**READ, "objective": "Seeking a backend role."}
    assert await resumes._with_summary(AsyncMock(), USER, parsed) is True
    assert parsed["objective"] == "Seeking a backend role." and parsed["summary"] == TEXT
