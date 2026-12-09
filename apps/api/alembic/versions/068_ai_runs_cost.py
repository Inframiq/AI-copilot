"""ai_runs.cost_usd: what each AI run's model calls cost

Revision ID: 068
Revises: 067
Create Date: 2026-12-10 00:00:00.000000

The user, 2026-12-10: Admin's Analytics shows the money spent on parsing
(reading uploaded résumés), counts for everything else. Priced when the run
is recorded (app.core.usage), at list prices. Runs recorded before this
have none (NULL). Grants are unchanged: the column is on a table the API
already reads, adds to and updates.
"""
from typing import Sequence, Union

from alembic import op

revision: str = "068"
down_revision: Union[str, None] = "067"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

UPGRADE_SQL = """
DO $$
BEGIN
  ALTER TABLE public.ai_runs ADD COLUMN IF NOT EXISTS cost_usd double precision;
END $$;
"""

DOWNGRADE_SQL = """
DO $$
BEGIN
  ALTER TABLE public.ai_runs DROP COLUMN IF EXISTS cost_usd;
END $$;
"""


def upgrade() -> None:
    op.execute(UPGRADE_SQL)


def downgrade() -> None:
    op.execute(DOWNGRADE_SQL)
