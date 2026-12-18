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

from app.core.config import settings

TOKEN = re.compile(r"^([A-Z]{2})\.(\d{10})\.([0-9a-f]{64})$")
# The web app gives tokens 15 minutes; a little more for clock drift.
MAX_AHEAD_S = 20 * 60
INDIA = "IN"


def usd_on() -> bool:
    """Dollar checkout is open: switched on, the LUT's ARN is set (export
    invoices print it) and the country can be trusted."""
    return bool(settings.usd_checkout and settings.export_lut_arn.strip() and settings.region_signing_secret)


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
