"""Coupons (the user, 2026-12-11): the admin makes a coupon with a name, a
code and a percentage or flat discount, can edit, switch off or delete it,
and sees who used it and how many; customers enter the code at checkout.
Against a real Postgres, through the same checkout paths as
tests/test_billing.

The discount comes off the Rs 499 base before the processing fee and GST;
something is always left to pay; the browser only names the code, the
server works the price out; limits are expiry, total uses and once per
account.
"""
import asyncio
import uuid
from datetime import date, datetime, timedelta, timezone

import pytest
from sqlalchemy import select, text, update

from app.core import coupons, invoicing
from app.core.credits import PREMIUM_INR_BASE_PAISE, PREMIUM_INR_PAISE, inr_breakdown
from app.db.models import Coupon, Invoice, Payment, utcnow
from tests.test_admin import admin_auth
from tests.test_billing import OTHER, Session, call, is_premium, payment, rp, sub, verify  # noqa: F401 (fixtures)
from tests.test_resume_limit import USER

THIRD = uuid.UUID("00000000-0000-0000-0000-0000000000c3")


@pytest.fixture
async def S(Session):
    async with Session() as s:
        await s.execute(text("TRUNCATE coupons"))
        await s.commit()
    return Session


async def make(**fields):
    body = {"name": "Launch offer", "code": "LAUNCH20", "discount_type": "percent", "discount_value": 20, **fields}
    r = await call("POST", "/admin/coupons", headers=admin_auth(), json=body)
    assert r.status_code == 201, r.text
    return r.json()


async def quote(code, user=USER):
    return await call("POST", "/billing/coupon", user, json={"code": code})


async def order_with(code, user=USER):
    return await call("POST", "/billing/orders", user, json={"coupon_code": code})


async def pay_order(rp, r, user=USER):
    assert r.status_code == 201, r.text
    body = r.json()
    pid = rp.pay(body["order_id"], amount=body["amount"])
    res = await verify(body["order_id"], pid, user=user)
    assert res.json()["status"] == "paid", res.text
    return body["order_id"], pid


def twenty_percent():
    off = (PREMIUM_INR_BASE_PAISE * 20 + 50) // 100
    return off, inr_breakdown(PREMIUM_INR_BASE_PAISE - off)


# ── the price ────────────────────────────────────────────────────────────────

async def test_a_coupon_comes_off_the_base_before_the_fee_and_gst(S, rp):
    await make()
    off, price = twenty_percent()
    r = await quote("launch20")
    assert r.status_code == 200, r.text
    q = r.json()
    assert q["code"] == "LAUNCH20" and q["list_base"] == PREMIUM_INR_BASE_PAISE and q["discount"] == off == 9980
    assert (q["base"], q["fee"], q["gst"], q["total"]) == (price["base"], price["fee"], price["gst"], price["total"])
    assert q["base"] + q["fee"] + q["gst"] == q["total"] < PREMIUM_INR_PAISE


async def test_the_order_is_made_for_the_discounted_price_and_premium_follows_the_payment(S, rp):
    c = await make()
    _, price = twenty_percent()
    r = await order_with(" launch20 ")
    assert r.json()["amount"] == price["total"] and r.json()["coupon_code"] == "LAUNCH20"
    oid, _ = await pay_order(rp, r)
    row = await payment(S, oid)
    assert (row.amount, row.coupon_id, row.coupon_code, row.discount) == (price["total"], uuid.UUID(c["id"]), "LAUNCH20", 9980)
    assert is_premium(await sub(S))


async def test_the_full_price_paid_on_a_discounted_order_adds_nothing(S, rp):
    """The payment must match the order's own amount, as for any order."""
    await make()
    r = await order_with("LAUNCH20")
    pid = rp.pay(r.json()["order_id"], amount=PREMIUM_INR_PAISE)
    await verify(r.json()["order_id"], pid)
    assert not is_premium(await sub(S))


async def test_a_flat_coupon_takes_its_amount_off(S, rp):
    await make(code="FLAT100", discount_type="flat", discount_value=10_000)
    q = (await quote("FLAT100")).json()
    assert q["discount"] == 10_000 and q["total"] == inr_breakdown(PREMIUM_INR_BASE_PAISE - 10_000)["total"]


