"""Payments in US dollars and the buyer's state (the user, 2026-12-18).

Location picks the currency, never a toggle: the web app signs the country
Vercel saw (apps/web/app/price-region) and only a good, fresh signature
counts. India, no token, a forged one, or dollars not switched on (with
the LUT's ARN) all mean rupees. Nobody in India pays in dollars: a dollar
payment from a card issued in India is never captured and adds nothing;
one Razorpay captured anyway waits on Admin for a refund. Dollar payments
get export invoices, zero-rated under the LUT. A rupee buyer's state
decides CGST + SGST (Andhra Pradesh) or IGST (anywhere else).

Against a real Postgres, through the same checkout paths as
tests/test_billing.
"""
import hashlib
import hmac
import re
import time
from datetime import date, datetime, timedelta, timezone

import pytest
from sqlalchemy import select, text

from app.core import coupons, invoicing, region
from app.core.config import settings
from app.core.credits import PREMIUM_INR_PAISE, PREMIUM_USD_CENTS
from app.db.models import DuplicatePayment, Invoice, Payment

from tests.test_admin import admin_auth
from tests.test_billing import Session, call, hook, is_premium, payment, rp, sub, verify  # noqa: F401 (fixtures)
from tests.test_resume_limit import USER

SECRET = "test_region_secret_789"  # pragma: allowlist secret (made up, tests only)
ARN = "AD370326012345X"
LUT_END = region.today_ist() + timedelta(days=200)


def token(country, secret=SECRET, ahead=600, now=None):
    expires = int((now or time.time()) + ahead)
    body = f"{country}.{expires}"
    return f"{body}.{hmac.new(secret.encode(), body.encode(), hashlib.sha256).hexdigest()}"


@pytest.fixture
def usd_on(monkeypatch):
    monkeypatch.setattr(settings, "region_signing_secret", SECRET)
    monkeypatch.setattr(settings, "usd_checkout", True)
    monkeypatch.setattr(settings, "export_lut_arn", ARN)
    monkeypatch.setattr(settings, "export_lut_valid_to", LUT_END)


@pytest.fixture
async def S(Session):
    async with Session() as s:
        await s.execute(text("TRUNCATE coupons"))
        await s.commit()
    return Session


async def make_order(json=None, user=USER):
    r = await call("POST", "/billing/orders", user, json=json)
    assert r.status_code == 201, r.text
    return r.json()


def card(rp, oid, amount, currency, international, status="captured", base_amount=None):
    pid = rp.pay(oid, amount=amount, currency=currency, status=status)
    rp.payments[pid]["international"] = international
    if base_amount is not None:
        rp.payments[pid].update(base_amount=base_amount, base_currency="INR")
    return pid


async def docs(Session, user=USER):
    async with Session() as s:
        return (await s.execute(
            select(Invoice).where(Invoice.user_id == user).order_by(Invoice.kind, Invoice.number)
        )).scalars().all()


async def held(Session):
    async with Session() as s:
        return (await s.execute(select(DuplicatePayment))).scalars().all()


# ── the signed location ──────────────────────────────────────────────────────

def test_only_a_good_fresh_signature_names_a_country(usd_on):
    assert region.country_from(token("US")) == "US"
    assert region.country_from(token("US", secret="wrong")) is None  # pragma: allowlist secret
    assert region.country_from(token("US", ahead=-1)) is None  # expired
    assert region.country_from(token("US", ahead=24 * 3600)) is None  # made to last too long
    good = token("US")
    assert region.country_from(good.replace("US.", "GB.", 1)) is None  # country changed after signing
    assert region.country_from("US") is None and region.country_from(None) is None


def test_no_secret_trusts_no_token(usd_on, monkeypatch):
    t = token("US")
    monkeypatch.setattr(settings, "region_signing_secret", "")
    assert region.country_from(t) is None and region.currency_for(t) == ("INR", None)


