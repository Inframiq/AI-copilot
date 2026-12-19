"""GST tax invoices and credit notes (the user, 2026-12-08: "build the GST
invoice for each payment"). Against a real Postgres, through the same
checkout paths as tests/test_billing.

Every payment that granted Premium has exactly one tax invoice; every
refund a credit note for what was refunded; numbers run without gaps per
series and financial year; nothing issued is changed; an account sees only
its own.
"""
import asyncio
import re
import uuid
from datetime import datetime, timezone
from pathlib import Path

import pytest
from sqlalchemy import select, update

from app.core import invoicing
from app.core.config import settings
from app.core.credits import PREMIUM_INR_PAISE
from app.db.models import Invoice, Payment, utcnow
from tests.test_billing import OTHER, Session, call, hook, order, payment, rp, verify  # noqa: F401 (fixtures)
from tests.test_resume_limit import USER

OWN_GSTIN = "37AAICI9668M1ZK"
KARNATAKA_GSTIN = "29AAGCB7383J1Z4"


async def docs(Session, user=USER):
    async with Session() as s:
        return (
            await s.execute(select(Invoice).where(Invoice.user_id == user).order_by(Invoice.number))
        ).scalars().all()


async def paid(rp, user=USER, json=None):
    r = await call("POST", "/billing/orders", user, json=json)
    assert r.status_code == 201, r.text
    oid = r.json()["order_id"]
    pid = rp.pay(oid)
    assert (await verify(oid, pid, user=user)).json()["status"] == "paid"
    return oid, pid


# ── the rules ────────────────────────────────────────────────────────────────

def test_gstins_are_checked_to_the_last_character():
    assert invoicing.gstin_valid(OWN_GSTIN)
    assert invoicing.gstin_valid(KARNATAKA_GSTIN)
    assert not invoicing.gstin_valid("37AAICI9668M1ZA")  # wrong check character
    assert not invoicing.gstin_valid("99AAICI9668M1ZK")  # no such state
    assert not invoicing.gstin_valid(OWN_GSTIN.lower())
    assert not invoicing.gstin_valid("37AAICI9668M1Z")


@pytest.mark.parametrize("total", [1, 99, 118, 60060, 120120, 59_999, 1_00_00_000])
@pytest.mark.parametrize("state", ["37", "29"])
def test_the_lines_always_add_up_to_what_was_paid(total, state):
    t = invoicing.tax_lines(total, state)
    assert t["base"] + t["fee"] == t["taxable"]
    assert t["taxable"] + t["cgst"] + t["sgst"] + t["igst"] == t["total"] == total
    if state == "37":
        assert t["igst"] == 0 and abs(t["cgst"] - t["sgst"]) <= 1
    else:
        assert t["cgst"] == t["sgst"] == 0


def test_premium_splits_into_the_published_price():
    # Pricing page: Rs 399 + 2% processing + 18% GST = Rs 480.24 (the user, 2026-12-20).
    assert invoicing.tax_lines(PREMIUM_INR_PAISE, "37") == {
        "base": 39900, "fee": 798, "taxable": 40698, "cgst": 3663, "sgst": 3663, "igst": 0, "total": 48024,
    }
    assert invoicing.tax_lines(PREMIUM_INR_PAISE, "29")["igst"] == 7326


def test_place_of_supply_is_the_business_state_or_ours():
    assert invoicing.place_of_supply(None) == "37"
    assert invoicing.place_of_supply(KARNATAKA_GSTIN) == "29"
    assert invoicing.place_of_supply("29AAGCB7383J1ZA") == "37"  # invalid: not trusted


def test_the_financial_year_turns_on_1_april_india_time():
    assert invoicing.financial_year(datetime(2027, 3, 31, 18, 29, tzinfo=timezone.utc)) == "26-27"
    assert invoicing.financial_year(datetime(2027, 3, 31, 18, 30, tzinfo=timezone.utc)) == "27-28"
    assert invoicing.series("invoice", "live", datetime(2026, 12, 8, tzinfo=timezone.utc)) == "KX/26-27"
    assert invoicing.series("credit_note", "test", datetime(2026, 12, 8, tzinfo=timezone.utc)) == "TKXC/26-27"


