"""GST tax invoices and credit notes for Premium payments.

Every payment granted Premium (app.core.billing) gets one tax invoice; every
refund of it gets a credit note against that invoice, for the amount
refunded. Each is issued once, stored with everything printed on it, and
never changed (the API's login may only read and add them).

Numbers run without gaps per series and financial year (April to March,
India time), as GST requires: "KX/26-27/00001" for invoices, "KXC/26-27/
00001" for credit notes. The number is taken in the same transaction as
the document it numbers, so a document that isn't saved gives its number
back. Test-mode payments use their own series ("TKX/...", "TKXC/..."), so
testing never takes a live number.

Payments in US dollars, from buyers outside India (app.core.region), are
exports of services, zero-rated under a Letter of Undertaking (the user,
2026-12-18): their invoices carry no GST, say so with the LUT's ARN, show
the amounts in dollars and the rupee value Razorpay converted the payment
at, and run in a series of their own ("EX/26-27/00001", credit notes
"EXC/..."; test "TEX", "TEXC").

Issuing locks the payment's row first, so the checkout's report, the
webhook and a retry can't issue the same invoice or credit note twice.
"""
from __future__ import annotations

import asyncio
import base64
import logging
import re
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

from jinja2 import Environment, FileSystemLoader
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import region
from app.core.config import settings
from app.core.countries import COUNTRIES
from app.core.credits import GST_PERCENT, PLAN_CREDITS, PREMIUM_INR_FEE_PERCENT, PREMIUM_USD_FEE_PERCENT
from app.db.models import Invoice, Payment, utcnow

logger = logging.getLogger("app")

IST = timezone(timedelta(hours=5, minutes=30))

# The supplier, word for word as on the GST registration. apps/web/lib/
# company.ts holds the same record for the website; a test fails if they
# drift apart.
SUPPLIER = {
    "legal_name": "Inframiq Solutions Private Limited",
    "address": [
        "Door No: 31-45-13/1",
        "Vuda Ph-7 Prasanthi Nagar, Kuramannapalem Duvvada",
        "Vadlapudi",
        "Visakhapatnam, Andhra Pradesh 530046",
        "India",
    ],
    "gstin": "37AAICI9668M1ZK",
    "state_code": "37",
    "email": "support@inframiq.com",
    "phone": "+91 89854 54058",
    "website": "kripax.inframiq.com",
}

# GST state and union-territory codes.
STATES = {
    "01": "Jammu and Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh",
    "05": "Uttarakhand", "06": "Haryana", "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh",
    "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur",
    "15": "Mizoram", "16": "Tripura", "17": "Meghalaya", "18": "Assam", "19": "West Bengal",
    "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat",
    "26": "Dadra and Nagar Haveli and Daman and Diu", "27": "Maharashtra", "29": "Karnataka",
    "30": "Goa", "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry",
    "35": "Andaman and Nicobar Islands", "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh",
    "97": "Other Territory",
}

# The place of supply on an export invoice: the GST code for a buyer
# outside India.
EXPORT_STATE = "96"
EXPORT_PLACE = "Other Countries"
LUT_NOTE = "Supply meant for export under Letter of Undertaking without payment of integrated tax"


def is_export(currency: str) -> bool:
    return currency == "USD"


DESCRIPTION = f"KripaX Premium - 30 days, {PLAN_CREDITS['premium']} credits"

_GSTIN = re.compile(r"^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$")
_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"


def gstin_valid(gstin: str) -> bool:
    """Shape, a known state code, and the check character (the 15th)."""
    if not isinstance(gstin, str) or not _GSTIN.match(gstin) or gstin[:2] not in STATES:
        return False
    total = 0
    for i, ch in enumerate(gstin[:14]):
        product = _CHARS.index(ch) * (2 if i % 2 else 1)
        total += product // 36 + product % 36
    return _CHARS[(36 - total % 36) % 36] == gstin[14]


