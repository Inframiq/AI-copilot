"""Premium is 1,000 credits: 400 more for everyone on it now, and
payments.credits

Revision ID: 077
Revises: 076
Create Date: 2026-12-26 00:00:00.000000

A Premium payment adds 1,000 credits, not 600 (the user, 2026-12-26).
Every account on Premium at that moment, paid for or given by an admin,
gets 400 on top of what it has left, once. Premium already over is left out:
a paid period past its end moves to Free the next time the account is opened.

free_credits is brought down to what is really left of it first. Below that
line the account was already using its free credits, and the 400 must not
bring back the ones it used (app.core.credits.kept_free).

payments.credits is what each payment added, so a full refund takes back
that and not today's allowance. The 400 is counted with the account's
newest payment that still stands.
"""
from typing import Sequence, Union

from alembic import op

revision: str = "077"
down_revision: Union[str, None] = "076"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# One DO block: the deploy runs each op.execute as one prepared statement.
# The column is what says the 400 was given: it can never be given twice.
UPGRADE_SQL = """
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'payments' AND column_name = 'credits'
  ) THEN
    RETURN;
  END IF;
  ALTER TABLE public.payments ADD COLUMN credits integer;
  UPDATE public.payments SET credits = 600 WHERE granted_at IS NOT NULL;

  UPDATE public.payments SET credits = 1000 WHERE id IN (
    SELECT DISTINCT ON (p.user_id) p.id
    FROM public.payments p JOIN public.subscriptions s ON s.user_id = p.user_id
    WHERE s.plan = 'premium' AND s.provider = 'razorpay' AND s.current_period_end > now()
      AND p.granted_at >= s.current_period_start AND p.status <> 'refunded'
    ORDER BY p.user_id, p.granted_at DESC
  );

  UPDATE public.subscriptions
  SET free_credits = least(free_credits, credits_remaining),
      credits_remaining = credits_remaining + 400,
      credits_allotment = credits_allotment + 400
  WHERE plan = 'premium'
    AND (provider IS DISTINCT FROM 'razorpay' OR current_period_end > now());
END $$;
"""

# The credits given stay: some are already used.
DOWNGRADE_SQL = "ALTER TABLE public.payments DROP COLUMN IF EXISTS credits"


def upgrade() -> None:
    op.execute(UPGRADE_SQL)


def downgrade() -> None:
    op.execute(DOWNGRADE_SQL)
