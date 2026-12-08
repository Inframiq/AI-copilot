"""how each résumé was made, kept after it is deleted

Revision ID: 061
Revises: 060
Create Date: 2026-12-08 00:00:00.000000

The Dashboard counts every résumé built in Resume Builder or tailored to a
job, deleted ones included (the user, 2026-12-08): the five-résumé limit
makes people delete, and the count dropped with each one.

resumes.origin: "built", "tailored" or "uploaded", set when the row is made.
resume_deletion_log.origin: the same, copied when it is deleted.

Current résumés are filled in from what the database already says: linked
from a job as its tailored copy → tailored; an uploaded original file →
uploaded; otherwise built. Deletion rows from before this stay NULL - what
they were is not on record, so they are not counted (the user's choice).
"""
from typing import Sequence, Union

from alembic import op

revision: str = "061"
down_revision: Union[str, None] = "060"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

UPGRADE_SQL = """
ALTER TABLE resumes ADD COLUMN IF NOT EXISTS origin varchar(20);
ALTER TABLE resume_deletion_log ADD COLUMN IF NOT EXISTS origin varchar(20);
UPDATE resumes r SET origin = CASE
  WHEN EXISTS (SELECT 1 FROM job_descriptions j WHERE j.tailored_resume_id = r.id) THEN 'tailored'
  WHEN r.original_file_path IS NOT NULL THEN 'uploaded'
  ELSE 'built'
END
WHERE r.origin IS NULL;
"""

DOWNGRADE_SQL = """
ALTER TABLE resume_deletion_log DROP COLUMN IF EXISTS origin;
ALTER TABLE resumes DROP COLUMN IF EXISTS origin;
"""


def _statements(sql: str) -> list[str]:
    # One at a time: the deploy's driver (asyncpg) takes a single statement
    # per call.
    return [s.strip() for s in sql.split(";") if s.strip()]


def upgrade() -> None:
    for statement in _statements(UPGRADE_SQL):
        op.execute(statement)


def downgrade() -> None:
    for statement in _statements(DOWNGRADE_SQL):
        op.execute(statement)
