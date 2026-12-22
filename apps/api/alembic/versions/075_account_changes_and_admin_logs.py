"""subscriptions.last_change, and admin_logs: what changed on an account, and
what an admin did

Revision ID: 075
Revises: 074
Create Date: 2026-12-22 00:00:00.000000

The user, 2026-12-22. Admin's Users tab lists the accounts changed last
first, with what changed (Premium bought, ended, refunded...): two columns
on the subscription, written in the same UPDATE as the change itself.
Accounts whose Premium came from a payment before this are filled in from
it; for the rest nothing is guessed, and the tab shows when they joined.

admin_logs has a row for everything an admin does on the Admin page. The
API's login may add and read, never edit or delete, so the record stands.
account_id has no link to auth.users: the log outlives the account, and
holds no customer's name or email. Browser roles get nothing, as on every
table but career_profiles (tests/test_rls_matrix).
"""
from typing import Sequence, Union

from alembic import op

revision: str = "075"
down_revision: Union[str, None] = "074"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# One DO block: the deploy runs each op.execute as one prepared statement.
UPGRADE_SQL = """
DO $$
BEGIN
  ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS last_change varchar(40);
  ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS last_change_at timestamptz;

  UPDATE public.subscriptions s
  SET last_change = CASE WHEN p.status = 'refunded' THEN 'payment_refunded' ELSE 'premium_bought' END,
      last_change_at = CASE WHEN p.status = 'refunded' THEN p.updated_at ELSE p.granted_at END
  FROM (
    SELECT DISTINCT ON (user_id) user_id, status, granted_at, updated_at
    FROM public.payments WHERE granted_at IS NOT NULL
    ORDER BY user_id, granted_at DESC
  ) p
  WHERE s.user_id = p.user_id AND s.last_change IS NULL
    AND (p.status = 'refunded' OR (s.plan = 'premium' AND s.provider = 'razorpay'));

  CREATE TABLE IF NOT EXISTS public.admin_logs (
    id          uuid PRIMARY KEY,
    admin_id    uuid NOT NULL,
    admin_email varchar(320) NOT NULL,
    action      varchar(40) NOT NULL,
    account_id  uuid,
    detail      text,
    created_at  timestamptz NOT NULL
  );
  CREATE INDEX IF NOT EXISTS ix_admin_logs_created_at ON public.admin_logs (created_at);

  ALTER TABLE public.admin_logs ENABLE ROW LEVEL SECURITY;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.admin_logs FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.admin_logs FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kripax_api') THEN
    REVOKE ALL ON public.admin_logs FROM kripax_api;
    GRANT SELECT, INSERT ON public.admin_logs TO kripax_api;
  END IF;
END $$;
"""

DOWNGRADE_SQL = """
DO $$
BEGIN
  DROP TABLE IF EXISTS public.admin_logs;
  ALTER TABLE public.subscriptions DROP COLUMN IF EXISTS last_change_at;
  ALTER TABLE public.subscriptions DROP COLUMN IF EXISTS last_change;
END $$;
"""


def upgrade() -> None:
    op.execute(UPGRADE_SQL)


def downgrade() -> None:
    op.execute(DOWNGRADE_SQL)
