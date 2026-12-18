"""Support requests (the user, 2026-12-09: "customer should be able to raise
requests if there are any queries or issues"). Against a real Postgres.

A customer raises a request and reads the reply in the app; only they see
their own; Admin sees every request, with the account's payments beside a
payment or credits request; the account's deletion takes them with it.
"""
import uuid
from pathlib import Path
from unittest.mock import patch

import pytest
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.core.rate_limit import limiter
from app.db.models import Payment, SupportRequest, utcnow
from app.db.session import get_db
from app.main import app
from tests.test_admin import admin_auth
from tests.test_billing import OTHER, call
from tests.test_resume_limit import USER

APP = Path(__file__).parents[1] / "app"


@pytest.fixture
async def Session(pg_uri):
    engine = create_async_engine(pg_uri)
    from app.db.session import Base
    async with engine.begin() as conn:
        await conn.run_sync(lambda c: Base.metadata.create_all(c, checkfirst=True))
        await conn.execute(text("TRUNCATE support_requests, duplicate_payments, invoices, invoice_counters, payments, subscriptions"))
    Session = async_sessionmaker(engine, expire_on_commit=False)

    async def real_db():
        async with Session() as s:
            yield s

    app.dependency_overrides[get_db] = real_db
    limiter.reset()
    yield Session
    app.dependency_overrides.pop(get_db, None)
    await engine.dispose()


async def raise_one(user=USER, category="payment", message="I paid but Premium did not show up.", **kw):
    return await call("POST", "/support", user, json={"category": category, "message": message, **kw})


async def test_a_customer_raises_a_request_and_sees_it(Session):
    r = await raise_one(page="/plans")
    assert r.status_code == 201, r.text
    body = r.json()
    assert (body["category"], body["status"], body["reply"], body["unread"]) == ("payment", "open", None, False)
    mine = (await call("GET", "/support")).json()
    assert [m["id"] for m in mine] == [body["id"]]
    async with Session() as s:
        row = (await s.execute(select(SupportRequest))).scalar_one()
    assert (row.user_id, row.page, row.email) == (USER, "/plans", "t@t.com")


@pytest.mark.parametrize("payload", [
    {"category": "payment", "message": "short"},
    {"category": "payment", "message": "   \n\n   "},
    {"category": "refund-me-now", "message": "A long enough message here."},
    {"category": "payment", "message": "x" * 4001},
    {"message": "A long enough message here."},
])
async def test_a_request_must_say_something_in_a_known_category(Session, payload):
    assert (await call("POST", "/support", json=payload)).status_code == 422


async def test_signed_out_no_request(Session):
    r = await call("POST", "/support", headers={"Accept": "application/json"}, json={"category": "other", "message": "A long enough message."})
    assert r.status_code in (401, 403)


async def test_only_the_customers_own_requests_are_listed(Session):
    await raise_one(OTHER, message="Someone else's question about credits.")
    mine = await raise_one()
    assert [m["id"] for m in (await call("GET", "/support")).json()] == [mine.json()["id"]]


async def test_too_many_waiting_requests_are_refused(Session):
    for i in range(5):
        assert (await raise_one(message=f"Question number {i} about credits.")).status_code == 201
    r = await raise_one(message="One more question about credits.")
    assert r.status_code == 429 and "waiting for a reply" in r.json()["detail"]


async def test_admin_replies_and_the_customer_reads_it(Session):
    rid = (await raise_one()).json()["id"]
    assert (await call("GET", "/admin/support-requests")).status_code == 403  # not for customers
    r = await call("PATCH", f"/admin/support-requests/{rid}", headers=admin_auth(),
                   json={"status": "answered", "reply": "Premium is on your account now."})
    assert r.status_code == 200, r.text
    assert (r.json()["status"], r.json()["reply"]) == ("answered", "Premium is on your account now.")
    [item] = (await call("GET", "/support")).json()
    assert (item["status"], item["reply"], item["unread"]) == ("answered", "Premium is on your account now.", True)
    assert (await call("POST", "/support/seen")).status_code == 204
    [item] = (await call("GET", "/support")).json()
    assert item["unread"] is False
    # A further reply is unread again.
    await call("PATCH", f"/admin/support-requests/{rid}", headers=admin_auth(),
               json={"status": "answered", "reply": "One more detail: the invoice is on the Account page."})
    [item] = (await call("GET", "/support")).json()
    assert item["unread"] is True


