"""The record of what admins do on the Admin page (its Logs tab; the user,
2026-12-22). Every admin route that changes something calls log_action
before it commits, so the change and its record are saved together or not
at all (tests/test_admin_logs.py checks none is left out).

A customer is recorded by account id alone: names and emails are looked up
when the log is read, so none is left behind by a deleted account.
"""
import uuid
from datetime import datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.invoicing import IST
from app.db.models import AdminLog


def india_day(at: datetime) -> str:
    day = at.astimezone(IST)
    return f"{day.day} {day:%b %Y}"


def log_action(
    db: AsyncSession, admin: dict, action: str, account_id: uuid.UUID | None = None, detail: str | None = None
) -> None:
    """Part of the caller's transaction. *admin* is require_admin's user."""
    db.add(AdminLog(
        admin_id=uuid.UUID(admin["sub"]), admin_email=admin["email"], action=action,
        account_id=account_id, detail=detail,
    ))
