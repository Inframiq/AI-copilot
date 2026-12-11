"""coupons: discount codes the admin makes, used at checkout

Revision ID: 069
Revises: 068
Create Date: 2026-12-11 00:00:00.000000

app.core.coupons (the user, 2026-12-11): a coupon has a name and a code
and takes either a percentage or a flat amount off Premium's base price,
before the processing fee and GST are worked out. The admin can switch it
off, give it an expiry date, cap its total uses and allow it once per
account. Never down to nothing: at least Rs 1 of the base is always paid
through Razorpay.

The coupon's rows belong to nobody, so no user_id and no link to an
account. A payment keeps the code and the discount it was made with
(payments.coupon_code, payments.discount), so deleting a coupon never
changes a payment or its invoice; payments.coupon_id has no foreign key,
like everything on payments (it is retained 8 years, migration 062).
The invoice prints the discount (invoices.discount, invoices.coupon_code).
Columns on payments and invoices are covered by the API login's existing
grants there (migrations 062, 063). Browser roles get nothing.
"""
from typing import Sequence, Union

from alembic import op

revision: str = "069"
down_revision: Union[str, None] = "068"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# One DO block: the deploy runs each op.execute as one prepared statement.
UPGRADE_SQL = """
DO $$
BEGIN
  CREATE TABLE IF NOT EXISTS public.coupons (
    id               uuid PRIMARY KEY,
    name             varchar(80) NOT NULL,
    code             varchar(32) NOT NULL,
    discount_type    varchar(8) NOT NULL CHECK (discount_type IN ('percent', 'flat')),
    discount_value   integer NOT NULL CHECK (discount_value > 0),
    active           boolean NOT NULL DEFAULT true,
    expires_at       timestamptz,
    max_uses         integer CHECK (max_uses IS NULL OR max_uses > 0),
    once_per_account boolean NOT NULL DEFAULT true,
    created_at       timestamptz NOT NULL,
    updated_at       timestamptz NOT NULL
  );
  CREATE UNIQUE INDEX IF NOT EXISTS uq_coupons_code ON public.coupons (code);

  ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.coupons FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.coupons FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kripax_api') THEN
    REVOKE ALL ON public.coupons FROM kripax_api;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.coupons TO kripax_api;
  END IF;

  ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS coupon_id uuid;
  ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS coupon_code varchar(32);
  ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS discount integer NOT NULL DEFAULT 0;
  CREATE INDEX IF NOT EXISTS ix_payments_coupon_id ON public.payments (coupon_id);

  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS discount integer NOT NULL DEFAULT 0;
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS coupon_code varchar(32);
END $$;
"""

DOWNGRADE_SQL = """
DO $$
BEGIN
  ALTER TABLE public.invoices DROP COLUMN IF EXISTS coupon_code;
  ALTER TABLE public.invoices DROP COLUMN IF EXISTS discount;
  DROP INDEX IF EXISTS public.ix_payments_coupon_id;
  ALTER TABLE public.payments DROP COLUMN IF EXISTS discount;
  ALTER TABLE public.payments DROP COLUMN IF EXISTS coupon_code;
  ALTER TABLE public.payments DROP COLUMN IF EXISTS coupon_id;
  DROP TABLE IF EXISTS public.coupons;
END $$;
"""


def upgrade() -> None:
    op.execute(UPGRADE_SQL)


def downgrade() -> None:
    op.execute(DOWNGRADE_SQL)