@pytest.mark.parametrize("kind,value", [("percent", 100), ("percent", 0), ("flat", PREMIUM_INR_BASE_PAISE),
                                        ("flat", PREMIUM_INR_BASE_PAISE - 99)])
async def test_a_coupon_can_never_make_premium_free(S, rp, kind, value):
    r = await call("POST", "/admin/coupons", headers=admin_auth(),
                   json={"name": "x", "code": "FREE", "discount_type": kind, "discount_value": value})
    assert r.status_code == 422


async def test_the_largest_discounts_still_leave_something_to_pay(S, rp):
    await make(code="P99", discount_value=99)
    await make(code="F498", discount_type="flat", discount_value=PREMIUM_INR_BASE_PAISE - 100)
    for code in ("P99", "F498"):
        q = (await quote(code)).json()
        assert q["base"] >= coupons.MIN_BASE_PAISE and q["total"] >= 100


async def test_an_order_without_a_coupon_is_unchanged(S, rp):
    r = await call("POST", "/billing/orders")
    assert r.json()["amount"] == PREMIUM_INR_PAISE and r.json()["discount"] == 0
    row = await payment(S, r.json()["order_id"])
    assert (row.coupon_id, row.coupon_code, row.discount) == (None, None, 0)


# ── what stops a coupon ──────────────────────────────────────────────────────

async def test_unknown_and_switched_off_codes_read_the_same(S, rp):
    c = await make()
    assert (await quote("NOPE123")).json()["detail"] == coupons.NOT_VALID
    assert (await quote("!")).json()["detail"] == coupons.NOT_VALID
    await call("PATCH", f"/admin/coupons/{c['id']}", headers=admin_auth(), json={"active": False})
    r = await quote("LAUNCH20")
    assert r.status_code == 422 and r.json()["detail"] == coupons.NOT_VALID
    assert (await order_with("LAUNCH20")).status_code == 422


async def test_an_expired_coupon_stops_after_its_last_day(S, rp):
    # The last day is a day in India, so "today" is India's date, not the
    # test machine's: CI runs on UTC, which is still yesterday there from
    # 18:30 UTC, and a coupon for the machine's today has already ended.
    today = datetime.now(coupons.IST).date()
    assert coupons.expires_on(coupons.expires_at_for(today)) == today
    await make(code="TODAY", expires_on=today.isoformat())
    await make(code="PAST", expires_on=(today - timedelta(days=2)).isoformat())
    assert (await quote("TODAY")).status_code == 200
    r = await quote("PAST")
    assert r.status_code == 422 and r.json()["detail"] == coupons.EXPIRED


def test_a_coupon_ends_at_midnight_india_time_whatever_the_clock_says():
    c = Coupon(expires_at=coupons.expires_at_for(date(2026, 12, 11)))
    ist = coupons.IST
    assert not coupons.is_expired(c, datetime(2026, 12, 11, 23, 59, 59, tzinfo=ist))
    assert coupons.is_expired(c, datetime(2026, 12, 12, 0, 0, tzinfo=ist))
    # 19:54 UTC on the 11th is already the 12th in India: ended.
    assert coupons.is_expired(c, datetime(2026, 12, 11, 19, 54, tzinfo=timezone.utc))


async def test_once_per_account(S, rp):
    await make()
    await pay_order(rp, await order_with("LAUNCH20"))
    r = await quote("LAUNCH20")
    assert r.status_code == 422 and r.json()["detail"] == coupons.ALREADY_USED
    assert (await order_with("LAUNCH20")).status_code == 422
    assert (await quote("LAUNCH20", OTHER)).status_code == 200  # someone else still can


async def test_more_than_once_when_the_admin_allows_it(S, rp):
    await make(once_per_account=False)
    await pay_order(rp, await order_with("LAUNCH20"))
    await pay_order(rp, await order_with("LAUNCH20"))
    assert len((await call("GET", "/admin/coupons", headers=admin_auth())).json()) == 1
    assert (await call("GET", "/admin/coupons", headers=admin_auth())).json()[0]["used"] == 2


