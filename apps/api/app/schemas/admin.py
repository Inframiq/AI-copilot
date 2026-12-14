import uuid
from datetime import datetime
from typing import Literal
from pydantic import AwareDatetime, BaseModel, Field


class AdminUserOut(BaseModel):
    id: uuid.UUID
    email: str | None
    # From Supabase auth's user_metadata (full_name/name) — set by Google
    # OAuth on sign-up; null for any account that never had it populated.
    name: str | None
    created_at: datetime | None
    last_sign_in_at: datetime | None
    plan: str
    status: str
    credits_remaining: int
    credits_allotment: int
    current_period_end: datetime | None
    # A paid period, which ends; Premium set by hand refills instead.
    paid: bool


class PlanUpdateIn(BaseModel):
    plan: Literal["free", "premium"]


class PremiumExtendIn(BaseModel):
    days: int = Field(ge=1, le=30)
    # The end date the admin saw, as the API sent it.
    current_period_end: AwareDatetime