async def test_answered_needs_a_reply(Session):
    rid = (await raise_one()).json()["id"]
    r = await call("PATCH", f"/admin/support-requests/{rid}", headers=admin_auth(), json={"status": "answered"})
    assert r.status_code == 422
    r = await call("PATCH", f"/admin/support-requests/{rid}", headers=admin_auth(), json={"status": "closed"})
    assert r.status_code == 200 and r.json()["status"] == "closed"


async def test_admin_sees_the_accounts_payments_beside_a_payment_request(Session):
    async with Session() as s:
        s.add(Payment(user_id=USER, amount=60060, currency="INR", order_id="order_Support0001", status="created",
                      mode="test", created_at=utcnow()))
        await s.commit()
    await raise_one(category="payment")
    await raise_one(category="bug", message="The export button does nothing.")
    r = await call("GET", "/admin/support-requests", headers=admin_auth())
    assert r.status_code == 200
    by_category = {item["category"]: item for item in r.json()}
    assert [p["order_id"] for p in by_category["payment"]["payments"]] == ["order_Support0001"]
    assert by_category["bug"]["payments"] == [] and by_category["bug"]["account"] is None


async def test_open_requests_come_first_for_admin(Session):
    first = (await raise_one(message="First question about credits.")).json()["id"]
    await call("PATCH", f"/admin/support-requests/{first}", headers=admin_auth(), json={"status": "closed"})
    second = (await raise_one(message="Second question about credits.")).json()["id"]
    ids = [item["id"] for item in (await call("GET", "/admin/support-requests", headers=admin_auth())).json()]
    assert ids == [second, first]


def test_account_deletion_deletes_support_requests():
    me = (APP / "routers/me.py").read_text(encoding="utf-8")
    assert "SupportRequest," in me


# ── reopening (the user, 2026-12-18: "a user can be able to reopen it with a
#    reason; currently if closed, user had to raise a new request") ─────────

async def _answer(rid, reply, status="answered"):
    r = await call("PATCH", f"/admin/support-requests/{rid}", headers=admin_auth(), json={"status": status, "reply": reply})
    assert r.status_code == 200, r.text
    return r.json()


async def test_a_customer_reopens_a_closed_request_with_a_reason(Session):
    rid = (await raise_one()).json()["id"]
    await _answer(rid, "Premium is on your account now.", status="closed")
    r = await call("POST", f"/support/{rid}/reopen", json={"reason": "Premium still does not show on my account."})
    assert r.status_code == 200, r.text
    body = r.json()
    assert (body["status"], body["reply"], body["replied_at"], body["unread"]) == ("open", None, None, False)
    assert [(e["by"], e["text"]) for e in body["thread"]] == [
        ("support", "Premium is on your account now."),
        ("customer", "Premium still does not show on my account."),
    ]
    # Admin sees the same thread, and has to write a new reply to answer it.
    [item] = (await call("GET", "/admin/support-requests", headers=admin_auth())).json()
    assert (item["status"], len(item["thread"])) == ("open", 2)
    r = await call("PATCH", f"/admin/support-requests/{rid}", headers=admin_auth(), json={"status": "answered"})
    assert r.status_code == 422
    await _answer(rid, "Fixed: sign out and in again.")
    [item] = (await call("GET", "/support")).json()
    assert (item["status"], item["reply"], item["unread"], len(item["thread"])) == (
        "answered", "Fixed: sign out and in again.", True, 2,
    )


async def test_an_answered_request_can_be_reopened_too(Session):
    rid = (await raise_one()).json()["id"]
    await _answer(rid, "Premium is on your account now.")
    r = await call("POST", f"/support/{rid}/reopen", json={"reason": "That did not help, it still says Free."})
    assert r.status_code == 200 and r.json()["status"] == "open"


async def test_a_request_closed_without_a_reply_keeps_only_the_reason(Session):
    rid = (await raise_one()).json()["id"]
    await call("PATCH", f"/admin/support-requests/{rid}", headers=admin_auth(), json={"status": "closed"})
    r = await call("POST", f"/support/{rid}/reopen", json={"reason": "Closed before anyone replied."})
    assert [e["by"] for e in r.json()["thread"]] == ["customer"]