def test_amounts_are_written_out_in_indian_words():
    assert invoicing.amount_in_words(60060) == "Indian Rupees Six Hundred and Sixty Paise Only"
    assert invoicing.amount_in_words(12_34_567_00) == (
        "Indian Rupees Twelve Lakh Thirty Four Thousand Five Hundred Sixty Seven Only"
    )
    assert invoicing.money(12_34_567_05) == "12,34,567.05"


def test_the_supplier_matches_the_websites_record():
    company = (Path(__file__).parents[2] / "web" / "lib" / "company.ts").read_text(encoding="utf-8")
    assert f'legalName: "{invoicing.SUPPLIER["legal_name"]}"' in company
    for line in invoicing.SUPPLIER["address"]:
        assert f'"{line}"' in company
    assert invoicing.SUPPLIER["phone"] in company and invoicing.SUPPLIER["email"] in company
    assert invoicing.gstin_valid(invoicing.SUPPLIER["gstin"])
    assert invoicing.SUPPLIER["gstin"][:2] == invoicing.SUPPLIER["state_code"]


# ── one invoice per payment ──────────────────────────────────────────────────

async def test_a_paid_payment_gets_one_tax_invoice(Session, rp):
    oid, pid = await paid(rp)
    # The webhook and the poll report the same payment: nothing more.
    await hook("payment.captured", rp.payments[pid])
    await call("GET", f"/billing/orders/{oid}")
    [inv] = await docs(Session)
    row = await payment(Session, oid)
    assert (inv.kind, inv.payment_id, inv.total, inv.currency) == ("invoice", row.id, PREMIUM_INR_PAISE, "INR")
    assert re.fullmatch(r"TKX/\d\d-\d\d/00001", inv.number)  # test keys: the test series
    assert (inv.base, inv.fee, inv.cgst, inv.sgst, inv.igst) == (39900, 798, 3663, 3663, 0)
    assert inv.supply_state_code == "37" and inv.customer_gstin is None
    assert inv.customer_email  # the sign-in's


async def test_invoices_number_on_without_gaps(Session, rp):
    await paid(rp)
    await paid(rp)
    await paid(rp, user=OTHER)
    numbers = sorted([d.number for d in await docs(Session, USER)] + [d.number for d in await docs(Session, OTHER)])
    assert [n[-5:] for n in numbers] == ["00001", "00002", "00003"]


async def test_live_payments_take_the_live_series(Session, rp, monkeypatch):
    monkeypatch.setattr(settings, "razorpay_key_id", "rzp_live_abc123")
    await paid(rp)
    [inv] = await docs(Session)
    assert inv.number.startswith("KX/")


async def test_an_unpaid_or_failed_order_gets_no_invoice(Session, rp):
    oid = await order()
    pid = rp.pay(oid, status="failed")
    await verify(oid, pid)
    await order()
    assert await docs(Session) == []
    assert (await call("GET", "/billing/invoices")).json() == []


async def test_a_failed_issue_gives_its_number_back(Session, rp, monkeypatch):
    real = invoicing.tax_lines
    calls = {"n": 0}

    def flaky(total, state):
        calls["n"] += 1
        if calls["n"] == 1:
            raise RuntimeError("boom")
        return real(total, state)

    monkeypatch.setattr(invoicing, "tax_lines", flaky)
    await paid(rp)  # Premium is granted all the same
    assert await docs(Session) == []
    listed = (await call("GET", "/billing/invoices")).json()  # the listing issues it
    assert [d["number"][-5:] for d in listed] == ["00001"]