@pytest.mark.parametrize("missing", ["usd_checkout", "export_lut_arn", "export_lut_valid_to", "region_signing_secret"])
def test_dollars_stay_off_until_every_setting_is_there(usd_on, monkeypatch, missing):
    t = token("US")
    monkeypatch.setattr(settings, missing, {"usd_checkout": False, "export_lut_valid_to": None}.get(missing, ""))
    assert region.currency_for(t) == ("INR", None)


# ── the LUT's last day ───────────────────────────────────────────────────────

def ist(day, hh, mm):
    return datetime(day.year, day.month, day.day, hh, mm, tzinfo=region.IST)


def test_dollars_close_after_the_luts_last_day_in_india(usd_on, monkeypatch):
    end = date(2027, 3, 31)
    monkeypatch.setattr(settings, "export_lut_valid_to", end)
    assert region.usd_on(ist(end, 23, 59))  # its last minute, Indian time
    assert not region.usd_on(ist(end + timedelta(days=1), 0, 0))
    # 31 March 20:00 in London is already 1 April in India.
    assert not region.usd_on(datetime(2027, 3, 31, 20, 0, tzinfo=timezone.utc))
    # A new LUT's ARN and last day open them again.
    monkeypatch.setattr(settings, "export_lut_valid_to", date(2028, 3, 31))
    assert region.usd_on(ist(end + timedelta(days=1), 0, 0))


def test_admin_is_warned_before_the_lut_ends_and_told_once_it_has(usd_on, monkeypatch):
    end = date(2027, 3, 31)
    monkeypatch.setattr(settings, "export_lut_valid_to", end)
    assert region.lut_alert(ist(end - timedelta(days=30), 12, 0)) is None
    level, msg = region.lut_alert(ist(end - timedelta(days=29), 12, 0))
    assert level == "warning" and "31 Mar 2027 (29 days left)" in msg and "EXPORT_LUT_VALID_TO" in msg
    assert "1 day left" in region.lut_alert(ist(end - timedelta(days=1), 12, 0))[1]
    assert "today is its last day" in region.lut_alert(ist(end, 12, 0))[1]
    level, msg = region.lut_alert(ist(end + timedelta(days=1), 0, 0))
    assert level == "error" and "the LUT ended on 31 Mar 2027" in msg
    monkeypatch.setattr(settings, "export_lut_valid_to", None)
    assert region.lut_alert() == ("error", region.lut_alert()[1]) and "EXPORT_LUT_VALID_TO" in region.lut_alert()[1]
    # Dollars never switched on: nothing to say.
    monkeypatch.setattr(settings, "usd_checkout", False)
    assert region.lut_alert(ist(end + timedelta(days=1), 0, 0)) is None


def test_no_dash_in_the_alerts(usd_on, monkeypatch):
    for days in (-1, 0, 5):
        monkeypatch.setattr(settings, "export_lut_valid_to", region.today_ist() + timedelta(days=days))
        assert "\u2014" not in region.lut_alert()[1] and "\u2013" not in region.lut_alert()[1]


async def test_admin_reads_the_lut_alert(Session, usd_on, monkeypatch):
    assert (await call("GET", "/admin/lut-alert", headers=admin_auth())).json() == {"level": None, "message": None}
    monkeypatch.setattr(settings, "export_lut_valid_to", region.today_ist() + timedelta(days=3))
    body = (await call("GET", "/admin/lut-alert", headers=admin_auth())).json()
    assert body["level"] == "warning" and "3 days left" in body["message"]
    assert (await call("GET", "/admin/lut-alert")).status_code == 403  # a customer


# ── the price is decided here ────────────────────────────────────────────────

@pytest.mark.parametrize("tok", [None, "garbage", "IN"])
async def test_india_no_token_or_a_bad_one_pays_rupees(Session, rp, usd_on, tok):
    body = await make_order({"region_token": token("IN") if tok == "IN" else tok})
    assert (body["amount"], body["currency"]) == (PREMIUM_INR_PAISE, "INR")


