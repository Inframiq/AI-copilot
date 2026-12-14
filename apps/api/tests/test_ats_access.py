"""What the ATS Checker costs and who sees the report (the user, 2026-12-14):
the score is everyone's, the report is Premium's, a check costs credits on
every plan. services/ats_access.py, on both routes."""
import json
import time
import uuid
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select

from app.core.credits import CREDIT_COSTS, PLAN_CREDITS
from app.core.rate_limit import limiter
from app.db.models import Resume, Subscription
from app.db.session import get_db
from app.main import app
from app.services import ats_access
from tests.test_ats_check_route import CONTENT, RESUME_ID
from tests.test_ats_upload_check import GOOD, PLAIN
from tests.test_jd_and_tailor_endpoints import TEST_USER_ID, make_auth_header, make_mock_db

COST = CREDIT_COSTS["ats_check"]
FREE = PLAN_CREDITS["free"]
UID = uuid.UUID(TEST_USER_ID)
# A fault with a line of the résumé in it, and one without.
FAULTY = GOOD.replace("Jun 2022 – Present", "").replace("Summary\n", "My Story\n")


@pytest.fixture(autouse=True)
def _limits_left_as_found():
    yield
    limiter.reset()


def _resume(content=CONTENT):
    return Resume(
        id=RESUME_ID, user_id=UID, title="R", content=content, template_id="ats_clean", line_spacing=1.15,
        paragraph_spacing=12, font_choice="sans", accent_color=None, heading_size_delta=0, body_size_delta=0,
        page_size="A4",
    )


async def _call(path, **kwargs):
    limiter.reset()  # several checks a test; the limit has its own tests
    override, session = make_mock_db()
    row = MagicMock()
    row.scalar_one_or_none.return_value = kwargs.pop("resume", None) or _resume()
    session.execute = AsyncMock(return_value=row)
    app.dependency_overrides[get_db] = override
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
            return await c.post(path, headers=kwargs.pop("headers", make_auth_header()), **kwargs)
    finally:
        app.dependency_overrides.pop(get_db, None)


async def upload(receipt=None, data=b"%PDF-1.4 x", text=FAULTY, name="Asha-Rao-Resume.pdf"):
    with patch("app.routers.resumes.sandbox.read_pdf_with_layout", return_value=(text, [], PLAIN)):
        return await _call(
            "/resumes/ats-check-upload", files={"file": (name, data, "application/pdf")},
            data={"receipt": receipt} if receipt else {},
        )


async def saved(receipt=None, resume=None):
    return await _call(
        f"/resumes/{RESUME_ID}/ats-score", json={"receipt": receipt} if receipt else {}, resume=resume,
    )


BOTH = pytest.mark.parametrize("check", [upload, saved])


@BOTH
async def test_free_gets_the_score_and_none_of_the_detail(check, ledger):
    ledger.premium.add(UID)
    full = (await check()).json()
    ledger.premium.clear()
    r = await check()
    assert r.status_code == 200, r.text
    locked = r.json()
    assert (full["locked"], locked["locked"]) == (False, True)
    for same in ("score", "areas", "counts"):
        assert locked["report"][same] == full["report"][same]
    assert locked["page_count"] == full["page_count"]
    assert locked["report"]["checks"] == [] and locked["text"] == ""
    assert locked["report"]["tips"] == []
    # Not anywhere else in the answer either.
    said = [f[k] for c in full["report"]["checks"] for f in c["findings"] for k in ("message", "quote") if f.get(k)]
    assert said and full["text"]
    for words in said + [c["label"] for c in full["report"]["checks"]]:
        assert words not in r.text and json.dumps(words)[1:-1] not in r.text


@BOTH
async def test_the_counts_are_the_reports_own(check, ledger):
    ledger.premium.add(UID)
    report = (await check()).json()["report"]
    levels = [f["level"] for c in report["checks"] for f in c["findings"]]
    assert report["counts"] == {
        "first": levels.count("error"), "next": levels.count("warning"),
        "passed": sum(c["status"] == "pass" for c in report["checks"]),
    }