async def test_reports_at_the_same_moment_issue_one_invoice(Session, rp):
    oid, _ = await paid(rp)
    row = await payment(Session, oid)
    async with Session() as s:
        await s.execute(
            Invoice.__table__.delete().where(Invoice.payment_id == row.id)
        )
        await s.commit()

    async def issue():
        async with Session() as s:
            await invoicing.settle_documents(s, row.id)

    await asyncio.gather(*(issue() for _ in range(5)))
    assert len(await docs(Session)) == 1


# ── credit notes ─────────────────────────────────────────────────────────────

async def test_each_refund_gets_a_credit_note_against_the_invoice(Session, rp):
    oid, pid = await paid(rp)
    await hook("refund.processed", {**rp.payments[pid], "amount_refunded": 20000})
    await hook("refund.processed", {**rp.payments[pid], "amount_refunded": PREMIUM_INR_PAISE})
    await hook("refund.processed", {**rp.payments[pid], "amount_refunded": PREMIUM_INR_PAISE})  # replayed
    inv, *notes = sorted(await docs(Session), key=lambda d: d.kind != "invoice")
    assert [n.total for n in notes] == [20000, PREMIUM_INR_PAISE - 20000]
    assert all(n.kind == "credit_note" and n.refers_to == inv.number for n in notes)
    assert all(re.fullmatch(r"TKXC/\d\d-\d\d/0000[12]", n.number) for n in notes)
    for n in notes:
        assert n.taxable + n.cgst + n.sgst + n.igst == n.total


# ── business customers ───────────────────────────────────────────────────────

async def test_a_business_gstin_goes_on_the_invoice_and_sets_the_tax(Session, rp):
    await paid(rp, json={"business_gstin": KARNATAKA_GSTIN.lower(), "business_name": "  Acme  Talent "})
    [inv] = await docs(Session)
    assert (inv.customer_gstin, inv.customer_business_name) == (KARNATAKA_GSTIN, "Acme Talent")
    assert (inv.supply_state_code, inv.cgst, inv.sgst, inv.igst) == ("29", 0, 0, 7326)


async def test_a_business_in_our_state_pays_cgst_and_sgst(Session, rp):
    await paid(rp, json={"business_gstin": OWN_GSTIN, "business_name": "Us"})
    [inv] = await docs(Session)
    assert (inv.cgst, inv.sgst, inv.igst) == (3663, 3663, 0)


@pytest.mark.parametrize("body", [
    {"business_gstin": "37AAICI9668M1ZA", "business_name": "Bad check"},
    {"business_gstin": KARNATAKA_GSTIN},
    {"business_name": "No GSTIN"},
    {"business_gstin": KARNATAKA_GSTIN, "business_name": "x" * 201},
])
async def test_bad_business_details_are_refused_before_any_order(Session, rp, body):
    assert (await call("POST", "/billing/orders", json=body)).status_code == 422
    assert rp.n == 0  # Razorpay was never asked


# ── an account's own documents ───────────────────────────────────────────────

async def test_the_list_and_the_pdf_are_the_accounts_own(Session, rp):
    oid, pid = await paid(rp)
    await hook("refund.processed", {**rp.payments[pid], "amount_refunded": PREMIUM_INR_PAISE})
    await paid(rp, user=OTHER)
    listed = (await call("GET", "/billing/invoices")).json()
    assert sorted(d["kind"] for d in listed) == ["credit_note", "invoice"]
    assert all(d["order_id"] == oid for d in listed)
    r = await call("GET", f"/billing/invoices/{listed[0]['id']}/pdf")
    assert r.status_code == 200 and r.headers["content-type"] == "application/pdf"
    assert r.content.startswith(b"%PDF") and "attachment" in r.headers["content-disposition"]
    theirs = (await call("GET", "/billing/invoices", OTHER)).json()
    assert len(theirs) == 1
    assert (await call("GET", f"/billing/invoices/{theirs[0]['id']}/pdf")).status_code == 404
    assert (await call("GET", f"/billing/invoices/{uuid.uuid4()}/pdf")).status_code == 404


