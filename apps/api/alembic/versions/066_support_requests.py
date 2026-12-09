"""support_requests: questions and issues customers raise in the app

Revision ID: 066
Revises: 065
Create Date: 2026-12-09 00:00:00.000000

app.routers.support: what a signed-in customer asks, and the reply. The
rows belong to the account: user_id is linked to auth.users with ON DELETE
CASCADE, as migration 044 does for every such table, and account deletion
(routers/me.py) removes them too. Browser roles get nothing, as on every
table but career_profiles (tests/test_rls_matrix).
"""
from typing import Sequence, Union

from alembic import op

revision: str = "066"
down_revision: Union[str, None] = "065"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# One DO block: the deploy runs each op.execute as one prepared statement.
UPGRADE_SQL = """
DO $$
BEGIN
  CREATE TABLE IF NOT EXISTS public.support_requests (
    id            uuid PRIMARY KEY,
    user_id       uuid NOT NULL,
    email         varchar(320),
    category      varchar(20) NOT NULL CHECK (category IN ('payment', 'account', 'credits', 'bug', 'other')),
    message       text NOT NULL,
    page          varchar(255),
    status        varchar(20) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'answered', 'closed')),
    reply         text,
    replied_at    timestamptz,
    reply_seen_at timestamptz,
    created_at    timestamptz NOT NULL,
    updated_at    timestamptz NOT NULL
  );
  CREATE INDEX IF NOT EXISTS ix_support_requests_user_id ON public.support_requests (user_id);
  CREATE INDEX IF NOT EXISTS ix_support_requests_status ON public.support_requests (status);

  IF to_regclass('auth.users') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.support_requests'::regclass AND conname = 'support_requests_user_id_fkey'
  ) THEN
    ALTER TABLE public.support_requests ADD CONSTRAINT support_requests_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;

  ALTER TABLE public.support_requests ENABLE ROW LEVEL SECURITY;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.support_requests FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.support_requests FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kripax_api') THEN
    REVOKE ALL ON public.support_requests FROM kripax_api;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.support_requests TO kripax_api;
  END IF;
END $$;
"""

DOWNGRADE_SQL = """
DO $$
BEGIN
  DROP TABLE IF EXISTS public.support_requests;
END $$;
"""


def upgrade() -> None:
    op.execute(UPGRADE_SQL)


def downgrade() -> None:
    op.execute(DOWNGRADE_SQL)