async def test_outside_india_pays_dollars_and_the_country_is_kept(Session, rp, usd_on):
    body = await make_order({"region_token": token("US")})
    assert (body["amount"], body["currency"]) == (PREMIUM_USD_CENTS, "USD") == (720, "USD")
    row = await payment(Session, body["order_id"])
    assert (row.amount, row.currency, row.country) == (720, "USD", "US")


async def test_outside_india_pays_rupees_while_dollars_are_off(Session, rp, usd_on, monkeypatch):
    monkeypatch.setattr(settings, "export_lut_arn", "")
    body = await make_order({"region_token": token("US")})
    assert body["currency"] == "INR"
    assert (await payment(Session, body["order_id"])).country is None


async def test_the_public_price_follows_the_location(Session, usd_on):
    r = await call("GET", "/billing/price", headers={})
    assert r.status_code == 200 and r.json()["currency"] == "INR" and r.json()["total"] == PREMIUM_INR_PAISE
    r = await call("GET", "/billing/price", headers={}, params={"region_token": token("GB")})
    assert r.json() == {"currency": "USD", "dollars_open": True, "was_base": 1199, "list_base": 699, "discount": 0,
                        "base": 699, "fee": 21, "gst": 0, "total": 720}


async def test_gst_details_are_refused_on_a_dollar_order(Session, rp, usd_on):
    r = await call("POST", "/billing/orders", json={
        "region_token": token("US"), "business_gstin": "29AAGCB7383J1Z4", "business_name": "Acme",
    })
    assert r.status_code == 422


async def test_a_percentage_coupon_comes_off_dollars_and_a_flat_one_is_refused(S, rp, usd_on):
    for body in ({"name": "Pct", "code": "PCT20", "discount_type": "percent", "discount_value": 20},
                 {"name": "Flat", "code": "FLAT100", "discount_type": "flat", "discount_value": 10000}):
        assert (await call("POST", "/admin/coupons", headers=admin_auth(), json=body)).status_code == 201
    r = await call("POST", "/billing/coupon", json={"code": "PCT20", "region_token": token("US")})
    assert r.json() == {"currency": "USD", "code": "PCT20", "was_base": 1199, "list_base": 699, "discount": 140,
                        "base": 559, "fee": 17, "gst": 0, "total": 576}
    r = await call("POST", "/billing/coupon", json={"code": "FLAT100", "region_token": token("US")})
    assert r.status_code == 422 and r.json()["detail"] == coupons.RUPEES_ONLY
    r = await call("POST", "/billing/orders", json={"coupon_code": "FLAT100", "region_token": token("US")})
    assert r.status_code == 422
    body = await make_order({"coupon_code": "PCT20", "region_token": token("US")})
    assert (body["amount"], body["currency"], body["discount"]) == (576, "USD", 140)


# ── nobody in India pays in dollars ──────────────────────────────────────────

async def test_a_card_from_abroad_pays_dollars_and_gets_an_export_invoice(Session, rp, usd_on):
    oid = (await make_order({"region_token": token("US")}))["order_id"]
    pid = card(rp, oid, 720, "USD", True, base_amount=44_812)
    assert (await verify(oid, pid)).json()["status"] == "paid"
    assert is_premium(await sub(Session))
    assert (await payment(Session, oid)).inr_value == 44_812
    (inv,) = await docs(Session)
    assert re.fullmatch(r"TEX/\d\d-\d\d/00001", inv.number)
    assert (inv.currency, inv.supply_state_code, inv.customer_country, inv.lut_arn) == ("USD", "96", "US", ARN)
    assert (inv.base, inv.fee, inv.taxable, inv.cgst, inv.sgst, inv.igst, inv.total) == (699, 21, 720, 0, 0, 0, 720)
    assert inv.inr_value == 44_812
    html = invoicing.render_html(inv, await payment(Session, oid))
    assert invoicing.LUT_NOTE in html and ARN in html and "United States" in html
    assert "US$7.20" in html and "US Dollars Seven and Twenty Cents Only" in html
    assert "CGST" not in html and "SGST" not in html