@BOTH
@pytest.mark.parametrize("premium", [False, True])
async def test_every_plan_pays_once_per_check(check, premium, ledger):
    if premium:
        ledger.premium.add(UID)
    await check()
    assert ledger.spent == ["ats_check"] and ledger.balance(UID) == FREE - COST
    await check()
    assert ledger.balance(UID) == FREE - 2 * COST


@BOTH
async def test_out_of_credits_gets_no_score(check, ledger):
    ledger.set(UID, COST - 1)
    r = await check()
    assert r.status_code == 402
    assert r.json()["detail"] == f"Out of credits: An ATS check costs {COST} credits and you have {COST - 1}."
    assert ledger.balance(UID) == COST - 1


@BOTH
async def test_a_locked_check_opens_after_upgrading_without_paying_again(check, ledger):
    receipt = (await check()).json()["receipt"]
    ledger.premium.add(UID)
    r = await check(receipt)
    assert r.status_code == 200, r.text
    assert r.json()["locked"] is False and r.json()["report"]["checks"] and r.json()["text"]
    assert ledger.spent == ["ats_check"]


@BOTH
async def test_a_receipt_opens_nothing_for_an_account_still_on_free(check, ledger):
    receipt = (await check()).json()["receipt"]
    again = (await check(receipt)).json()
    assert again["locked"] is True and again["report"]["checks"] == [] and again["text"] == ""


async def test_a_receipt_is_for_one_account_one_file_and_one_day(ledger):
    receipt = (await upload()).json()["receipt"]
    checked = ats_access.fingerprint(b"%PDF-1.4 x", "Asha-Rao-Resume.pdf")
    expires, signature = receipt.split(".")
    other_account = ats_access.make_receipt(uuid.uuid4(), checked)
    with patch.object(ats_access.time, "time", return_value=time.time() - 2 * ats_access.RECEIPT_SECONDS):
        old = ats_access.make_receipt(UID, checked)
    tampered = [f"{int(expires) + 1}.{signature}", f"{expires}.", "x", "1.é", f"٣.{signature}", signature]
    for bad in (other_account, old, *tampered):
        r = await upload(bad)
        assert (r.status_code, r.json()["detail"]) == (409, ats_access.RECEIPT_REFUSED), bad
    assert (await upload(receipt, data=b"%PDF-1.4 another")).status_code == 409
    assert (await upload(receipt, name="another.pdf")).status_code == 409
    # Refused, never charged for instead.
    assert ledger.spent == ["ats_check"]


async def test_an_edited_resume_is_a_new_check(ledger):
    receipt = (await saved()).json()["receipt"]
    assert (await saved(receipt, _resume({**CONTENT, "skills": ["Python"]}))).status_code == 409
    assert ledger.spent == ["ats_check"]


async def test_the_studio_scores_what_is_on_screen(ledger):
    ledger.premium.add(UID)
    as_saved = (await saved()).json()
    changed = {"content": {**CONTENT, "contact": {"name": "Jane Doe"}}, "template_id": "ats_modern", "page_size": "Letter"}
    r = await _call(f"/resumes/{RESUME_ID}/ats-score", json=changed)
    assert r.status_code == 200, r.text
    assert r.json()["report"]["score"] < as_saved["report"]["score"]
    assert ledger.balance(UID) == FREE - 2 * COST
    assert (await _call(f"/resumes/{RESUME_ID}/ats-score", json={"template_id": "nope"})).status_code == 422


async def test_a_scan_is_free_and_says_what_is_wrong(ledger):
    r = await upload(text="")
    assert r.status_code == 200, r.text
    assert r.json()["locked"] is False
    assert r.json()["report"]["checks"][0]["findings"][0]["id"] == "no-text"
    assert ledger.spent == []


async def test_a_file_that_is_refused_costs_nothing(ledger):
    assert (await upload(data=b"not a pdf")).status_code == 400
    assert ledger.spent == []


async def test_the_saved_check_needs_its_owner(ledger):
    missing = MagicMock()
    missing.scalar_one_or_none.return_value = None
    override, session = make_mock_db()
    session.execute = AsyncMock(return_value=missing)
    app.dependency_overrides[get_db] = override
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
            assert (await c.post(f"/resumes/{RESUME_ID}/ats-score", headers=make_auth_header())).status_code == 404
            assert (await c.post(f"/resumes/{RESUME_ID}/ats-score")).status_code in (401, 403)
    finally:
        app.dependency_overrides.pop(get_db, None)
    assert ledger.spent == []


