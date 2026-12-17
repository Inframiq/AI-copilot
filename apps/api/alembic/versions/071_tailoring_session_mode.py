"""what a tailoring run makes

Revision ID: 071
Revises: 070
Create Date: 2026-12-17 00:00:00.000000

A job outside the person's field (JD match under 30%) is offered two smaller
runs: skills and the headline, or those plus new points. They cost different
credits, so a run the server lost has to say which it was to be refunded
right. Every run so far is "full". Covered by the table's existing grants and
row policies.
"""
from typing import Sequence, Union

from alembic import op

revision: str = "071"
down_revision: Union[str, None] = "070"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(
        "ALTER TABLE public.tailoring_sessions ADD COLUMN IF NOT EXISTS mode varchar(20) NOT NULL DEFAULT 'full'"
    )


def downgrade() -> None:
    op.execute("ALTER TABLE public.tailoring_sessions DROP COLUMN IF EXISTS mode")
