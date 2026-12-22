import logging
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import delete, select, text
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession
from supabase import create_client

from app.db.session import get_db
from app.core.config import settings
from app.core.security import get_current_user
from app.core.credits import PLAN_CREDITS, resolve_subscription, subscription_public
from app.core.free_grant import record_deleted_account
from app.db.models import (
    AiUsageEvent,
    CoverLetter,
    Feedback,
    SupportRequest,
    JobDescription,
    LearningItem,
    PolicyAcceptance,
    Resume,
    ResumeDeletionLog,
    ResumeImprovement,
    Subscription,
    TailoringSession,
)

router = APIRouter(prefix="/me", tags=["me"])
logger = logging.getLogger("app")

# Singleton Supabase service-role client — one connection pool per process,
# same pattern as routers/resumes.py.
_sb_client = None


def _supabase():
    global _sb_client
    if _sb_client is None:
        _sb_client = create_client(settings.supabase_url, settings.supabase_service_role_key)
    return _sb_client


def _in_own_avatar_folder(path: str, uid_str: str) -> bool:
    """Whether an "avatars" object key sits in the user's own folder. The
    browser writes career_profiles.photo_path itself, and account deletion
    removes what it names with the service key, which can delete anyone's
    photo — so a path into another folder is never trusted (test RLS-020)."""
    parts = path.split("/")
    return len(parts) >= 2 and parts[0] == uid_str and all(p not in ("", ".", "..") for p in parts)


@router.get("/subscription")
async def get_my_subscription(
    user=Depends(get_current_user), db: AsyncSession = Depends(get_db)
):
    """The signed-in user's plan + credit balance + per-action costs. Creates
    a default free subscription on first call."""
    sub = await resolve_subscription(db, uuid.UUID(user["sub"]), user.get("email"))
    await db.commit()  # persist a first-touch free row / any rollover
    return subscription_public(sub)


class PolicyAcceptanceIn(BaseModel):
    terms_version: str = Field(..., max_length=20)
    privacy_version: str = Field(..., max_length=20)


@router.get("/policy-acceptance")
async def get_policy_acceptance(
    user=Depends(get_current_user), db: AsyncSession = Depends(get_db)
):
    """The Terms/Privacy versions this user last agreed to, or nulls if they
    never have. The app compares these to the current versions and asks a
    signed-in user to agree again after a change, since a sign-in session
    can outlast a policy update by months."""
    row = await db.get(PolicyAcceptance, uuid.UUID(user["sub"]))
    return {
        "terms_version": row.terms_version if row else None,
        "privacy_version": row.privacy_version if row else None,
        "accepted_at": row.accepted_at.isoformat() if row and row.accepted_at else None,
    }


