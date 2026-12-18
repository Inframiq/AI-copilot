"""Payments in US dollars and the buyer's state: the buyer's country and
state, the rupee value, export invoices, and why a payment waits for a refund

Revision ID: 073
Revises: 072
Create Date: 2026-12-18 00:00:00.000000

Buyers outside India pay in US dollars, decided by their location, never a
toggle (the user, 2026-12-18). A dollar order keeps the buyer's country and,
once paid, the rupee value Razorpay converted it at; its invoice is an
export, zero-rated under the LUT whose ARN it prints. A card issued in
India that pays a dollar order adds nothing and, if Razorpay captured it,
waits on Admin for a refund beside double payments, told apart by reason.
A rupee order keeps the buyer's state (its GST code), which decides
CGST + SGST in Andhra Pradesh or IGST elsewhere (the user, 2026-12-18).
Every existing row keeps its meaning: no country, no state (the supplier's
state, as before), no rupee value, no LUT, and "duplicate". Covered by the
tables' existing grants.
"""
from typing import Sequence, Union

from alembic import op

revision: str = "073"
down_revision: Union[str, None] = "072"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS country varchar(2)")
    op.execute("ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS inr_value integer")
    op.execute("ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS billing_state varchar(2)")
    op.execute("ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS customer_country varchar(2)")
    op.execute("ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS inr_value integer")
    op.execute("ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS lut_arn varchar(40)")
    op.execute(
        "ALTER TABLE public.duplicate_payments ADD COLUMN IF NOT EXISTS reason varchar(20) NOT NULL DEFAULT 'duplicate'"
    )


def downgrade() -> None:
    op.execute("ALTER TABLE public.duplicate_payments DROP COLUMN IF EXISTS reason")
    op.execute("ALTER TABLE public.invoices DROP COLUMN IF EXISTS lut_arn")
    op.execute("ALTER TABLE public.invoices DROP COLUMN IF EXISTS inr_value")
    op.execute("ALTER TABLE public.invoices DROP COLUMN IF EXISTS customer_country")
    op.execute("ALTER TABLE public.payments DROP COLUMN IF EXISTS inr_value")
    op.execute("ALTER TABLE public.payments DROP COLUMN IF EXISTS billing_state")

    op.execute("ALTER TABLE public.payments DROP COLUMN IF EXISTS country")
