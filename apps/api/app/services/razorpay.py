"""Razorpay's Orders and Payments APIs, and its two signatures.

Server to server only (Basic auth with the key id and secret); the browser
only ever gets the public key id and an order id. Nothing here logs a
secret, a signature or a request body.

Docs followed (Standard Checkout, integration steps):
  1. an order is made here for every payment;
  5. the checkout's signature is checked here, against the order id this
     server stored - never the one the browser sends back;
  6. the payment's status is read back from Razorpay before anything is
     delivered, and webhooks are checked with their own secret.
"""
from __future__ import annotations

import hashlib
import hmac
import re

import httpx

from app.core.config import settings

API = "https://api.razorpay.com/v1"
_TIMEOUT = httpx.Timeout(15.0)

# Razorpay's ids: a prefix and an underscore, then letters and digits.
# Checked before an id goes into a URL or a lookup.
ORDER_ID = re.compile(r"^order_[A-Za-z0-9]{6,40}$")
PAYMENT_ID = re.compile(r"^pay_[A-Za-z0-9]{6,40}$")
SIGNATURE = re.compile(r"^[0-9a-f]{64}$")
DISPUTE_ID = re.compile(r"^disp_[A-Za-z0-9]{6,40}$")


class RazorpayError(Exception):
    """Razorpay couldn't be reached, or refused the request."""


def configured() -> bool:
    return bool(settings.razorpay_key_id and settings.razorpay_key_secret)


def live_mode() -> bool:
    """True only with a live key: every other key takes no real money."""
    return settings.razorpay_key_id.startswith("rzp_live_")


def _hmac(secret: str, message: bytes) -> str:
    return hmac.new(secret.encode(), message, hashlib.sha256).hexdigest()


def payment_signature_ok(order_id: str, payment_id: str, signature: str) -> bool:
    """Checkout's signature: HMAC-SHA256 of "order_id|payment_id" with the
    key secret. *order_id* must be the one this server stored."""
    if not (configured() and ORDER_ID.match(order_id) and PAYMENT_ID.match(payment_id)
            and isinstance(signature, str) and SIGNATURE.match(signature)):
        return False
    expected = _hmac(settings.razorpay_key_secret, f"{order_id}|{payment_id}".encode())
    return hmac.compare_digest(expected, signature)


def webhook_signature_ok(body: bytes, signature: str | None) -> bool:
    """A webhook's X-Razorpay-Signature: HMAC-SHA256 of the raw body with
    the webhook secret (not the key secret)."""
    if not settings.razorpay_webhook_secret or not signature or not SIGNATURE.match(signature):
        return False
    return hmac.compare_digest(_hmac(settings.razorpay_webhook_secret, body), signature)


async def _call(method: str, path: str, json: dict | None = None) -> dict:
    if not configured():
        raise RazorpayError("Razorpay is not configured.")
    try:
        async with httpx.AsyncClient(
            base_url=API, auth=(settings.razorpay_key_id, settings.razorpay_key_secret), timeout=_TIMEOUT,
        ) as client:
            response = await client.request(method, path, json=json)
    except httpx.HTTPError as exc:
        raise RazorpayError(f"Razorpay unreachable ({type(exc).__name__}).") from None
    if response.status_code >= 400:
        # Razorpay's own error code only: its description can echo input.
        try:
            code = response.json().get("error", {}).get("code", "")
        except ValueError:
            code = ""
        raise RazorpayError(f"Razorpay refused {method} {path.split('/')[1]}: {response.status_code} {code}".strip())
    return response.json()


async def create_order(amount: int, currency: str, receipt: str, notes: dict[str, str]) -> dict:
    """POST /orders. *amount* in the smallest unit; no partial payments."""
    order = await _call("POST", "/orders", {
        "amount": amount, "currency": currency, "receipt": receipt[:40], "notes": notes,
    })
    if order.get("amount") != amount or order.get("currency") != currency or not ORDER_ID.match(str(order.get("id", ""))):
        raise RazorpayError("Razorpay returned an order that doesn't match the request.")
    return order


async def fetch_payment(payment_id: str) -> dict:
    if not PAYMENT_ID.match(payment_id):
        raise RazorpayError("Not a payment id.")
    return await _call("GET", f"/payments/{payment_id}")


async def fetch_dispute(dispute_id: str) -> dict:
    """GET /disputes/{id}: a chargeback as it stands now."""
    if not DISPUTE_ID.match(dispute_id):
        raise RazorpayError("Not a dispute id.")
    return await _call("GET", f"/disputes/{dispute_id}")


async def order_payments(order_id: str) -> list[dict]:
    """GET /orders/{id}/payments: every attempt at paying this order."""
    if not ORDER_ID.match(order_id):
        raise RazorpayError("Not an order id.")
    return (await _call("GET", f"/orders/{order_id}/payments")).get("items", [])


async def capture_payment(payment_id: str, amount: int, currency: str) -> dict:
    """POST /payments/{id}/capture, for an account without auto-capture: an
    authorized payment that isn't captured is refunded by Razorpay."""
    if not PAYMENT_ID.match(payment_id):
        raise RazorpayError("Not a payment id.")
    return await _call("POST", f"/payments/{payment_id}/capture", {"amount": amount, "currency": currency})
