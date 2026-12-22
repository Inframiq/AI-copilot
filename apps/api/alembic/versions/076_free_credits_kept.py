"""subscriptions.free_credits: free credits kept through Premium

Revision ID: 076
Revises: 075
Create Date: 2026-12-22 00:00:00.000000

Free credits an account never used stay when its Premium ends (the user,
2026-12-22); before, every credit left expired. For Premium running now, a
payment set credits_allotment to the balance before it plus 600, so with
one payment the free credits are exactly allotment - 600 (never above 50,
the largest free grant). After a renewal that balance held Premium credits
too: the account gets the benefit of the doubt, up to 25.
"""
from typing import Sequence, Union

from alembic import op

revision: str = "076"
down_revision: Union[str, None] = "075"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# One DO block: the deploy runs each op.execute as one prepared statement.
UPGRADE_SQL = """
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'subscriptions' AND column_name = 'free_credits'
  ) THEN
    RETURN;
  END IF;
  ALTER TABLE public.subscriptions ADD COLUMN free_credits integer NOT NULL DEFAULT 0;

  UPDATE public.subscriptions s
  SET free_credits = greatest(0, least(
    s.credits_allotment - 600,
    CASE WHEN (
      SELECT count(*) FROM public.payments p
      WHERE p.user_id = s.user_id AND p.granted_at >= s.current_period_start
    ) > 1 THEN 25 ELSE 50 END
  ))
  WHERE s.plan = 'premium' AND s.provider = 'razorpay';
END $$;
"""

DOWNGRADE_SQL = "ALTER TABLE public.subscriptions DROP COLUMN IF EXISTS free_credits"


def upgrade() -> None:
    op.execute(UPGRADE_SQL)


def downgrade() -> None:
    op.execute(DOWNGRADE_SQL)
