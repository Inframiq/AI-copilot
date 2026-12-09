"""ai_runs: one row per AI action that called the model, and whether it delivered

Revision ID: 067
Revises: 066
Create Date: 2026-12-09 00:00:00.000000

For Admin's Analytics tab (the user, 2026-12-09: how many tailors, cover
letters and the rest the API is paying for). app.core.usage writes a row
when an action's model calls end and marks it failed if the action is
refunded. No user_id, nothing personal: counts only, kept when an account
is deleted. The API's login may read, add and update (a run turns failed),
never delete. Browser roles get nothing, as on every table but
career_profiles (tests/test_rls_matrix).
"""
from typing import Sequence, Union

from alembic import op

revision: str = "067"
down_revision: Union[str, None] = "066"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# One DO block: the deploy runs each op.execute as one prepared statement.
UPGRADE_SQL = """
DO $$
BEGIN
  CREATE TABLE IF NOT EXISTS public.ai_runs (
    id         uuid PRIMARY KEY,
    action     varchar(40) NOT NULL,
    outcome    varchar(12) NOT NULL CHECK (outcome IN ('delivered', 'failed')),
    calls      integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL
  );
  CREATE INDEX IF NOT EXISTS ix_ai_runs_created_at ON public.ai_runs (created_at);

  ALTER TABLE public.ai_runs ENABLE ROW LEVEL SECURITY;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.ai_runs FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.ai_runs FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kripax_api') THEN
    REVOKE ALL ON public.ai_runs FROM kripax_api;
    GRANT SELECT, INSERT, UPDATE ON public.ai_runs TO kripax_api;
  END IF;
END $$;
"""

DOWNGRADE_SQL = """
DO $$
BEGIN
  DROP TABLE IF EXISTS public.ai_runs;
END $$;
"""


def upgrade() -> None:
    op.execute(UPGRADE_SQL)


def downgrade() -> None:
    op.execute(DOWNGRADE_SQL)
