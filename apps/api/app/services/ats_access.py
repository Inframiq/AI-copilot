"""Who sees what of an ATS Checker result, and what it costs.

The user's rule (2026-12-14): everyone gets the score, the full report is
Premium's, and a check costs credits on every plan.

A locked report carries the score, the areas' points and how many things
there are to fix. What they are, where, and the text an ATS reads are left
out here, on the server, not hidden by the page.

The file isn't kept, so opening the full report after upgrading means
checking it again. The locked answer comes with a receipt, signed for this
account and exactly what was checked, that makes that second check free.
"""
import asyncio
import hashlib
import hmac
import time
from collections.abc import Callable
from contextlib import asynccontextmanager

from fastapi import HTTPException, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.credits import has_premium, resolve_subscription, spend_credits

ACTION = "ats_check"
RECEIPT_SECONDS = 24 * 60 * 60
# Never charged again in silence: the page asks for a new check instead.
RECEIPT_REFUSED = "This check can't be reopened. Run it again."


def fingerprint(*parts: bytes | str) -> str:
    """What was checked, as one hash."""
    h = hashlib.sha256()
    for part in parts:
        data = part.encode("utf-8") if isinstance(part, str) else part
        h.update(len(data).to_bytes(8, "big") + data)
    return h.hexdigest()


def _sign(user_id, checked: str, expires: int) -> str:
    key = ("kripax-ats-receipt:v1:" + settings.supabase_jwt_secret).encode()
    return hmac.new(key, f"{user_id}|{checked}|{expires}".encode(), hashlib.sha256).hexdigest()


def make_receipt(user_id, checked: str) -> str:
    expires = int(time.time()) + RECEIPT_SECONDS
    return f"{expires}.{_sign(user_id, checked, expires)}"


def require_receipt(receipt: str, user_id, checked: str) -> None:
    """409 unless *receipt* was given to this account for exactly this."""
    expires, _, signature = receipt.partition(".")
    if expires.isascii() and expires.isdigit() and len(expires) <= 12 and int(expires) >= time.time():
        if hmac.compare_digest(_sign(user_id, checked, int(expires)).encode(), signature.encode()):
            return
    raise HTTPException(status_code=409, detail=RECEIPT_REFUSED)


def _unreadable(report: dict) -> bool:
    return any(f["id"] == "no-text" for c in report["checks"] for f in c["findings"])


@asynccontextmanager
async def watch(request: Request):
    """Yields a function saying whether the caller has gone: the check was
    cancelled, or the page closed. Start it once the request's body is read.

    Not request.is_disconnected(): it looks for an instant, too short for the
    news to come through this app's middleware, and always said no."""
    news = asyncio.create_task(request.receive())

    def left() -> bool:
        return (
            news.done() and not news.cancelled() and news.exception() is None
            and news.result()["type"] == "http.disconnect"
        )

    try:
        yield left
    finally:
        # Before the answer is sent: that listens for the same news.
        news.cancel()
        await asyncio.gather(news, return_exceptions=True)


async def deliver(
    left: Callable[[], bool], db: AsyncSession, user_id, email: str | None, checked: str, result: dict, receipt: str | None,
) -> dict:
    """*result* ({"text", "page_count", "report"}) as this account may see it,
    charged for unless a receipt already paid. *receipt* must have been
    through require_receipt. Charged only here, once the check has worked, so
    nothing is ever refunded. A check cancelled before that (the X on the
    page closes the connection: *left*, from watch) has nobody to deliver to and costs nothing.

    A scan costs nothing and locks nothing: nothing in it could be checked."""
    if left():
        raise HTTPException(status_code=499, detail="The check was cancelled.")
    if _unreadable(result["report"]):
        return {**result, "locked": False, "receipt": None}
    if receipt:
        sub = await resolve_subscription(db, user_id, email)
    else:
        sub = await spend_credits(db, user_id, ACTION, email=email)
    full = has_premium(sub)
    await db.commit()
    if full:
        return {**result, "locked": False, "receipt": None}
    return {
        "text": "",
        "page_count": result["page_count"],
        "report": {**result["report"], "checks": [], "tips": []},
        "locked": True,
        "receipt": receipt or make_receipt(user_id, checked),
    }


async def export_findings(db: AsyncSession, user_id, email: str | None, result: dict) -> dict:
    """The Studio's free check of its export ({"text", "findings",
    "page_count"}) as this account may see it. What an ATS would lose shows
    on every plan (the user, 2026-12-14); on Free the rest is a count."""
    if has_premium(await resolve_subscription(db, user_id, email)):
        return {**result, "locked": False, "more": 0}
    errors = [f for f in result["findings"] if f["level"] == "error"]
    return {
        "text": "", "findings": errors, "page_count": result["page_count"],
        "locked": True, "more": len(result["findings"]) - len(errors),
    }
