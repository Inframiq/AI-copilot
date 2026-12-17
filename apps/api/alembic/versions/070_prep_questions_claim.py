"""a job's interview questions being made right now

Revision ID: 070
Revises: 069
Create Date: 2026-12-17 00:00:00.000000

When a set of questions started being made for a job, and null when none is:
JobDescription.prep_claimed_at. A second request for the same job (a refresh
mid-way and another press, a reply lost on the way, another tab) used to make
and charge for a second set, and a set the server lost mid-write kept its
credits. prep_followups.claimed_at already does this for follow-up answers.
Covered by the table's existing grants and row policies.
"""
from typing import Sequence, Union

from alembic import op

revision: str = "070"
down_revision: Union[str, None] = "069"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("ALTER TABLE public.job_descriptions ADD COLUMN IF NOT EXISTS prep_claimed_at timestamptz")


def downgrade() -> None:
    op.execute("ALTER TABLE public.job_descriptions DROP COLUMN IF EXISTS prep_claimed_at")
