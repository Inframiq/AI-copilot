"""payments: one row per Premium order

Revision ID: 062
Revises: 061
Create Date: 2026-12-08 00:00:00.000000

Razorpay checkout (app.routers.billing). The API's alone, like every table
but career_profiles: row security on and the browser roles' grants taken
away (Supabase hands new tables to anon and authenticated by default), so
tests/test_rls_matrix holds. Kept after account deletion: payment records
are retained 8 years (Privacy Policy, Section 8).
"""
from typing import Sequence, Union

from alembic import op

revision: str = "062"
down_revision: Union[str, None] = "061"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# One DO block: the deploy runs each op.execute as a single prepared
# statement, and asyncpg refuses two commands in one.
UPGRADE_SQL = """
DO $$
BEGIN
  CREATE TABLE IF NOT EXISTS public.payments (
    id              uuid PRIMARY KEY,
    user_id         uuid NOT NULL,
    provider        varchar(20) NOT NULL DEFAULT 'razorpay',
    plan            varchar(20) NOT NULL DEFAULT 'premium',
    amount          integer NOT NULL CHECK (amount > 0),
    currency        varchar(3) NOT NULL,
    order_id        varchar(64) NOT NULL UNIQUE,
    payment_id      varchar(64) UNIQUE,
    status          varchar(20) NOT NULL DEFAULT 'created',
    refunded_amount integer NOT NULL DEFAULT 0,
    granted_at      timestamptz,
    created_at      timestamptz,
    updated_at      timestamptz
  );
  CREATE INDEX IF NOT EXISTS ix_payments_user_id ON public.payments (user_id);
  ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.payments FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.payments FROM authenticated;
  END IF;
  -- Read, add and update only: a payment record is never deleted, so the
  -- API's own login can't (its default privileges include DELETE).
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kripax_api') THEN
    REVOKE ALL ON public.payments FROM kripax_api;
    GRANT SELECT, INSERT, UPDATE ON public.payments TO kripax_api;
  END IF;
END $$;
"""

DOWNGRADE_SQL = """
DO $$
BEGIN
  DROP TABLE IF EXISTS public.payments;
END $$;
"""


def upgrade() -> None:
    op.execute(UPGRADE_SQL)


def downgrade() -> None:
    op.execute(DOWNGRADE_SQL)
