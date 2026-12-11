"""The API's database connections stay inside Supabase's pooler limit
(REQUIRED-FIXES A1).

The session pooler takes 15 clients in total. With SQLAlchemy's default pool
(5 + 10 overflow) one server could take all of them, and a deploy (two
servers for a while) or local scripts on the same database made live
requests fail with EMAXCONNSESSION (2026-12-02). These tests hold the cap,
measure it under load against a real Postgres, and check that a request that
finds no connection is told to try again instead of getting an error.
"""
import asyncio

import pytest
from httpx import ASGITransport, AsyncClient


def test_two_servers_and_a_migration_fit_inside_the_pooler_limit():
    from app.db import session as s

    per_server = s.POOL_SIZE + s.MAX_OVERFLOW
    used = s.SERVERS_AT_ONCE * per_server + s.MIGRATION_CONNECTIONS
    assert used + s.POOLER_RESERVE <= s.POOLER_LIMIT, (used, s.POOLER_LIMIT)
    # A wait long enough to ride out a busy second, short of the web
    # host's ~60s proxy cut-off.
    assert 1 <= s.POOL_TIMEOUT <= 30


def test_the_app_engine_uses_the_cap():
    """Fails if the limits are taken off the engine (back to 5 + 10)."""
    from app.db import session as s

    pool = s.engine.sync_engine.pool
    assert pool.size() == s.POOL_SIZE
    assert pool._max_overflow == s.MAX_OVERFLOW
    assert pool._timeout == s.POOL_TIMEOUT


async def _peak_connections(pg_uri, servers: int, requests_each: int) -> tuple[int, int]:
    """`servers` engines built like the app's, each serving `requests_each`
    requests at once (every one holds a connection for 50ms). Returns the
    most client connections Postgres saw, and how many requests finished."""
    from sqlalchemy import text
    from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
    from app.db.session import engine_options

    tag = "kripax-pool-test"
    engines = []
    for _ in range(servers):
        opts = engine_options(pg_uri)
        opts["connect_args"] = {**opts["connect_args"], "server_settings": {"application_name": tag}}
        engines.append(create_async_engine(pg_uri, **opts))
    watcher = create_async_engine(pg_uri, pool_size=1, max_overflow=0)
    peak, done, running = 0, 0, True

    async def watch():
        nonlocal peak
        async with watcher.connect() as conn:
            while running:
                n = (await conn.execute(
                    text("SELECT count(*) FROM pg_stat_activity WHERE application_name = :t"), {"t": tag}
                )).scalar_one()
                peak = max(peak, n)
                await asyncio.sleep(0.01)

    async def request(Session):
        nonlocal done
        async with Session() as db:
            await db.execute(text("SELECT pg_sleep(0.05)"))
            await db.commit()
        done += 1

    w = asyncio.create_task(watch())
    try:
        await asyncio.gather(*(
            request(async_sessionmaker(e, expire_on_commit=False))
            for e in engines for _ in range(requests_each)
        ))
    finally:
        running = False
        await w
        for e in engines:
            await e.dispose()
        await watcher.dispose()
    return peak, done


async def test_two_servers_under_load_stay_below_the_limit(pg_uri):
    from app.db import session as s

    peak, done = await _peak_connections(pg_uri, servers=2, requests_each=60)
    assert done == 120  # every request got a connection in time
    assert 0 < peak <= 2 * (s.POOL_SIZE + s.MAX_OVERFLOW) < s.POOLER_LIMIT


async def test_a_full_pool_answers_busy_not_an_error():
    """The pool stayed full for its whole wait: 503 with a message saying
    to try again, inside CORS like every other answer."""
    from sqlalchemy.exc import TimeoutError as PoolTimeout
    from app.db.session import get_db
    from app.main import app
    from tests.test_jd_and_tailor_endpoints import make_auth_header

    async def no_connection():
        raise PoolTimeout("QueuePool limit of size 4 overflow 2 reached")
        yield  # pragma: no cover

    app.dependency_overrides[get_db] = no_connection
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
            r = await c.get("/me/subscription", headers={**make_auth_header(), "Origin": "https://kripax.inframiq.com"})
    finally:
        app.dependency_overrides.pop(get_db, None)
    assert r.status_code == 503
    assert r.json() == {"detail": "KripaX is busy right now. Try again in a minute."}
    assert r.headers["retry-after"] == "30"
    assert r.headers.get("access-control-allow-origin") == "https://kripax.inframiq.com"


def test_the_poolers_own_refusal_reads_as_busy_too():
    from sqlalchemy.exc import DBAPIError
    from app.main import _db_busy

    refused = DBAPIError("connect", {}, Exception("(EMAXCONNSESSION) max clients reached in session mode"))
    assert _db_busy(refused)
    assert not _db_busy(DBAPIError("SELECT 1", {}, Exception("division by zero")))
    assert not _db_busy(ValueError("EMAXCONNSESSION"))  # only database errors count