def place_of_supply(customer_gstin: str | None, customer_state: str | None = None) -> str:
    """The state code GST is due in - THE rule, in one place.

    A business customer's GSTIN says its state. A person names their state
    at checkout (the user, 2026-12-18: Andhra Pradesh pays CGST + SGST, other
    states IGST); the address on record is the place of supply (IGST Act
    s.12(2)(b)). With neither, it is the supplier's own state.
    """
    if customer_gstin and gstin_valid(customer_gstin):
        return customer_gstin[:2]
    if customer_state in STATES:
        return customer_state
    return SUPPLIER["state_code"]


def tax_lines(total: int, state_code: str) -> dict[str, int]:
    """Split an all-in amount (paise) into what it is made of: the base,
    the processing fee, the taxable value, and CGST + SGST within the
    supplier's state or IGST outside it. The parts always add up to total.
    An export (EXPORT_STATE, in cents) has no GST: the taxable value is the
    whole amount, the dollar processing fee inside it."""
    if state_code == EXPORT_STATE:
        base = round(total * 100 / (100 + PREMIUM_USD_FEE_PERCENT))
        return {"base": base, "fee": total - base, "taxable": total, "cgst": 0, "sgst": 0, "igst": 0, "total": total}
    taxable = round(total * 100 / (100 + GST_PERCENT))
    tax = total - taxable
    base = round(taxable * 100 / (100 + PREMIUM_INR_FEE_PERCENT))
    if state_code == SUPPLIER["state_code"]:
        cgst = tax // 2
        cgst_sgst = {"cgst": cgst, "sgst": tax - cgst, "igst": 0}
    else:
        cgst_sgst = {"cgst": 0, "sgst": 0, "igst": tax}
    return {"base": base, "fee": taxable - base, "taxable": taxable, **cgst_sgst, "total": total}


def financial_year(when: datetime) -> str:
    """"26-27" for 1 Apr 2026 to 31 Mar 2027, India time."""
    local = when.astimezone(IST)
    start = local.year if local.month >= 4 else local.year - 1
    return f"{start % 100:02d}-{(start + 1) % 100:02d}"


def series(kind: str, mode: str, when: datetime, export: bool = False) -> str:
    if export:
        prefix = "EX" if kind == "invoice" else "EXC"
    else:
        prefix = "KX" if kind == "invoice" else "KXC"
    if mode != "live":
        prefix = "T" + prefix
    return f"{prefix}/{financial_year(when)}"


async def _next_number(db: AsyncSession, series_key: str) -> str:
    """One more than the series' last number. Part of the caller's
    transaction: rolled back with it, so the series never skips."""
    last = (
        await db.execute(
            text(
                "INSERT INTO invoice_counters (series, last) VALUES (:s, 1) "
                "ON CONFLICT (series) DO UPDATE SET last = invoice_counters.last + 1 RETURNING last"
            ),
            {"s": series_key},
        )
    ).scalar_one()
    return f"{series_key}/{last:05d}"


async def _lock(db: AsyncSession, payment_id: uuid.UUID) -> Payment:
    return (
        await db.execute(
            select(Payment).where(Payment.id == payment_id).with_for_update().execution_options(populate_existing=True)
        )
    ).scalar_one()


async def _invoice_of(db: AsyncSession, payment_id: uuid.UUID) -> Invoice | None:
    return (
        await db.execute(select(Invoice).where(Invoice.payment_id == payment_id, Invoice.kind == "invoice"))
    ).scalar_one_or_none()


