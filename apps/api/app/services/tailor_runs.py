"""Tailoring runs the server lost.

A run is charged when it starts and works in the background (routers/ai.py).
A restart in the middle, a deploy for one, left its row "pending" for good
and its credits spent. Whoever comes across one gives it up: failed, and
refunded once.
"""
from __future__ import annotations

import uuid
from datetime import timedelta

from sqlalchemy import select, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.credits import refund_credits
from app.db.models import TailoringSession, utcnow

# The priced action each kind of run is charged as, and refunded as.
RUN_ACTIONS = {"full": "tailor", "basics": "tailor_basics", "new_points": "tailor_new_points"}

# How long a pending tailor counts as still running: well past the longest
# run (a long résumé with a company's first research, ~110s), under the
# time a lost run would hold the button.
RUNNING_WINDOW = timedelta(minutes=6)
# Older than this, a pending row is history, not a run to settle.
_SETTLED_AFTER = timedelta(days=7)


def _lost(user_id: uuid.UUID):
    now = utcnow()
    return (
        TailoringSession.user_id == user_id,
        TailoringSession.status == "pending",
        TailoringSession.created_at <= now - RUNNING_WINDOW,
        TailoringSession.created_at > now - _SETTLED_AFTER,
    )


async def give_up_lost_runs(db: AsyncSession, user_id: uuid.UUID) -> bool:
    """Fails and refunds this user's lost runs. The status changes in one
    conditional UPDATE, so two requests (or the run failing late) can't
    refund one twice. Ends the caller's transaction when there is one to
    settle, so call it after the caller's own reads. True if any was."""
    found = (await db.execute(select(TailoringSession.id).where(*_lost(user_id)).limit(1))).scalar_one_or_none()
    if found is None:
        return False
    await db.commit()
    lost = (
        await db.execute(
            update(TailoringSession).where(*_lost(user_id)).values(status="failed")
            .returning(TailoringSession.mode).execution_options(synchronize_session=False)
        )
    ).scalars().all()
    for mode in lost:
        await refund_credits(db, user_id, RUN_ACTIONS[mode])
    await db.commit()
    return bool(lost)


async def one_start_at_a_time(db: AsyncSession, user_id: uuid.UUID) -> None:
    """Before a run is looked for and charged: lost runs are settled, and
    starts by the same user queue (a lock held until the new run's row
    commits). Two at once used to both find nothing running, and each
    charged for a run."""
    await give_up_lost_runs(db, user_id)
    await db.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"), {"key": f"kripax:tailor-start:{user_id}"}
    )


async def fail_run(db: AsyncSession, session_id: uuid.UUID) -> bool:
    """Marks a run failed. True when its credits are the caller's to give
    back: not when it was given up on, and refunded, before it failed. A run
    whose job was deleted meanwhile has no row, and nobody has refunded it."""
    mine = (
        await db.execute(
            update(TailoringSession)
            .where(TailoringSession.id == session_id, TailoringSession.status == "pending")
            .values(status="failed").returning(TailoringSession.id)
            .execution_options(synchronize_session=False)
        )
    ).scalar_one_or_none()
    if mine is not None:
        return True
    return (
        await db.execute(select(TailoringSession.id).where(TailoringSession.id == session_id))
    ).scalar_one_or_none() is None
