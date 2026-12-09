"""payments: where a chargeback (dispute) against the payment stands

Revision ID: 064
Revises: 063
Create Date: 2026-12-09 00:00:00.000000

app.core.billing.settle_dispute: "open" while the bank looks into it (the
account's paid features are paused), then "won", "lost" (the money went
back to the customer: treated as a refund) or "closed". NULL: never
disputed. A column on an existing table: the API login's grants on
payments (SELECT, INSERT, UPDATE; migration 062) cover it.
"""
from typing import Sequence, Union

from alembic import op

revision: str = "064"
down_revision: Union[str, None] = "063"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

UPGRADE_SQL = """
DO $$
BEGIN
  ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS dispute_status varchar(20);
END $$;
"""

DOWNGRADE_SQL = """
DO $$
BEGIN
  ALTER TABLE public.payments DROP COLUMN IF EXISTS dispute_status;
END $$;
"""


def upgrade() -> None:
    op.execute(UPGRADE_SQL)


def downgrade() -> None:
    op.execute(DOWNGRADE_SQL)