async def issue_invoice(db: AsyncSession, payment_id: uuid.UUID) -> Invoice | None:
    """The payment's tax invoice, issuing it if it hasn't been. None for a
    payment that never granted Premium. Commits."""
    payment = await _lock(db, payment_id)
    if payment.granted_at is None:
        await db.rollback()
        return None
    existing = await _invoice_of(db, payment.id)
    if existing is not None:
        await db.commit()
        return existing
    now = utcnow()
    export = is_export(payment.currency)
    if export and not region.lut_covers(payment.granted_at.astimezone(IST).date()):
        # Never an export invoice without a LUT covering the day of the
        # sale; the next listing issues it once the ARN and the LUT's last
        # day (export_lut_valid_to) are set.
        await db.rollback()
        logger.error("export_invoice_waits_for_lut payment=%s", payment.id)
        return None
    state = EXPORT_STATE if export else place_of_supply(payment.billing_gstin, payment.billing_state)
    invoice = Invoice(
        id=uuid.uuid4(),
        user_id=payment.user_id,
        payment_id=payment.id,
        kind="invoice",
        number=await _next_number(db, series("invoice", payment.mode, now, export)),
        issued_at=now,
        customer_name=payment.billing_name,
        customer_email=payment.billing_email,
        customer_gstin=payment.billing_gstin,
        customer_business_name=payment.billing_business_name,
        supply_state_code=state,
        description=DESCRIPTION,
        sac=settings.invoice_sac or None,
        currency=payment.currency,
        # A coupon's discount came off the list price before the fee and
        # GST (app.core.coupons): printed as its own line, so the list
        # price less the discount is the base below.
        discount=payment.discount or 0,
        coupon_code=payment.coupon_code if payment.discount else None,
        customer_country=payment.country if export else None,
        inr_value=payment.inr_value if export else None,
        lut_arn=settings.export_lut_arn.strip() if export else None,
        **tax_lines(payment.amount, state),
    )
    db.add(invoice)
    await db.commit()
    logger.info("invoice_issued payment=%s number=%s", payment.id, invoice.number)
    return invoice


async def issue_credit_notes(db: AsyncSession, payment_id: uuid.UUID) -> list[Invoice]:
    """A credit note for whatever of the payment has been refunded and not
    yet credited (a partial refund, then the rest, makes two). Issues the
    invoice first if it is missing. Commits."""
    invoice = await issue_invoice(db, payment_id)
    if invoice is None:
        return []
    payment = await _lock(db, payment_id)
    credited = (
        await db.execute(
            select(func.coalesce(func.sum(Invoice.total), 0)).where(
                Invoice.payment_id == payment.id, Invoice.kind == "credit_note"
            )
        )
    ).scalar_one()
    owed = min(payment.refunded_amount, payment.amount) - credited
    if owed <= 0:
        await db.commit()
        return []
    now = utcnow()
    note = Invoice(
        id=uuid.uuid4(),
        user_id=payment.user_id,
        payment_id=payment.id,
        kind="credit_note",
        number=await _next_number(
            db, series("credit_note", payment.mode, now, invoice.supply_state_code == EXPORT_STATE)
        ),
        refers_to=invoice.number,
        issued_at=now,
        customer_name=invoice.customer_name,
        customer_email=invoice.customer_email,
        customer_gstin=invoice.customer_gstin,
        customer_business_name=invoice.customer_business_name,
        supply_state_code=invoice.supply_state_code,
        description=invoice.description,
        sac=invoice.sac,
        currency=invoice.currency,
        customer_country=invoice.customer_country,
        # A dollar refund is debited in rupees at the payment's own rate
        # (Razorpay), so the share of the rupee value refunded.
        inr_value=(
            round(invoice.inr_value * owed / payment.amount) if invoice.inr_value is not None else None
        ),
        lut_arn=invoice.lut_arn,
        **tax_lines(owed, invoice.supply_state_code),
    )
    db.add(note)
    await db.commit()
    logger.info("credit_note_issued payment=%s number=%s", payment.id, note.number)
    return [note]


async def settle_documents(db: AsyncSession, payment_id: uuid.UUID) -> None:
    """Every document the payment is owed, best effort: a failure here
    never undoes the payment it is for, and the next listing retries it."""
    try:
        await issue_credit_notes(db, payment_id)  # issues the invoice first
    except Exception:
        await db.rollback()
        logger.exception("invoice_failed payment=%s", payment_id)


# ── words and the PDF ────────────────────────────────────────────────────────

_ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven",
         "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"]
_TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"]


