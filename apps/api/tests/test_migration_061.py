"""Migration 061: each résumé says how it was made, and keeps saying so in
the deletion log (the Dashboard's count of résumés made)."""
import importlib.util
import pathlib
import re
import uuid

import asyncpg
import pytest

VERSIONS = pathlib.Path(__file__).parents[1] / "alembic/versions"
DB = "m061"
USER = uuid.UUID("11111111-1111-1111-1111-111111110061")

spec = importlib.util.spec_from_file_location("m061", VERSIONS / "061_resume_origin.py")
M061 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(M061)


def test_migration_061_chains_from_060():
    assert (M061.revision, M061.down_revision) == ("061", "060")


def test_the_sql_has_no_colon_words_sqlalchemy_would_take_for_parameters():
    for sql in (M061.UPGRADE_SQL, M061.DOWNGRADE_SQL):
        assert not re.search(r"(?<![:\w\\]):\w", sql)


def _on_database(uri: str, name: str) -> str:
    from urllib.parse import urlsplit, urlunsplit

    return urlunsplit(urlsplit(uri)._replace(path="/" + name))


@pytest.fixture
async def conn(pg_uri):
    server = pg_uri.replace("postgresql+asyncpg://", "postgresql://")
    admin = await asyncpg.connect(server)
    await admin.execute(f"DROP DATABASE IF EXISTS {DB} WITH (FORCE)")
    await admin.execute(f"CREATE DATABASE {DB}")
    c = await asyncpg.connect(_on_database(server, DB))
    await c.execute("""
        CREATE TABLE resumes (id uuid PRIMARY KEY, user_id uuid NOT NULL, original_file_path text);
        CREATE TABLE resume_deletion_log (id uuid PRIMARY KEY, resume_id uuid NOT NULL, user_id uuid NOT NULL);
        CREATE TABLE job_descriptions (id uuid PRIMARY KEY, tailored_resume_id uuid REFERENCES resumes(id) ON DELETE SET NULL);
    """)
    yield c
    await c.close()
    await admin.execute(f"DROP DATABASE {DB} WITH (FORCE)")
    await admin.close()


async def test_current_resumes_are_filled_in_and_old_deletions_left_unknown(conn):
    built, tailored, uploaded, uploaded_then_tailored = (uuid.uuid4() for _ in range(4))
    await conn.execute(
        "INSERT INTO resumes VALUES ($1, $5, NULL), ($2, $5, NULL), ($3, $5, 'u/x.pdf'), ($4, $5, 'u/y.pdf')",
        built, tailored, uploaded, uploaded_then_tailored, USER,
    )
    await conn.execute("INSERT INTO job_descriptions VALUES ($1, $2), ($3, $4)",
                       uuid.uuid4(), tailored, uuid.uuid4(), uploaded_then_tailored)
    await conn.execute("INSERT INTO resume_deletion_log VALUES ($1, $2, $3)", uuid.uuid4(), uuid.uuid4(), USER)
    await conn.execute(M061.UPGRADE_SQL)
    origin = {r["id"]: r["origin"] for r in await conn.fetch("SELECT id, origin FROM resumes")}
    assert origin == {built: "built", tailored: "tailored", uploaded: "uploaded", uploaded_then_tailored: "tailored"}
    assert await conn.fetchval("SELECT origin FROM resume_deletion_log") is None


async def test_running_it_twice_changes_nothing_and_downgrade_removes_it(conn):
    await conn.execute(M061.UPGRADE_SQL)
    await conn.execute(M061.UPGRADE_SQL)
    await conn.execute(M061.DOWNGRADE_SQL)
    cols = await conn.fetch("SELECT column_name FROM information_schema.columns WHERE column_name = 'origin'")
    assert cols == []
