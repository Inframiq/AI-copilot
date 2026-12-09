"""Per-request AI-usage capture.

The AI providers call `record_call(...)` after every LLM request. While a
`record_ai_usage(user_id, action)` block is active on the same asyncio task,
those calls accumulate in a ContextVar sink and are written to
`ai_usage_events` when the block exits. Providers stay DB- and user-agnostic;
only the router/background task knows who the user is and which action ran.

Telemetry only — a failure to record must never break the user's action, so
persistence runs in its own DB session and swallows every exception.
"""
import contextvars
import logging
import uuid
from contextlib import asynccontextmanager

logger = logging.getLogger("app")

_sink: contextvars.ContextVar[list | None] = contextvars.ContextVar(
    "ai_usage_sink", default=None
)
# The ai_runs row each action wrote in this request, by action, so a refund
# of that action that follows marks it failed (mark_run_failed).
_runs: contextvars.ContextVar[dict | None] = contextvars.ContextVar("ai_runs_by_action", default=None)


def record_call(
    *,
    call_name: str | None,
    model: str | None,
    model_tier: str | None,
    input_tokens,
    output_tokens,
    reasoning_tokens,
    total_tokens,
) -> None:
    """Append one LLM call to the active sink. No-op when no block is active."""
    sink = _sink.get()
    if sink is None:
        return
    sink.append(
        {
            "call_name": (call_name or "unknown")[:60],
            "model": (model or "")[:80],
            "model_tier": (model_tier or "")[:20],
            "input_tokens": int(input_tokens or 0),
            "output_tokens": int(output_tokens or 0),
            "reasoning_tokens": int(reasoning_tokens or 0),
            "total_tokens": int(total_tokens or 0),
        }
    )


@asynccontextmanager
async def record_ai_usage(user_id, action: str):
    """Collect every `record_call` made inside the block and persist one
    `ai_usage_events` row each. Opens its own session so telemetry can't
    interfere with (or be rolled back by) the caller's transaction.

    Yields the list of calls, which stays readable after the block: an
    action whose work may be served from a cache (analyze) charges credits
    only when this shows a model was actually called.

    Nested blocks hand their calls to the enclosing block instead of
    persisting them, so the outer one sees every call made inside it (and
    each is recorded once, under the outer block's action)."""
    from app.db.session import AsyncSessionLocal
    from app.db.models import AiRun, AiUsageEvent

    parent = _sink.get()
    token = _sink.set([])
    failed = False
    try:
        yield _sink.get()
    except BaseException:
        failed = True
        raise
    finally:
        calls = _sink.get() or []
        _sink.reset(token)
        # No `return` in this finally — it would swallow an exception
        # propagating out of the wrapped block.
        if parent is not None:
            parent.extend(calls)
        elif calls:
            # One ai_runs row for the action (Admin's Analytics counts):
            # failed if its work raised; a refund later in this request
            # marks a delivered one failed too.
            from app.core.ai_budget import price_of

            cost = sum(price_of(c["model"], c["input_tokens"], c["output_tokens"]) for c in calls)
            run = AiRun(
                id=uuid.uuid4(), action=action, outcome="failed" if failed else "delivered",
                calls=len(calls), cost_usd=round(cost, 6),
            )
            try:
                async with AsyncSessionLocal() as db:
                    db.add_all(
                        [AiUsageEvent(user_id=user_id, action=action, **c) for c in calls]
                    )
                    db.add(run)
                    await db.commit()
                if not failed:
                    runs = _runs.get()
                    if runs is None:
                        runs = {}
                        _runs.set(runs)
                    runs[action] = run.id
            except Exception:
                logger.exception(
                    "ai_usage_events persist failed (action=%s, %d calls)", action, len(calls)
                )


async def mark_run_failed(action: str) -> None:
    """The action that just ran in this request was refunded: it delivered
    nothing, so its ai_runs row counts as failed. Every failure path refunds
    (app.core.credits.refund_credits calls this), which is what makes this
    one rule enough for every action. Telemetry: never raises."""
    runs = _runs.get()
    run_id = runs.pop(action, None) if runs else None
    if run_id is None:
        return
    from sqlalchemy import update

    from app.db.models import AiRun
    from app.db.session import AsyncSessionLocal

    try:
        async with AsyncSessionLocal() as db:
            await db.execute(update(AiRun).where(AiRun.id == run_id).values(outcome="failed"))
            await db.commit()
    except Exception:
        logger.exception("ai_runs failed-mark failed (action=%s)", action)