def _below_100(n: int) -> str:
    return _ONES[n] if n < 20 else (_TENS[n // 10] + (f" {_ONES[n % 10]}" if n % 10 else ""))


def _below_1000(n: int) -> str:
    head = f"{_ONES[n // 100]} Hundred" if n >= 100 else ""
    rest = _below_100(n % 100)
    return " ".join(p for p in (head, rest) if p)


def _indian_words(n: int) -> str:
    if n == 0:
        return "Zero"
    parts = []
    for size, name in ((10_000_000, "Crore"), (100_000, "Lakh"), (1000, "Thousand")):
        if n >= size:
            parts.append(f"{_indian_words(n // size) if size == 10_000_000 else _below_100(n // size)} {name}")
            n %= size
    if n:
        parts.append(_below_1000(n))
    return " ".join(parts)


def amount_in_words(paise: int, currency: str = "INR") -> str:
    """60060 -> "Indian Rupees Six Hundred and Sixty Paise Only";
    720 cents in USD -> "US Dollars Seven and Twenty Cents Only"."""
    whole, rest = divmod(paise, 100)
    if currency == "USD":
        words = f"US Dollars {_indian_words(whole) if whole < 100_000 else str(whole)}"
        return words + (f" and {_below_100(rest)} Cents" if rest else "") + " Only"
    words = f"Indian Rupees {_indian_words(whole)}"
    if rest:
        words += f" and {_below_100(rest)} Paise"
    return words + " Only"


def money(paise: int) -> str:
    """60060 -> "600.60", in Indian digit grouping above a thousand."""
    rupees, rest = divmod(paise, 100)
    digits = str(rupees)
    if len(digits) > 3:
        head, tail = digits[:-3], digits[-3:]
        groups = []
        while len(head) > 2:
            groups.insert(0, head[-2:])
            head = head[:-2]
        digits = ",".join(([head] if head else []) + groups) + "," + tail
    return f"{digits}.{rest:02d}"


def _date(when: datetime) -> str:
    local = when.astimezone(IST)
    return f"{local.day} {local.strftime('%b %Y')}"


_env = Environment(
    loader=FileSystemLoader(str(Path(__file__).parent.parent.parent / "templates" / "billing")),
    autoescape=True,
)
_env.filters["money"] = money
_env.filters["date"] = _date

# The KripaX logo behind every page: the wordmark, faint (7% alpha baked in)
# and palette-reduced to about 11 KB, inlined because the PDF renderer
# fetches nothing (data: URIs only).
_WATERMARK = base64.b64encode(
    (Path(__file__).parent.parent.parent / "templates" / "billing" / "watermark.png").read_bytes()
).decode("ascii")


def render_html(doc: Invoice, payment: Payment, original: Invoice | None = None) -> str:
    export = doc.supply_state_code == EXPORT_STATE
    return _env.get_template("invoice.html").render(
        doc=doc,
        payment=payment,
        original=original,
        supplier=SUPPLIER,
        supplier_state=STATES[SUPPLIER["state_code"]],
        supply_state=EXPORT_PLACE if export else STATES.get(doc.supply_state_code, doc.supply_state_code),
        customer_state=STATES.get((doc.customer_gstin or "")[:2]) if doc.customer_gstin else None,
        customer_country=COUNTRIES.get(doc.customer_country or "", doc.customer_country),
        export=export,
        lut_note=LUT_NOTE,
        symbol="US$" if doc.currency == "USD" else "\u20b9",
        gst_percent=GST_PERCENT,
        half_gst=f"{GST_PERCENT / 2:g}",
        fee_percent=PREMIUM_USD_FEE_PERCENT if export else PREMIUM_INR_FEE_PERCENT,
        words=amount_in_words(doc.total, doc.currency),
        watermark=_WATERMARK,
    )



async def render_pdf(doc: Invoice, payment: Payment, original: Invoice | None = None) -> bytes:
    """The document as a PDF, rendered off the event loop with the same
    locked-down fetcher and bundled fonts as résumés (nothing is fetched)."""
    from app.services.pdf import _blocked_url_fetcher, _print_fonts

    html = render_html(doc, payment, original)

    def _render() -> bytes:
        import weasyprint

        font_config, font_css = _print_fonts("sans")
        return weasyprint.HTML(string=html, url_fetcher=_blocked_url_fetcher()).write_pdf(
            stylesheets=[font_css], font_config=font_config
        )

    return await asyncio.to_thread(_render)
