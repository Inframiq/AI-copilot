"""A site-wide cap on OpenAI calls in flight at once (the user, 2026-12-19):
past settings.openai_max_concurrent_calls a call waits its turn; one that
can't get a slot in time is never sent and says "busy" (503, refunded, see
test_ai_budget)."""
import asyncio
import re
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from app.core.config import settings
from app.services.ai_engine.base import AIBusyError
from app.services.ai_engine.openai_provider import OpenAIProvider


def _provider(client):
    with patch("app.services.ai_engine.openai_provider.AsyncOpenAI", return_value=client):
        return OpenAIProvider(api_key="fake", fast_model="gpt-6-luna", premium_model="gpt-6-luna")  # pragma: allowlist secret


def _held_client():
    """responses.create that holds until released; records how many run."""
    state = SimpleNamespace(running=0, most=0, started=0, release=asyncio.Event())

    async def create(**kwargs):
        state.started += 1
        state.running += 1
        state.most = max(state.most, state.running)
        try:
            await state.release.wait()
            return SimpleNamespace(output_text="ok", usage=None)
        finally:
            state.running -= 1

    client = MagicMock()
    client.responses.create = AsyncMock(side_effect=create)
    return client, state


@pytest.mark.asyncio
async def test_calls_past_the_cap_wait_for_a_free_slot(monkeypatch):
    monkeypatch.setattr(settings, "openai_max_concurrent_calls", 2)
    monkeypatch.setattr(settings, "openai_slot_wait_seconds", 5.0)
    client, state = _held_client()
    provider = _provider(client)
    calls = [asyncio.create_task(provider.complete("s", "u", call_name=f"c{i}")) for i in range(5)]
    await asyncio.sleep(0.05)
    assert state.started == 2  # three are waiting, none sent
    state.release.set()
    assert await asyncio.gather(*calls) == ["ok"] * 5
    assert state.most == 2 and state.started == 5


@pytest.mark.asyncio
async def test_a_call_that_cannot_get_a_slot_in_time_is_never_sent(monkeypatch):
    monkeypatch.setattr(settings, "openai_max_concurrent_calls", 1)
    monkeypatch.setattr(settings, "openai_slot_wait_seconds", 0.05)
    client, state = _held_client()
    provider = _provider(client)
    first = asyncio.create_task(provider.complete("s", "u"))
    await asyncio.sleep(0.01)
    with pytest.raises(AIBusyError):
        await provider.complete("s", "u")
    assert state.started == 1
    state.release.set()
    assert await first == "ok"


@pytest.mark.asyncio
async def test_a_failed_or_timed_out_call_gives_its_slot_back(monkeypatch):
    monkeypatch.setattr(settings, "openai_max_concurrent_calls", 1)
    monkeypatch.setattr(settings, "openai_slot_wait_seconds", 0.2)
    client = MagicMock()
    client.responses.create = AsyncMock(side_effect=[ConnectionError("down"), SimpleNamespace(output_text="ok", usage=None)])
    provider = _provider(client)
    with pytest.raises(ConnectionError):
        await provider.complete("s", "u")
    assert await provider.complete("s", "u") == "ok"
    # A wait that timed out took no slot either.
    client.responses.create = AsyncMock(return_value=SimpleNamespace(output_text="ok", usage=None))
    assert await provider.complete("s", "u") == "ok"


@pytest.mark.asyncio
async def test_structured_calls_share_the_same_slots(monkeypatch):
    from pydantic import BaseModel

    class Out(BaseModel):
        text: str

    monkeypatch.setattr(settings, "openai_max_concurrent_calls", 1)
    monkeypatch.setattr(settings, "openai_slot_wait_seconds", 0.05)
    client, state = _held_client()
    client.responses.parse = AsyncMock()
    provider = _provider(client)
    first = asyncio.create_task(provider.complete("s", "u"))
    await asyncio.sleep(0.01)
    with pytest.raises(AIBusyError):
        await provider.complete_structured("s", "u", Out)
    client.responses.parse.assert_not_awaited()
    state.release.set()
    await first


def test_every_openai_request_goes_through_a_slot():
    """The provider is the one place that talks to OpenAI, and each of its
    requests sits inside `async with call_slot(...)`."""
    app = Path(__file__).parents[1] / "app"
    provider = app / "services" / "ai_engine" / "openai_provider.py"
    for path in app.rglob("*.py"):
        if path != provider:
            assert not re.search(r"\bAsyncOpenAI\b|\bOpenAI\(|\bimport openai\b", path.read_text(encoding="utf-8")), path
    lines = provider.read_text(encoding="utf-8").splitlines()
    requests = [i for i, line in enumerate(lines) if "self._client." in line and "=" in line and "await" in line]
    assert len(requests) == 2
    for i in requests:
        assert "async with call_slot(" in lines[i - 1], lines[i]
