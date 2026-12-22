"""resume_improvements: one row per Improve Resume run

Revision ID: 074
Revises: 073
Create Date: 2026-12-22 00:00:00.000000

Rewording a résumé without a job (the user, 2026-12-22). A run is paid for
when it starts and works in the background, so it needs a row to be found
again by, and to be refunded by if the server loses it. Deleted with the
account. The résumé it read, and the one saved from it, can be deleted on
their own: `result` holds its own copy. Browser roles get nothing, as on
every table but career_profiles (tests/test_rls_matrix).
"""
from typing import Sequence, Union

from alembic import op

revision: str = "074"
down_revision: Union[str, None] = "073"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# One DO block: the deploy runs each op.execute as one prepared statement.
UPGRADE_SQL = """
DO $$
BEGIN
  CREATE TABLE IF NOT EXISTS public.resume_improvements (
    id              uuid PRIMARY KEY,
    user_id         uuid NOT NULL,
    resume_id       uuid REFERENCES public.resumes(id) ON DELETE SET NULL,
    saved_resume_id uuid REFERENCES public.resumes(id) ON DELETE SET NULL,
    fingerprint     varchar(64) NOT NULL,
    status          varchar(20) NOT NULL CHECK (status IN ('pending', 'completed', 'failed', 'nothing')),
    source          jsonb NOT NULL,
    result          jsonb,
    created_at      timestamptz NOT NULL
  );
  CREATE INDEX IF NOT EXISTS ix_resume_improvements_user_id ON public.resume_improvements (user_id);

  IF to_regclass('auth.users') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.resume_improvements'::regclass AND conname = 'resume_improvements_user_id_fkey'
  ) THEN
    ALTER TABLE public.resume_improvements ADD CONSTRAINT resume_improvements_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;

  ALTER TABLE public.resume_improvements ENABLE ROW LEVEL SECURITY;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.resume_improvements FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.resume_improvements FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kripax_api') THEN
    REVOKE ALL ON public.resume_improvements FROM kripax_api;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.resume_improvements TO kripax_api;
  END IF;
END $$;
"""

DOWNGRADE_SQL = """
DO $$
BEGIN
  DROP TABLE IF EXISTS public.resume_improvements;
END $$;
"""


def upgrade() -> None:
    op.execute(UPGRADE_SQL)


def downgrade() -> None:
    op.execute(DOWNGRADE_SQL)
