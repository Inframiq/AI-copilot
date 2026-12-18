"""support_requests.thread: earlier replies and the customer's follow-ups

Revision ID: 072
Revises: 071
Create Date: 2026-12-18 00:00:00.000000

A customer can reopen a closed or answered request with a reason instead of
raising a new one (the user, 2026-12-18). Each reopening moves the reply so
far, then the customer's reason, into this list, in order, so the whole
conversation stays on the one request. Every request so far has none.
Covered by the table's existing grants and row policies, and deleted with it.
"""
from typing import Sequence, Union

from alembic import op

revision: str = "072"
down_revision: Union[str, None] = "071"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(
        "ALTER TABLE public.support_requests ADD COLUMN IF NOT EXISTS thread jsonb NOT NULL DEFAULT '[]'::jsonb"
    )


def downgrade() -> None:
    op.execute("ALTER TABLE public.support_requests DROP COLUMN IF EXISTS thread")