async def test_a_dollar_refund_gets_an_export_credit_note(Session, rp, usd_on):
    oid = (await make_order({"region_token": token("US")}))["order_id"]
    pid = card(rp, oid, 720, "USD", True, base_amount=44_812)
    await verify(oid, pid)
    await hook("refund.processed", {**rp.payments[pid], "amount_refunded": 720})
    inv, note = sorted(await docs(Session), key=lambda d: d.kind != "invoice")
    assert re.fullmatch(r"TEXC/\d\d-\d\d/00001", note.number) and note.refers_to == inv.number
    assert (note.total, note.currency, note.igst, note.inr_value, note.lut_arn) == (720, "USD", 0, 44_812, ARN)


@pytest.mark.parametrize("flag", [False, None])
async def test_a_card_issued_in_india_is_never_captured_on_a_dollar_order(Session, rp, usd_on, flag):
    """None: Razorpay's flag missing is not proof of a card from abroad."""
    oid = (await make_order({"region_token": token("US")}))["order_id"]
    pid = card(rp, oid, 720, "USD", flag, status="authorized")
    r = await verify(oid, pid)
    assert r.status_code == 200 and r.json()["status"] == "indian_card"
    assert rp.captured_with == []  # left for Razorpay to release
    assert not is_premium(await sub(Session))
    assert await held(Session) == [] and await docs(Session) == []
    # The status poll and the webhook say the same and add nothing.
    assert (await call("GET", f"/billing/orders/{oid}")).json()["status"] == "indian_card"
    await hook("payment.authorized", rp.payments[pid])
    assert rp.captured_with == [] and not is_premium(await sub(Session))


async def test_one_razorpay_captured_waits_on_admin_for_a_refund(Session, rp, usd_on):
    oid = (await make_order({"region_token": token("US")}))["order_id"]
    pid = card(rp, oid, 720, "USD", False)
    for _ in range(2):  # the handler, then the webhook: recorded once
        assert (await verify(oid, pid)).json()["status"] == "indian_card"
        await hook("payment.captured", rp.payments[pid])
    assert not is_premium(await sub(Session)) and await docs(Session) == []
    (dup,) = await held(Session)
    assert (dup.payment_id, dup.amount, dup.currency, dup.reason, dup.resolved_at) == (pid, 720, "USD", "indian_card", None)
    listed = (await call("GET", "/admin/duplicate-payments", headers=admin_auth())).json()
    assert [(d["payment_id"], d["reason"]) for d in listed] == [(pid, "indian_card")]
    # The owner refunds it from the Dashboard; the webhook closes it.
    await hook("refund.processed", {**rp.payments[pid], "amount_refunded": 720})
    (dup,) = await held(Session)
    assert dup.resolved_at is not None and dup.refunded_amount == 720
    assert not is_premium(await sub(Session))


async def test_a_card_from_abroad_can_still_pay_the_same_order(Session, rp, usd_on):
    oid = (await make_order({"region_token": token("US")}))["order_id"]
    await verify(oid, card(rp, oid, 720, "USD", False, status="authorized"))
    pid = card(rp, oid, 720, "USD", True)
    assert (await verify(oid, pid)).json()["status"] == "paid"
    assert is_premium(await sub(Session))


async def test_a_rupee_order_is_not_asked_where_the_card_is_from(Session, rp):
    oid = (await make_order())["order_id"]
    pid = card(rp, oid, PREMIUM_INR_PAISE, "INR", False)
    assert (await verify(oid, pid)).json()["status"] == "paid"


async def test_an_export_invoice_waits_for_the_lut(Session, rp, usd_on, monkeypatch):
    oid = (await make_order({"region_token": token("US")}))["order_id"]
    pid = card(rp, oid, 720, "USD", True)
    monkeypatch.setattr(settings, "export_lut_arn", "")  # removed after the order was made
    assert (await verify(oid, pid)).json()["status"] == "paid"
    assert await docs(Session) == []
    monkeypatch.setattr(settings, "export_lut_arn", ARN)
    listed = (await call("GET", "/billing/invoices")).json()  # the listing issues what is owed
    assert [d["number"][:4] for d in listed] == ["TEX/"]


