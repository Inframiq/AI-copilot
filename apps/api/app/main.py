import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded
from app.routers import resumes, jd, ai, improve, learning, cover_letters, me, plans, billing, feedback, admin, admin_coupons, data_requests, support
from app.services.ai_engine.base import AIBusyError, AIInputTooLargeError, AIPausedError
from app.core.rate_limit import limiter
from app.core.body_limit import BodySizeLimitMiddleware
from app.core.nul_chars import StripNulCharactersMiddleware
from app.core.config import settings
from app.core.security import get_optional_user_email, is_admin_only_email
from app.core.security_log import configure_logging, log_file_link, log_if_denied, note_denial

configure_logging()
logger = logging.getLogger("app")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Uploaded PDFs and photos are opened only in the sandbox process
    (app/services/sandbox.py). If it can't run on this host, say so in the
    log at startup rather than on someone's first upload. Off the startup
    path: the check spawns a process."""
    import threading
    from app.services import sandbox

    threading.Thread(target=sandbox.self_check, name="sandbox-self-check", daemon=True).start()
    yield


app = FastAPI(
    lifespan=lifespan,
    title="KripaX API",
    version="1.0.0",
    docs_url="/docs" if settings.enable_api_docs else None,
    redoc_url="/redoc" if settings.enable_api_docs else None,
    openapi_url="/openapi.json" if settings.enable_api_docs else None,
)
# Inside the size limit (the last added is the outermost), so the body it
# buffers is already capped.
app.add_middleware(StripNulCharactersMiddleware)
app.add_middleware(BodySizeLimitMiddleware)

# Rate limiter
app.state.limiter = limiter


@app.exception_handler(RateLimitExceeded)
async def rate_limited_handler(request: Request, exc: RateLimitExceeded) -> JSONResponse:
    """A rate limit, in words, where the web app reads errors (`detail`).

    slowapi's own handler answered {"error": "Rate limit exceeded: 10 per 1
    minute"}; the app reads `detail`, so every limit showed as a bare
    "Request failed". A limit with its own message (the site-wide AI cap)
    says it; the rest say to wait. Retry-After tells clients when.
    """
    message = getattr(exc.limit, "error_message", None) or (
        "Too many requests - wait a minute and try again."
    )
    return JSONResponse(status_code=429, content={"detail": message}, headers={"Retry-After": "60"})




# The OpenAI cost bounds (app.core.ai_budget), in words. Credits are already
# refunded by the time these reach here — every charged endpoint refunds
# when its model call fails.
@app.exception_handler(AIInputTooLargeError)
async def ai_input_too_large_handler(request: Request, exc: AIInputTooLargeError) -> JSONResponse:
    logger.warning("Model input too large on %s %s: %s", request.method, request.url.path, exc)
    return JSONResponse(
        status_code=422,
        content={"detail": "This is too long for the AI to read. Shorten the job description or your résumé and try again - your credits weren't used."},
    )


@app.exception_handler(AIPausedError)
async def ai_paused_handler(request: Request, exc: AIPausedError) -> JSONResponse:
    return JSONResponse(
        status_code=503,
        content={"detail": "AI features are paused for the rest of today. Please try again tomorrow - your credits weren't used."},
    )


@app.exception_handler(AIBusyError)
async def ai_busy_handler(request: Request, exc: AIBusyError) -> JSONResponse:
    return JSONResponse(
        status_code=503,
        content={"detail": "AI features are busy right now. Try again in a minute - your credits weren't used."},
        headers={"Retry-After": "60"},
    )


# Catch-all for anything an endpoint doesn't handle itself — without this,
# Starlette's default 500 handler can leak stack traces to the client
# depending on debug settings. HTTPException (404s, 401s, validation errors,
# etc.) is unaffected — FastAPI dispatches to the more specific registered
# handler for those, this only catches what nothing else caught.
@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    if (busy := _busy_response(request, exc)) is not None:
        return busy
    logger.exception("Unhandled exception on %s %s", request.method, request.url.path)
    return JSONResponse(status_code=500, content={"detail": _SERVER_ERROR})


_SERVER_ERROR = "Something went wrong. Please try again."
_BUSY = "KripaX is busy right now. Try again in a minute."


def _db_busy(exc: BaseException) -> bool:
    """No database connection to be had: this server's pool stayed full for
    its whole wait (app.db.session.POOL_TIMEOUT), or Supabase's pooler had no
    client slot left (EMAXCONNSESSION, every server's connections counted)."""
    from sqlalchemy.exc import DBAPIError, TimeoutError as PoolTimeout

    if isinstance(exc, PoolTimeout):
        return True
    if isinstance(exc, (DBAPIError, OSError)) or type(exc).__module__.startswith("asyncpg"):
        text = str(exc)
        return "EMAXCONNSESSION" in text or "MaxClientsInSessionMode" in text or "max clients reached" in text.lower()
    return False


def _busy_response(request: Request, exc: BaseException) -> JSONResponse | None:
    """A 503 that says to try again, for a request that found no connection
    (REQUIRED-FIXES A1). Nothing was done, so trying again is safe."""
    if not _db_busy(exc):
        return None
    logger.warning("Database busy on %s %s: %s", request.method, request.url.path, type(exc).__name__)
    return JSONResponse(status_code=503, content={"detail": _BUSY}, headers={"Retry-After": "30"})

# Paths an ADMIN_ONLY_EMAILS account may still reach — everything else 403s
# for them, so a new normal-user route is locked out by default instead of
# needing to remember to add it to a denylist.
_ADMIN_ONLY_EXEMPT_EXACT = {"/health", "/docs", "/openapi.json"}


@app.middleware("http")
async def admin_only_restriction_middleware(request: Request, call_next):
    """settings.ADMIN_ONLY_EMAILS accounts (e.g. tanishqkundrapu@gmail.com)
    are admin-only — no normal app access, only the admin dashboard. Every
    other admin email is unaffected and keeps full normal-user access."""
    if request.method != "OPTIONS":
        email = await get_optional_user_email(request)
        if is_admin_only_email(email):
            path = request.url.path
            exempt = (
                path.startswith("/admin")
                or path.startswith("/redoc")
                or path in _ADMIN_ONLY_EXEMPT_EXACT
                or (path == "/feedback" and request.method == "GET")
            )
            if not exempt:
                note_denial(request, "admin_only_account")
                return JSONResponse(
                    status_code=403, content={"detail": "This account is admin-only."}
                )
    return await call_next(request)


@app.middleware("http")
async def unhandled_error_middleware(request: Request, call_next):
    """The same 500 as unhandled_exception_handler, answered inside CORS.

    Starlette sends an `Exception` handler's answer from its outermost
    layer, outside every middleware here, so the 500 left without
    Access-Control-Allow-Origin and the site's browser showed only "Failed
    to fetch" (a résumé read whose model call failed, refunded, looked like
    a dropped connection). Caught here, it gets the CORS and security
    headers like any other answer. The handler above stays for anything the
    outer layers raise."""
    try:
        return await call_next(request)
    except Exception as exc:
        if (busy := _busy_response(request, exc)) is not None:
            return busy
        logger.exception("Unhandled exception on %s %s", request.method, request.url.path)
        return JSONResponse(status_code=500, content={"detail": _SERVER_ERROR})


# Registered after every middleware that can answer on its own (the
# admin-only 403 above): the last one added is the outermost, so CORS and
# the security headers wrap every response. Added before it, a refusal
# went out without Access-Control-Allow-Origin and the browser showed
# "Failed to fetch" instead of the 403 (test API-002).
# CORS — explicit origins only; wildcard glob strings are not supported by
# the CORSMiddleware and would silently allow all origins. Other origins go
# in CORS_EXTRA_ORIGINS — local development's localhost:3000 included, since
# production must not trust a page on a visitor's own machine (security
# review L7). Preview deployments, if the API should answer them, go in
# CORS_ORIGIN_REGEX scoped to this project. It used to accept every
# *.vercel.app origin, which is anyone's site, and the retired
# resumebuilder.inframiq.com, which only redirects now (test API-004).

_extra_origins = [o.strip() for o in settings.cors_extra_origins.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=["https://kripax.inframiq.com", *_extra_origins],
    allow_origin_regex=settings.cors_origin_regex or None,
    # The web app authenticates with a bearer token and sends no cookies, so
    # there is nothing a credentialed cross-site request should carry.
    allow_credentials=False,
    # What lib/api-client.ts sends, nothing more.
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)

@app.middleware("http")
async def security_headers_middleware(request: Request, call_next):
    """Baseline security headers. This API is called via fetch/XHR from a
    separate frontend origin and only ever answers with JSON:
      - nosniff: stops browsers from MIME-sniffing JSON responses into
        something executable.
      - DENY / frame-ancestors 'none': nothing here should ever be framed.
      - CSP default-src 'none': opened straight in a tab, a response may load
        and run nothing, whatever text it carries (test WEB-001).
      - HSTS: HTTPS only, so a token is never sent over plain HTTP. Not
        includeSubDomains: the host is a subdomain of Render's, not ours.
      - Permissions-Policy / COOP: a response opened in a tab gets no device
        access and no handle on the window that opened it. Little to protect
        on JSON, but the same baseline the website sends.
      - Cache-Control no-store: answers are one account's private data, and
        a browser or proxy keeping a copy would leave it on disk after sign
        out, for the next person at the same computer (test ATK-049). A
        route that is safe to cache can set its own.
    """
    response = await call_next(request)
    response.headers.setdefault("Cache-Control", "no-store")
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
    response.headers["Strict-Transport-Security"] = "max-age=63072000"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=(), usb=(), browsing-topics=()"
    response.headers["Cross-Origin-Opener-Policy"] = "same-origin"
    return response


# Added last, so it is the outermost layer and sees every refusal: the auth
# checks' 401/403s, the admin-only 403 above, the rate limiter's 429s, and
# not-found / malformed requests (app.core.security_log, tests INF-004 and
# ATK-047), and every download link handed out for a stored file (ATK-052).
@app.middleware("http")
async def security_event_middleware(request: Request, call_next):
    response = await call_next(request)
    log_if_denied(request, response.status_code)
    log_file_link(request, response.status_code)
    return response


app.include_router(resumes.router)
app.include_router(jd.router)
app.include_router(ai.router)
app.include_router(improve.router)
app.include_router(learning.router)
app.include_router(cover_letters.router)
app.include_router(me.router)
app.include_router(plans.router)
app.include_router(billing.router)
app.include_router(feedback.router)
app.include_router(admin.router)
app.include_router(admin_coupons.router)
app.include_router(data_requests.router)
app.include_router(data_requests.admin_router)
app.include_router(support.router)
app.include_router(support.admin_router)


@app.get("/health")
async def health():
    # The sandbox self-check's result (None until it has run): whether this
    # host can open uploads. A worker that can't shut its network off
    # refuses every file, and this is where a deploy shows it.
    from app.services import sandbox

    return {"status": "ok", "sandbox": sandbox.SELF_CHECK_OK}