async def test_an_open_request_is_not_reopened(Session):
    rid = (await raise_one()).json()["id"]
    r = await call("POST", f"/support/{rid}/reopen", json={"reason": "Still waiting for anything at all."})
    assert r.status_code == 409


@pytest.mark.parametrize("reason", ["short", "   \n   ", "x" * 4001])
async def test_reopening_needs_a_reason(Session, reason):
    rid = (await raise_one()).json()["id"]
    await _answer(rid, "Done.", status="closed")
    assert (await call("POST", f"/support/{rid}/reopen", json={"reason": reason})).status_code == 422
    assert (await call("POST", f"/support/{rid}/reopen", json={})).status_code == 422


async def test_another_accounts_request_cannot_be_reopened(Session):
    rid = (await raise_one(OTHER, message="Someone else's question about credits.")).json()["id"]
    await _answer(rid, "Done.", status="closed")
    r = await call("POST", f"/support/{rid}/reopen", json={"reason": "Trying to reopen someone else's."})
    assert r.status_code == 404
    async with Session() as s:
        row = await s.get(SupportRequest, uuid.UUID(rid))
    assert (row.status, row.thread) == ("closed", [])


async def test_reopening_counts_toward_the_waiting_limit(Session):
    closed = (await raise_one(message="An older question about credits.")).json()["id"]
    await _answer(closed, "Done.", status="closed")
    for i in range(5):
        assert (await raise_one(message=f"Question number {i} about credits.")).status_code == 201
    r = await call("POST", f"/support/{closed}/reopen", json={"reason": "This one is not settled either."})
    assert r.status_code == 429


async def test_a_request_is_reopened_at_most_ten_times(Session):
    rid = (await raise_one()).json()["id"]
    for i in range(10):
        await _answer(rid, f"Reply {i}.", status="closed")
        limiter.reset()
        r = await call("POST", f"/support/{rid}/reopen", json={"reason": f"Not settled, round {i}."})
        assert r.status_code == 200, r.text
    await _answer(rid, "Reply 10.", status="closed")
    limiter.reset()
    r = await call("POST", f"/support/{rid}/reopen", json={"reason": "Not settled, one more time."})
    assert r.status_code == 409 and "new request" in r.json()["detail"]


async def test_two_tabs_reopening_at_once_add_one_reason(Session):
    """Write skew: both tabs saw it closed, both added their reason."""
    import asyncio
    from app.routers import support as support_router
    from tests.test_repeated_requests_at_once import held_until_all_arrive

    rid = (await raise_one()).json()["id"]
    await _answer(rid, "Done.", status="closed")
    with held_until_all_arrive(support_router, "_locked", 2):
        replies = await asyncio.gather(*[
            call("POST", f"/support/{rid}/reopen", json={"reason": f"Not settled, from tab {i}."}) for i in range(2)
        ])
    assert sorted(r.status_code for r in replies) == [200, 409], [r.text for r in replies]
    async with Session() as s:
        row = await s.get(SupportRequest, uuid.UUID(rid))
    assert [e["by"] for e in row.thread] == ["support", "customer"]


async def test_a_reply_sent_while_the_customer_reopens_is_not_lost(Session):
    """Lost update: the reopening read the old reply, Admin wrote a new one,
    and the reopening then cleared it."""
    import asyncio
    from app.routers import support as support_router
    from tests.test_repeated_requests_at_once import held_until_all_arrive

    rid = (await raise_one()).json()["id"]
    await _answer(rid, "First reply.")
    real_check = support_router._check_waiting

    async def slow_check(*args):  # only the reopening calls it: it writes last
        await asyncio.sleep(0.3)
        return await real_check(*args)

    with held_until_all_arrive(support_router, "_locked", 2), patch.object(support_router, "_check_waiting", slow_check):
        await asyncio.gather(
            call("POST", f"/support/{rid}/reopen", json={"reason": "The first reply did not help."}),
            call("PATCH", f"/admin/support-requests/{rid}", headers=admin_auth(),
                 json={"status": "answered", "reply": "Second reply."}),
        )
    async with Session() as s:
        row = await s.get(SupportRequest, uuid.UUID(rid))
    said = [e["text"] for e in row.thread] + ([row.reply] if row.reply else [])
    assert "Second reply." in said, said