async def test_a_dollar_payment_after_the_lut_ended_is_never_captured(Session, rp, usd_on, monkeypatch):
    """Ordered on the LUT's last day, paid after it."""
    oid = (await make_order({"region_token": token("US")}))["order_id"]
    pid = card(rp, oid, 720, "USD", True, status="authorized")
    monkeypatch.setattr(settings, "export_lut_valid_to", region.today_ist() - timedelta(days=1))
    assert (await verify(oid, pid)).json()["status"] != "paid"
    await hook("payment.authorized", rp.payments[pid])
    assert rp.captured_with == []  # the bank releases the hold
    assert not is_premium(await sub(Session)) and await docs(Session) == []


async def test_an_export_invoice_waits_for_a_lut_covering_the_sale(Session, rp, usd_on, monkeypatch):
    oid = (await make_order({"region_token": token("US")}))["order_id"]
    pid = card(rp, oid, 720, "USD", True)  # captured by Razorpay already
    monkeypatch.setattr(settings, "export_lut_valid_to", region.today_ist() - timedelta(days=1))
    assert (await verify(oid, pid)).json()["status"] == "paid"
    assert await docs(Session) == []
    monkeypatch.setattr(settings, "export_lut_valid_to", LUT_END)  # the next LUT
    listed = (await call("GET", "/billing/invoices")).json()
    assert [d["number"][:4] for d in listed] == ["TEX/"]


# ── the buyer's state ────────────────────────────────────────────────────────

async def paid_in(Session, rp, json):
    oid = (await make_order(json))["order_id"]
    await verify(oid, card(rp, oid, PREMIUM_INR_PAISE, "INR", False))
    (inv,) = await docs(Session)
    return inv


async def test_andhra_pradesh_pays_cgst_and_sgst(Session, rp):
    inv = await paid_in(Session, rp, {"state_code": "37"})
    assert (inv.supply_state_code, inv.cgst, inv.sgst, inv.igst) == ("37", 3663, 3663, 0)
    async with Session() as s:
        row = await s.get(Payment, inv.payment_id)
    html = invoicing.render_html(inv, row)
    assert "State: Andhra Pradesh (Code 37)" in html and "CGST @ 9%" in html and "IGST" not in html


async def test_another_state_pays_igst(Session, rp):
    inv = await paid_in(Session, rp, {"state_code": "36"})
    assert (inv.supply_state_code, inv.cgst, inv.sgst, inv.igst, inv.total) == ("36", 0, 0, 7326, PREMIUM_INR_PAISE)


async def test_a_business_gstin_decides_over_the_state(Session, rp):
    inv = await paid_in(Session, rp, {"state_code": "37", "business_gstin": "29AAGCB7383J1Z4", "business_name": "Acme"})
    assert (inv.supply_state_code, inv.igst) == ("29", 7326)


async def test_no_state_is_our_state_as_before(Session, rp):
    inv = await paid_in(Session, rp, None)
    assert (inv.supply_state_code, inv.igst) == ("37", 0)


@pytest.mark.parametrize("bad", ["99", "AP", "3"])
async def test_an_unknown_state_is_refused(Session, rp, bad):
    assert (await call("POST", "/billing/orders", json={"state_code": bad})).status_code == 422


def test_the_websites_state_list_is_ours():
    """apps/web/lib/gst-states.ts offers the states at checkout."""
    from pathlib import Path
    web = (Path(__file__).resolve().parents[2] / "web" / "lib" / "gst-states.ts").read_text(encoding="utf-8")
    listed = dict(re.findall(r'\{ code: "(\d\d)", name: "([^"]+)" \}', web))
    assert listed == invoicing.STATES
    mapped = set(re.findall(r'[A-Z]{2}: "(\d\d)"', web))
    assert mapped <= set(invoicing.STATES)
