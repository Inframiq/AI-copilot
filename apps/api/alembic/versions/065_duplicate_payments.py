"""duplicate_payments: a second payment on an order that already added Premium

Revision ID: 065
Revises: 064
Create Date: 2026-12-09 00:00:00.000000

app.core.billing.note_duplicate: Razorpay captured a payment for an order
whose Premium another payment already added - a bank confirming an earlier
attempt late. The customer paid twice and got one period, so the owner
refunds it from the Razorpay Dashboard; nothing here moves money (the user,
2026-12-09). A refund webhook for that payment marks it refunded. A payment
record: kept after account deletion like payments (never linked to
auth.users), and the API's login may read, add and update but never delete.
Browser roles get nothing, as on every table but career_profiles
(tests/test_rls_matrix).
"""
from typing import Sequence, Union

from alembic import op

revision: str = "065"
down_revision: Union[str, None] = "064"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# One DO block: the deploy runs each op.execute as one prepared statement.
UPGRADE_SQL = """
DO $$
BEGIN
  CREATE TABLE IF NOT EXISTS public.duplicate_payments (
    id              uuid PRIMARY KEY,
    order_row_id    uuid NOT NULL REFERENCES public.payments (id),
    user_id         uuid NOT NULL,
    order_id        varchar(64) NOT NULL,
    payment_id      varchar(64) NOT NULL UNIQUE,
    amount          integer NOT NULL CHECK (amount > 0),
    currency        varchar(3) NOT NULL,
    mode            varchar(4) NOT NULL,
    detected_at     timestamptz NOT NULL,
    refunded_amount integer NOT NULL DEFAULT 0,
    resolved_at     timestamptz,
    resolution_note text
  );
  CREATE INDEX IF NOT EXISTS ix_duplicate_payments_user_id ON public.duplicate_payments (user_id);

  ALTER TABLE public.duplicate_payments ENABLE ROW LEVEL SECURITY;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.duplicate_payments FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.duplicate_payments FROM authenticated;
  END IF;
  -- A payment record is never deleted.
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kripax_api') THEN
    REVOKE ALL ON public.duplicate_payments FROM kripax_api;
    GRANT SELECT, INSERT, UPDATE ON public.duplicate_payments TO kripax_api;
  END IF;
END $$;
"""

DOWNGRADE_SQL = """
DO $$
BEGIN
  DROP TABLE IF EXISTS public.duplicate_payments;
END $$;
"""


def upgrade() -> None:
    op.execute(UPGRADE_SQL)


def downgrade() -> None:
    op.execute(DOWNGRADE_SQL)