async def test_on_a_real_database_only_running_premium_opens_it(pg_session, monkeypatch):
    """With the real credits code: the charge is kept, a receipt takes none,
    and Premium that isn't running opens nothing."""
    from app.core import credits

    monkeypatch.setattr(ats_access, "spend_credits", credits.spend_credits)
    monkeypatch.setattr(ats_access, "resolve_subscription", credits.resolve_subscription)
    user = uuid.uuid4()
    result = {"text": "t", "page_count": 1, "report": {"score": 80, "areas": [], "counts": {}, "checks": [
        {"key": "dates", "findings": [{"id": "date-missing", "level": "error", "message": "m"}]},
    ]}}

    async def deliver(receipt=None):
        async with pg_session() as s:
            return await ats_access.deliver(lambda: False, s, user, "a@example.com", "file", result, receipt)

    async def change(**values):
        async with pg_session() as s:
            sub = (await s.execute(select(Subscription).where(Subscription.user_id == user))).scalar_one()
            for k, v in values.items():
                setattr(sub, k, v)
            await s.commit()

    async def balance():
        async with pg_session() as s:
            return (await s.execute(select(Subscription.credits_remaining).where(Subscription.user_id == user))).scalar_one()

    first = await deliver()
    assert first["locked"] and await balance() == FREE - COST
    await change(plan="premium", status=credits.PAUSED)
    assert (await deliver(first["receipt"]))["locked"]
    await change(status="active")
    assert (await deliver(first["receipt"]))["locked"] is False
    assert await balance() == FREE - COST


@pytest.mark.parametrize("leaves", [True, False])
@pytest.mark.parametrize("path", ["/resumes/ats-check-upload", f"/resumes/{RESUME_ID}/ats-score"])
def test_a_cancelled_check_costs_nothing(path, leaves, ledger):
    """Over a real server and a real connection closed half way, as the X on
    the page closes it: whether the app hears of that through its middleware
    is the whole question, and a test client can't answer it."""
    import socket
    import threading

    import uvicorn

    limiter.reset()
    started, finish, answered = threading.Event(), threading.Event(), threading.Event()

    def slow(*_):
        started.set()
        assert finish.wait(20)
        return FAULTY, [], PLAIN

    async def slow_export(*_):
        import asyncio
        await asyncio.to_thread(slow)
        return FAULTY, [], 1

    real = ats_access.deliver

    async def deliver(*args):
        try:
            return await real(*args)
        finally:
            answered.set()

    override, session = make_mock_db()
    row = MagicMock()
    row.scalar_one_or_none.return_value = _resume()
    session.execute = AsyncMock(return_value=row)
    app.dependency_overrides[get_db] = override
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_level="error", lifespan="off"))
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    try:
        for _ in range(200):
            if server.started:
                break
            time.sleep(0.05)
        if "upload" in path:
            kind = "multipart/form-data; boundary=x"
            body = (b'--x\r\nContent-Disposition: form-data; name="file"; filename="a.pdf"\r\n'
                    b"Content-Type: application/pdf\r\n\r\n%PDF-1.4 x\r\n--x--\r\n")
        else:
            kind, body = "application/json", b"{}"
        head = (f"POST {path} HTTP/1.1\r\nHost: t\r\nContent-Type: {kind}\r\nContent-Length: {len(body)}\r\n"
                f"Authorization: {make_auth_header()['Authorization']}\r\n\r\n").encode()
        with patch("app.routers.resumes.sandbox.read_pdf_with_layout", slow), \
             patch("app.routers.resumes._check_export", slow_export), \
             patch.object(ats_access, "deliver", deliver):
            page = socket.create_connection(("127.0.0.1", port))
            page.sendall(head + body)
            assert started.wait(20)
            if leaves:
                page.close()
                time.sleep(0.3)
            finish.set()
            assert answered.wait(20)
            if not leaves:
                assert page.recv(100).startswith(b"HTTP/1.1 200")
                page.close()
    finally:
        finish.set()
        server.should_exit = True
        thread.join(10)
        app.dependency_overrides.pop(get_db, None)
    assert ledger.spent == ([] if leaves else ["ats_check"])