async def test_a_payment_made_before_invoices_gets_one_when_listed(Session, rp):
    oid, _ = await paid(rp)
    async with Session() as s:
        await s.execute(Invoice.__table__.delete())
        await s.execute(update(Payment).values(billing_email=None, billing_name=None))
        await s.commit()
    [listed] = (await call("GET", "/billing/invoices")).json()
    [inv] = await docs(Session)
    assert listed["number"] == inv.number and inv.customer_email  # the sign-in's email


def test_the_invoice_shows_what_gst_requires():
    pay = Payment(order_id="order_X", payment_id="pay_X", amount=60060, currency="INR")
    inv = Invoice(
        kind="invoice", number="KX/26-27/00007", issued_at=utcnow(), customer_name="A Person",
        customer_email="a@b.c", supply_state_code="37", description=invoicing.DESCRIPTION, sac=None,
        currency="INR", **invoicing.tax_lines(60060, "37"),
    )
    html = invoicing.render_html(inv, pay)
    for must in ("Tax Invoice", "KX/26-27/00007", OWN_GSTIN, "Inframiq Solutions Private Limited",
                 "Place of supply", "Andhra Pradesh (Code 37)", "Reverse charge", "CGST @ 9%",
                 "SGST @ 9%", "508.98", "600.60", "Six Hundred and Sixty Paise", "Authorised signatory"):
        assert must in html, must
    assert "SAC" not in html  # an invoice issued without one stays without one
    inv.sac = "997331"
    assert "997331" in invoicing.render_html(inv, pay)
    assert "—" not in html  # no em dashes (house style)


def test_new_invoices_carry_sac_997331():
    """The user, 2026-12-19: the SAC code is 997331."""
    from app.core.config import Settings
    assert Settings.model_fields["invoice_sac"].default == "997331"


def test_each_gstin_closes_its_partys_section_and_the_logo_is_behind_every_page():
    """The user, 2026-12-09: GSTIN at the bottom of its section, and the
    KripaX logo as a watermark on the whole document."""
    import re
    pay = Payment(order_id="order_X", payment_id="pay_X", amount=60060, currency="INR")
    inv = Invoice(
        kind="invoice", number="KX/26-27/00008", issued_at=utcnow(), customer_name="A Person",
        customer_email="a@b.c", customer_gstin="29AAGCB7383J1Z4", customer_business_name="Acme",
        supply_state_code="29", description=invoicing.DESCRIPTION, sac=None,
        currency="INR", **invoicing.tax_lines(60060, "29"),
    )
    html = invoicing.render_html(inv, pay)
    boxes = re.findall(r'<div class="box">(.*?)</div>', html, flags=re.S)
    supplier = next(b for b in boxes if "Supplier" in b)
    billed = next(b for b in boxes if "Billed to" in b)
    for box, gstin in ((supplier, OWN_GSTIN), (billed, "29AAGCB7383J1Z4")):
        lines = re.findall(r"<p[^>]*>(.*?)</p>", box, flags=re.S)
        assert gstin in lines[-1] and "GSTIN" in lines[-1]
    # The watermark: inlined (the renderer fetches nothing), fixed so it
    # repeats on each page, and an image, so it adds no text to the PDF.
    assert re.search(r'<img class="watermark" src="data:image/png;base64,[A-Za-z0-9+/=]{1000,}"', html)
    assert "position: fixed" in html


def test_issued_documents_are_never_changed_or_deleted():
    """Only app.core.invoicing writes invoices, and only by adding them; the
    API's login may not UPDATE or DELETE them (migration 063)."""
    api = Path(__file__).parents[1] / "app"
    for path in api.rglob("*.py"):
        src = path.read_text(encoding="utf-8")
        assert not re.search(r"update\(\s*Invoice\b|delete\(\s*Invoice\b|Invoice\.__table__\.(update|delete)", src), path
    migration = (Path(__file__).parents[1] / "alembic" / "versions" / "063_invoices.py").read_text()
    assert "GRANT SELECT, INSERT ON public.invoices TO kripax_api" in migration