async def test_max_uses_counts_payments_and_holds_a_place_for_someone_paying(S, rp):
    await make(max_uses=2)
    await pay_order(rp, await order_with("LAUNCH20"))  # one used
    assert (await order_with("LAUNCH20", OTHER)).status_code == 201  # OTHER at the bank's page
    r = await quote("LAUNCH20", THIRD)
    assert r.status_code == 422 and r.json()["detail"] == coupons.USED_UP
    # OTHER retrying their own checkout isn't blocked by their own open order.
    assert (await order_with("LAUNCH20", OTHER)).status_code == 201


async def test_a_hold_lapses_when_nobody_pays(S, rp):
    await make(max_uses=1)
    r = await order_with("LAUNCH20", OTHER)
    assert (await quote("LAUNCH20", THIRD)).status_code == 422
    async with S() as s:
        await s.execute(update(Payment).where(Payment.order_id == r.json()["order_id"])
                        .values(created_at=Payment.created_at - coupons.HOLD - timedelta(minutes=1)))
        await s.commit()
    assert (await quote("LAUNCH20", THIRD)).status_code == 200


async def test_two_checkouts_at_once_cannot_both_take_the_last_place(S, rp, monkeypatch):
    """Razorpay takes a moment to make an order: both checkouts are inside
    create_order together, and only the coupon's row lock keeps the
    second from passing the check before the first is saved."""
    from app.services import razorpay
    made = rp.create_order

    async def slow_order(*args, **kwargs):
        await asyncio.sleep(0.3)
        return await made(*args, **kwargs)

    monkeypatch.setattr(razorpay, "create_order", slow_order)
    await make(max_uses=1)
    results = await asyncio.gather(order_with("LAUNCH20", OTHER), order_with("LAUNCH20", THIRD))
    assert sorted(r.status_code for r in results) == [201, 422]


async def test_a_payment_that_comes_through_is_granted_even_if_the_coupon_changed(S, rp):
    """The customer paid the price the order was made for."""
    c = await make()
    r = await order_with("LAUNCH20")
    await call("DELETE", f"/admin/coupons/{c['id']}", headers=admin_auth())
    await pay_order(rp, r)
    assert is_premium(await sub(S))


# ── the invoice ──────────────────────────────────────────────────────────────

async def test_the_invoice_shows_the_list_price_and_the_discount(S, rp):
    await make()
    off, price = twenty_percent()
    oid, _ = await pay_order(rp, await order_with("LAUNCH20"))
    async with S() as s:
        inv = (await s.execute(select(Invoice).where(Invoice.kind == "invoice"))).scalar_one()
    assert (inv.discount, inv.coupon_code, inv.base, inv.total) == (off, "LAUNCH20", price["base"], price["total"])
    assert inv.base + inv.fee == inv.taxable and inv.taxable + inv.cgst + inv.sgst + inv.igst == inv.total
    html = invoicing.render_html(inv, await payment(S, oid))
    assert "499.00" in html and "Less: discount (coupon LAUNCH20)" in html and "-99.80" in html
    assert invoicing.money(price["total"]) in html


async def test_a_refund_of_a_discounted_payment_credits_what_was_paid(S, rp):
    from tests.test_billing import hook
    await make()
    oid, pid = await pay_order(rp, await order_with("LAUNCH20"))
    row = await payment(S, oid)
    await hook("refund.processed", {"id": pid, "order_id": oid, "amount": row.amount, "currency": "INR",
                                    "amount_refunded": row.amount, "status": "refunded"})
    async with S() as s:
        note = (await s.execute(select(Invoice).where(Invoice.kind == "credit_note"))).scalar_one()
    assert note.total == row.amount and note.discount == 0


def test_the_invoice_without_a_coupon_has_no_discount_line():
    pay = Payment(order_id="order_X", payment_id="pay_X", amount=PREMIUM_INR_PAISE, currency="INR")
    inv = Invoice(kind="invoice", number="KX/26-27/00009", issued_at=utcnow(),
                  customer_name="A", customer_email="a@b.c", supply_state_code="37",
                  description=invoicing.DESCRIPTION, sac=None, currency="INR", discount=0,
                  **invoicing.tax_lines(PREMIUM_INR_PAISE, "37"))
    assert "Less: discount" not in invoicing.render_html(inv, pay)


# ── the admin's controls ─────────────────────────────────────────────────────

