from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from sqlalchemy.orm import DeclarativeBase
from app.core.config import settings
from app.db.tls import connect_args

# Connections this server may hold (REQUIRED-FIXES A1). Supabase's session
# pooler takes POOLER_LIMIT clients in total, from everyone: this server, the
# one a deploy starts beside it, the deploy's migration run, and any local
# script on the same database. SQLAlchemy's default (5 + 10 overflow) was the
# whole limit on its own, so a busy minute or a deploy could make live
# requests fail with EMAXCONNSESSION (seen 2026-12-02). Two servers at their
# cap, plus a migration, still leave POOLER_RESERVE free; a guard test holds
# the sum. A request waits up to POOL_TIMEOUT seconds for a connection, then
# gets "busy, try again" (app.main) rather than an error.
#
# What keeps the cap enough: no request holds a connection while a model
# works (a call can take 90s). Each charged route commits before its model
# call, and reads made just before one end with a commit too
# (app.services.prep_questions); tests check it.
POOLER_LIMIT = 15
POOL_SIZE = 4
MAX_OVERFLOW = 2
POOL_TIMEOUT = 10
SERVERS_AT_ONCE = 2  # the running server and the one a deploy starts
MIGRATION_CONNECTIONS = 1  # app.migrate, during a deploy
POOLER_RESERVE = 2  # a local script, the Supabase dashboard


def engine_options(url: str) -> dict:
    """The engine settings, shared with the load test so it measures these."""
    return {
        "echo": False,
        "pool_pre_ping": True,
        # A database error's message otherwise carries every value the query
        # sent (résumé text, emails, titles) into the error log (test DB-005).
        "hide_parameters": True,
        "pool_size": POOL_SIZE,
        "max_overflow": MAX_OVERFLOW,
        "pool_timeout": POOL_TIMEOUT,
        "connect_args": connect_args(url),
    }


engine = create_async_engine(settings.database_url, **engine_options(settings.database_url))
AsyncSessionLocal = async_sessionmaker(engine, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


async def get_db() -> AsyncSession:
    async with AsyncSessionLocal() as session:
        yield session


async def read_from_one_snapshot(db: AsyncSession) -> None:
    """Makes every query that follows, until the next commit, read the same
    snapshot of the database (REPEATABLE READ). A read that takes several
    queries — a JD's runs, then their questions, then the follow-ups — would
    otherwise see each one as of its own moment, so a set replaced in another
    tab between them showed a mix of the two. Postgres never shows another
    session's uncommitted changes either way; this only stops a read from
    straddling someone else's commit. Read-only use: a read-only transaction
    at this level is never refused for a conflict.

    Call before the first query of the transaction. A stand-in session (the
    unit tests' mocks) has no transaction to set and is left as it is."""
    if isinstance(db, AsyncSession) and not db.in_transaction():
        await db.connection(execution_options={"isolation_level": "REPEATABLE READ"})
