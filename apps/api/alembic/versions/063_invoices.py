"""invoices: a GST tax invoice for every payment, a credit note for every refund

Revision ID: 063
Revises: 062
Create Date: 2026-12-08 00:00:00.000000

app.core.invoicing. Invoices are issued once and never changed or
deleted: the API's login may only read and add them. Numbered without
gaps per financial year and series (invoice_counters); kept after account
deletion like payments (Privacy Policy, Section 8). Browser roles get
nothing, as on every table but career_profiles (tests/test_rls_matrix).

payments gains the billing details taken when the order was made (who the
invoice is to, and an optional business GSTIN) and whether it was a test
or live payment, which decides the invoice series.
"""
from typing import Sequence, Union

from alembic import op

revision: str = "063"
down_revision: Union[str, None] = "062"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# One DO block: the deploy runs each op.execute as one prepared statement.
UPGRADE_SQL = """
DO $$
BEGIN
  ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS mode varchar(4) NOT NULL DEFAULT 'test';
  ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS billing_name varchar(200);
  ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS billing_email varchar(320);
  ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS billing_gstin varchar(15);
  ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS billing_business_name varchar(200);

  CREATE TABLE IF NOT EXISTS public.invoice_counters (
    series varchar(24) PRIMARY KEY,
    last   integer NOT NULL
  );

  CREATE TABLE IF NOT EXISTS public.invoices (
    id                     uuid PRIMARY KEY,
    user_id                uuid NOT NULL,
    payment_id             uuid NOT NULL REFERENCES public.payments (id),
    kind                   varchar(12) NOT NULL CHECK (kind IN ('invoice', 'credit_note')),
    number                 varchar(16) NOT NULL UNIQUE,
    refers_to              varchar(16),
    issued_at              timestamptz NOT NULL,
    customer_name          varchar(200),
    customer_email         varchar(320),
    customer_gstin         varchar(15),
    customer_business_name varchar(200),
    supply_state_code      varchar(2) NOT NULL,
    description            varchar(200) NOT NULL,
    sac                    varchar(8),
    base                   integer NOT NULL,
    fee                    integer NOT NULL,
    taxable                integer NOT NULL,
    cgst                   integer NOT NULL,
    sgst                   integer NOT NULL,
    igst                   integer NOT NULL,
    total                  integer NOT NULL CHECK (total > 0),
    currency               varchar(3) NOT NULL
  );
  CREATE INDEX IF NOT EXISTS ix_invoices_user_id ON public.invoices (user_id);
  CREATE UNIQUE INDEX IF NOT EXISTS uq_invoices_one_per_payment
    ON public.invoices (payment_id) WHERE kind = 'invoice';

  ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.invoice_counters ENABLE ROW LEVEL SECURITY;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.invoices FROM anon;
    REVOKE ALL ON public.invoice_counters FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.invoices FROM authenticated;
    REVOKE ALL ON public.invoice_counters FROM authenticated;
  END IF;
  -- An issued invoice is never changed or deleted.
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kripax_api') THEN
    REVOKE ALL ON public.invoices FROM kripax_api;
    GRANT SELECT, INSERT ON public.invoices TO kripax_api;
    REVOKE ALL ON public.invoice_counters FROM kripax_api;
    GRANT SELECT, INSERT, UPDATE ON public.invoice_counters TO kripax_api;
  END IF;
END $$;
"""

DOWNGRADE_SQL = """
DO $$
BEGIN
  DROP TABLE IF EXISTS public.invoices;
  DROP TABLE IF EXISTS public.invoice_counters;
  ALTER TABLE public.payments DROP COLUMN IF EXISTS billing_business_name;
  ALTER TABLE public.payments DROP COLUMN IF EXISTS billing_gstin;
  ALTER TABLE public.payments DROP COLUMN IF EXISTS billing_email;
  ALTER TABLE public.payments DROP COLUMN IF EXISTS billing_name;
  ALTER TABLE public.payments DROP COLUMN IF EXISTS mode;
END $$;
"""


def upgrade() -> None:
    op.execute(UPGRADE_SQL)


def downgrade() -> None:
    op.execute(DOWNGRADE_SQL)
