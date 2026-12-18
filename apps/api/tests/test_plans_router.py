import pytest
from httpx import AsyncClient, ASGITransport

from app.main import app
from app.core.credits import PLAN_CREDITS, PREMIUM_INR_PAISE, PREMIUM_USD_CENTS


@pytest.mark.asyncio
async def test_plans_returns_free_then_premium_without_auth():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        r = await c.get("/plans")
    assert r.status_code == 200
    plans = r.json()["plans"]
    assert [p["id"] for p in plans] == ["free", "premium"]

    free = plans[0]
    assert free["price_usd"] == 0
    assert free["price_inr"] == 0
    assert free["period"] is None
    assert free["refills"] is False
    assert free["credits"] == PLAN_CREDITS["free"] == 25  # the user, 2026-12-18
    assert isinstance(free["features"], list) and free["features"]

    premium = plans[1]
    # Shown before the processing fee and GST, which checkout adds (the
    # user, 2026-12-11); checkout still charges 600.60 / 7.20 (below).
    assert premium["price_usd"] == 6.99
    assert premium["price_inr"] == 499
    # Struck through beside the price, never charged (the user, 2026-12-19).
    assert (premium["was_usd"], premium["was_inr"]) == (11.99, 799)
    assert premium["period"] == "30 days"
    assert premium["refills"] is False  # paid once, no automatic renewal
    assert premium["credits"] == PLAN_CREDITS["premium"]
    assert isinstance(premium["features"], list) and premium["features"]


def test_checkout_adds_processing_and_gst_to_the_shown_price():
    # Rs 499 + 2% processing = 508.98, + 18% GST on that (91.62) = 600.60.
    assert PREMIUM_INR_PAISE == 60_060
    # US$6.99 + 3% international processing (0.21), no GST = 7.20.
    assert PREMIUM_USD_CENTS == 720
