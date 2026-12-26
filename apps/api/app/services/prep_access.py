"""Interview prep is Premium's (the user, 2026-12-26): making questions,
reading and practicing them, and follow-up answers.

Decided here, on the server; the pages only show it. A set made before, or
before Premium ended, is kept as it is and opens again with Premium.
"""
import uuid

from fastapi import Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.credits import PAUSED, PAUSED_DETAIL, has_premium, resolve_subscription
from app.core.security import get_current_user
from app.db.session import get_db

PREMIUM_ONLY = "Interview prep is part of Premium. Questions already made are kept."


async def prep_refusal(user=Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> str | None:
    """Why this account can't use interview prep now, or None. Commits, so a
    period found to be over is saved and the route starts its own transaction
    (read_from_one_snapshot has to be a transaction's first statement)."""
    sub = await resolve_subscription(db, uuid.UUID(user["sub"]), user.get("email"))
    why = None if has_premium(sub) else PAUSED_DETAIL if sub.status == PAUSED else PREMIUM_ONLY
    await db.commit()
    return why


async def require_prep(why: str | None = Depends(prep_refusal)) -> None:
    if why:
        raise HTTPException(status_code=403, detail=why)