@router.put("/policy-acceptance", status_code=status.HTTP_204_NO_CONTENT)
async def record_policy_acceptance(
    body: PolicyAcceptanceIn,
    user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Upserts the signed-in user's latest accepted Terms/Privacy version and
    timestamp. Called by the OAuth callback only when the login/register
    checkbox was ticked for this sign-in, and by the in-app prompt when the
    user agrees there — this is the durable record of consent."""
    uid = uuid.UUID(user["sub"])
    stmt = pg_insert(PolicyAcceptance).values(
        user_id=uid,
        terms_version=body.terms_version,
        privacy_version=body.privacy_version,
        accepted_at=datetime.now(timezone.utc),
    )
    stmt = stmt.on_conflict_do_update(
        index_elements=[PolicyAcceptance.user_id],
        set_={
            "terms_version": stmt.excluded.terms_version,
            "privacy_version": stmt.excluded.privacy_version,
            "accepted_at": stmt.excluded.accepted_at,
        },
    )
    await db.execute(stmt)
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("", status_code=status.HTTP_204_NO_CONTENT)
async def delete_my_account(
    user=Depends(get_current_user), db: AsyncSession = Depends(get_db)
):
    """Permanently delete the signed-in user's account and every row keyed to
    them, then remove the Supabase auth user itself. Irreversible.

    The auth user is deleted first: that immediately revokes the ability to
    sign in (and invalidates refresh tokens), so a partial failure in the
    data cleanup below leaves only orphaned rows keyed to a user that can no
    longer authenticate — harmless and sweepable — rather than a live login
    pointing at a half-wiped account.
    """
    uid = uuid.UUID(user["sub"])
    uid_str = str(uid)

    # ── Collect storage object paths before their rows are gone ──────────────
    resume_files_result = await db.execute(
        select(Resume.original_file_path, Resume.pdf_url).where(Resume.user_id == uid)
    )
    storage_paths: list[str] = []
    for original_path, pdf_path in resume_files_result.all():
        storage_paths.extend(p for p in (original_path, pdf_path) if p)
    cover_pdf_result = await db.execute(
        select(CoverLetter.pdf_url).where(CoverLetter.user_id == uid)
    )
    storage_paths.extend(p for (p,) in cover_pdf_result.all() if p)

    avatar_paths: list[str] = []
    try:
        photo_result = await db.execute(
            text("SELECT photo_path FROM career_profiles WHERE user_id = :uid"),
            {"uid": uid_str},
        )
        avatar_paths = [
            row[0] for row in photo_result.all() if row[0] and _in_own_avatar_folder(row[0], uid_str)
        ]
    except Exception:  # career_profiles is Supabase-managed; never block deletion
        logger.warning("Could not read career_profiles.photo_path for %s", uid_str)

    # ── Delete the auth user (revokes sign-in immediately) ──────────────────
    try:
        _supabase().auth.admin.delete_user(uid_str)
    except Exception:
        logger.exception("Failed to delete Supabase auth user %s", uid_str)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not delete your account. Please try again or contact support.",
        )

    # ── Remember the free credits left, against a one-way fingerprint of the
    #    email (never the email), so signing up again with the same address
    #    resumes this balance instead of a fresh free grant. ───────────────────
    sub_row = (
        await db.execute(select(Subscription).where(Subscription.user_id == uid))
    ).scalar_one_or_none()
    free_left = (
        sub_row.credits_remaining if sub_row is not None and sub_row.plan == "free"
        else (0 if sub_row is not None else PLAN_CREDITS["free"])
    )
    await record_deleted_account(db, user.get("email"), free_left)

    # ── Wipe application data. prep_questions rows go via their FK's
    #    ON DELETE CASCADE off tailoring_sessions (enforced by Postgres,
    #    ORM cascade not required for a Core bulk delete). ────────────────────
    for model in (
        CoverLetter,
        TailoringSession,
        JobDescription,
        ResumeImprovement,
        Resume,
        LearningItem,
        Feedback,
        SupportRequest,
        AiUsageEvent,
        Subscription,
        ResumeDeletionLog,
        PolicyAcceptance,
    ):
        await db.execute(delete(model).where(model.user_id == uid))

    # career_profiles lives outside this backend's ORM models — it's written
    # directly from the frontend via the Supabase client — but it's the same
    # physical Postgres database, so a raw DELETE finishes the job.
    await db.execute(
        text("DELETE FROM career_profiles WHERE user_id = :uid"), {"uid": uid_str}
    )
    await db.commit()
    logger.info("account_deleted user_id=%s", uid_str)

    # ── Best-effort storage cleanup — the account is already gone regardless ─
    if storage_paths:
        try:
            _supabase().storage.from_("resumes").remove(storage_paths)
        except Exception:
            logger.warning("Failed to remove resume storage objects for %s", uid_str)
    # Everything in the user's folder, not just the profile photo: a photo
    # uploaded for one resume ("<uid>/<resume id>.<ext>") is theirs too, and
    # nothing in the database points at it once the resumes are gone.
    try:
        listed = _supabase().storage.from_("avatars").list(uid_str) or []
        avatar_paths = sorted(
            set(avatar_paths) | {f"{uid_str}/{item['name']}" for item in listed if item.get("name")}
        )
    except Exception:
        logger.warning("Could not list avatar storage objects for %s", uid_str)
    if avatar_paths:
        try:
            _supabase().storage.from_("avatars").remove(avatar_paths)
        except Exception:
            logger.warning("Failed to remove avatar storage objects for %s", uid_str)

    return Response(status_code=status.HTTP_204_NO_CONTENT)
