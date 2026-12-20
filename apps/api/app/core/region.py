"""Which currency Premium is sold in, by where the buyer is (the user,
2026-12-18): India pays in rupees, everywhere else in US dollars, with no
toggle to choose. The web app signs the country Vercel saw the visitor
come from (apps/web/app/price-region); only a token signed with
region_signing_secret and not yet expired counts. Anything else - no
token, a forged or old one, India, or dollars not switched on - is rupees.

Location alone can be wrong (a VPN), so a dollar payment is also checked
against the card: one issued in India is never captured or granted
(app.core.billing.settle).
"""
from __future__ import annotations

import hashlib
import hmac
import re
import time
from datetime import date, datetime, timedelta, timezone

from app.core.config import settings

TOKEN = re.compile(r"^([A-Z]{2})\.(\d{10})\.([0-9a-f]{64})$")
# The web app gives tokens 15 minutes; a little more for clock drift.
MAX_AHEAD_S = 20 * 60
INDIA = "IN"


IST = timezone(timedelta(hours=5, minutes=30))
# Admin warns this many days before the LUT's last day.
LUT_WARN_DAYS = 30


def today_ist(now: datetime | None = None) -> date:
    return (now or datetime.now(timezone.utc)).astimezone(IST).date()


def lut_covers(day: date) -> bool:
    """The LUT on file covers *day*, a date in India: its ARN is set and
    *day* is not past its last day (export_lut_valid_to). A LUT lasts one
    financial year, so each April needs a new ARN and date."""
    valid_to = settings.export_lut_valid_to
    return bool(settings.export_lut_arn.strip()) and valid_to is not None and day <= valid_to


def usd_on(now: datetime | None = None) -> bool:
    """Dollar checkout is open: switched on, a LUT covers today (export
    invoices print its ARN) and the country can be trusted."""
    return bool(settings.usd_checkout and settings.region_signing_secret and lut_covers(today_ist(now)))


def lut_alert(now: datetime | None = None) -> tuple[str, str] | None:
    """(level, message) for Admin while dollar checkout is switched on:
    "error" when it is closed anyway, "warning" in the LUT's last
    LUT_WARN_DAYS days. None otherwise."""
    if not settings.usd_checkout:
        return None
    renew = "File the next LUT, then set EXPORT_LUT_ARN and EXPORT_LUT_VALID_TO on Render."
    valid_to = settings.export_lut_valid_to
    if not settings.export_lut_arn.strip():
        return "error", "US dollar checkout is off: EXPORT_LUT_ARN is not set on Render."
    if valid_to is None:
        return "error", "US dollar checkout is off: EXPORT_LUT_VALID_TO (the LUT's last day) is not set on Render."
    if not settings.region_signing_secret:
        return "error", "US dollar checkout is off: REGION_SIGNING_SECRET is not set on Render."
    end = f"{valid_to.day} {valid_to:%b %Y}"
    left = (valid_to - today_ist(now)).days
    if left < 0:
        return "error", f"US dollar checkout is off: the LUT ended on {end}. {renew}"
    if left < LUT_WARN_DAYS:
        days = "today is its last day" if left == 0 else f"{left} day{'s' if left != 1 else ''} left"
        return "warning", f"The LUT ends on {end} ({days}). After that, US dollar checkout stops. {renew}"
    return None


def country_from(token: str | None, now: float | None = None) -> str | None:
    """The two-letter country *token* vouches for, or None."""
    secret = settings.region_signing_secret
    match = TOKEN.match(token or "")
    if not secret or match is None:
        return None
    country, expires, sig = match.groups()
    body = f"{country}.{expires}".encode()
    if not hmac.compare_digest(hmac.new(secret.encode(), body, hashlib.sha256).hexdigest(), sig):
        return None
    now = time.time() if now is None else now
    if not now < int(expires) <= now + MAX_AHEAD_S:
        return None
    return country


def currency_for(token: str | None) -> tuple[str, str | None]:
    """("USD", country) for a buyer outside India when dollars are on;
    otherwise ("INR", None)."""
    country = country_from(token)
    if usd_on() and country is not None and country != INDIA:
        return "USD", country
    return "INR", None