async def test_only_the_admin_can_see_or_change_coupons(S, rp):
    c = await make()
    for method, path in (("GET", "/admin/coupons"), ("POST", "/admin/coupons"),
                         ("PATCH", f"/admin/coupons/{c['id']}"), ("DELETE", f"/admin/coupons/{c['id']}"),
                         ("GET", f"/admin/coupons/{c['id']}/uses")):
        assert (await call(method, path, json={} if method in ("POST", "PATCH") else None)).status_code == 403


async def test_codes_are_stored_in_capitals_and_never_twice(S, rp):
    c = await make(code="  diwali-25 ")
    assert c["code"] == "DIWALI-25"
    r = await call("POST", "/admin/coupons", headers=admin_auth(),
                   json={"name": "Other", "code": "Diwali-25", "discount_type": "percent", "discount_value": 5})
    assert r.status_code == 409
    other = await make(code="OTHER10")
    r = await call("PATCH", f"/admin/coupons/{other['id']}", headers=admin_auth(), json={"code": "diwali-25"})
    assert r.status_code == 409
    r = await call("POST", "/admin/coupons", headers=admin_auth(),
                   json={"name": "x", "code": "a b", "discount_type": "percent", "discount_value": 5})
    assert r.status_code == 422  # "AB" is too short


async def test_the_admin_edits_every_setting(S, rp):
    c = await make(max_uses=5, expires_on=date.today().isoformat())
    r = await call("PATCH", f"/admin/coupons/{c['id']}", headers=admin_auth(), json={
        "name": "Renamed", "code": "NEW15", "discount_type": "flat", "discount_value": 5_000,
        "max_uses": None, "expires_on": None, "once_per_account": False, "active": True,
    })
    assert r.status_code == 200, r.text
    e = r.json()
    assert (e["name"], e["code"], e["discount_type"], e["discount_value"], e["max_uses"], e["expires_on"],
            e["once_per_account"], e["discount"]) == ("Renamed", "NEW15", "flat", 5_000, None, None, False, 5_000)
    assert (await quote("LAUNCH20")).status_code == 422
    assert (await quote("NEW15")).json()["discount"] == 5_000
    bad = await call("PATCH", f"/admin/coupons/{c['id']}", headers=admin_auth(), json={"discount_value": 60_000})
    assert bad.status_code == 422
    assert (await call("PATCH", f"/admin/coupons/{c['id']}", headers=admin_auth(), json={"name": None})).status_code == 422


async def test_the_admin_sees_who_used_it_and_how_many(S, rp):
    c = await make()
    await pay_order(rp, await order_with("LAUNCH20"))
    await order_with("LAUNCH20", OTHER)  # not paid: not a use
    [listed] = (await call("GET", "/admin/coupons", headers=admin_auth())).json()
    assert (listed["used"], listed["refunded"], listed["name"]) == (1, 0, "Launch offer")
    uses = (await call("GET", f"/admin/coupons/{c['id']}/uses", headers=admin_auth())).json()
    assert len(uses) == 1
    assert uses[0]["user_id"] == str(USER) and uses[0]["discount"] == 9980 and uses[0]["paid_at"]


async def test_deleting_a_coupon_stops_the_code_and_keeps_the_payments(S, rp):
    c = await make()
    oid, _ = await pay_order(rp, await order_with("LAUNCH20"))
    assert (await call("DELETE", f"/admin/coupons/{c['id']}", headers=admin_auth())).status_code == 204
    assert (await call("GET", "/admin/coupons", headers=admin_auth())).json() == []
    assert (await quote("LAUNCH20", OTHER)).json()["detail"] == coupons.NOT_VALID
    row = await payment(S, oid)
    assert (row.coupon_code, row.discount) == ("LAUNCH20", 9980)
    assert (await call("DELETE", f"/admin/coupons/{c['id']}", headers=admin_auth())).status_code == 404


async def test_quoting_is_limited_so_codes_cannot_be_guessed(S, rp):
    codes = [(await quote(f"GUESS{i:03d}")).status_code for i in range(12)]
    assert 429 in codes


def test_coupons_never_grant_premium_themselves():
    """Premium is still added only by core/billing (test_billing's guard):
    the coupon code never touches a subscription."""
    from pathlib import Path
    app = Path(__file__).parents[1] / "app"
    for name in ("core/coupons.py", "routers/admin_coupons.py"):
        src = (app / name).read_text(encoding="utf-8")
        assert "Subscription" not in src and "grant_premium" not in src, name
