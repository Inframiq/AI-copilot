"""Improve Resume: a résumé reworded with no job in mind, reviewed point by
point, scored before and after, and saved as a new résumé (the user,
2026-12-22). The rewording itself is services/resume_improve.py.

A run is charged when it starts and works in the background, like tailoring:
the page asks for it until it is done, and a refresh finds it again.
"""
import logging
import uuid
from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import select, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.credits import refund_credits, spend_credits
from app.core.rate_limit import ai_global_limit, limiter
from app.core.security import get_current_user
from app.core.usage import record_ai_usage
from app.db.models import Resume, ResumeImprovement, utcnow
from app.db.session import AsyncSessionLocal, get_db
from app.routers.resumes import (
    _as_exported, _check_export, _claim_room_for_a_new_resume, _dedupe_title, _in_sandbox, _owned_resume, _supabase,
)
from app.schemas.resume import ResumeOut
from app.services import account_contact, sandbox
from app.services.ai_engine.factory import get_ai_provider
from app.services.ats_check import has_points
from app.services.ats_report import build_report, skipped_for_own_export
from app.services.plain_text import plain_deep, plain_text
from app.services.resume_improve import (
    apply_choices, can_improve, default_choices, fingerprint, improve_resume, numbers_needed,
)
from app.services.upload_check import check_upload

router = APIRouter(prefix="/improve", tags=["improve"])
logger = logging.getLogger("app")

ACTION = "improve_resume"
# Well past the longest run; an older pending one was lost by a restart.
RUNNING_WINDOW = timedelta(minutes=6)

# What a résumé looks like on paper, copied to the one saved from a run.
_LOOK = (
    "template_id", "line_spacing", "paragraph_spacing", "font_choice", "page_size",
    "heading_size_delta", "body_size_delta", "accent_color",
)


class ImproveIn(BaseModel):
    resume_id: uuid.UUID
    # Just uploaded on this page: the score before is the file's own.
    from_upload: bool = False


class ImproveStartOut(BaseModel):
    id: uuid.UUID
    status: str


class ImprovedPointOut(BaseModel):
    id: str
    place: str
    before: str
    # Null: left as it is, only its number asked about (or nothing at all).
    after: str | None = None
    notes: list[str] = []
    reasons: list[str] = []
    question: str | None = None


class ImprovedSummaryOut(BaseModel):
    before: str
    after: str


class ImproveOut(BaseModel):
    id: uuid.UUID
    status: str
    title: str
    score_before: int
    # The score before is the uploaded file's, not the saved résumé's.
    scored_file: bool
    # No choice may score below this: the higher of the uploaded file's score
    # and the résumé's own as KripaX prints it.
    score_floor: int
    points: list[ImprovedPointOut] = []
    summary: ImprovedSummaryOut | None = None
    saved_resume_id: uuid.UUID | None = None


class ChoicesIn(BaseModel):
    """The wording to use. A point left out keeps the person's own."""
    points: dict[Annotated[str, Field(max_length=40)], Annotated[str, Field(min_length=1, max_length=3000)]] = Field(
        default_factory=dict, max_length=200,
    )
    use_summary: bool = False


class ScoreOut(BaseModel):
    score: int
    # Points that still need a figure for the score to lose nothing on numbers.
    numbers_needed: int


async def _export_score(db: AsyncSession, user: dict, content: dict, look: dict) -> int:
    """The ATS Checker's score for *content* as it would export."""
    resume = Resume(content=content, **look)  # never added to the session
    exported, template_id, style = await _as_exported(db, user, resume, None)
    _, findings, _ = await _check_export(exported, template_id, style)
    return build_report(findings, skipped_for_own_export(has_points(exported)))["score"]


async def _file_score(resume: Resume) -> int | None:
    """The score of the PDF *resume* was uploaded as, or None if it can't be
    had: the saved résumé is scored instead."""
    if not resume.original_file_path:
        return None
    try:
        raw = _supabase().storage.from_("resumes").download(resume.original_file_path)
        words, hidden, layout = await _in_sandbox(sandbox.read_pdf_with_layout, raw)
        findings, skipped = check_upload(words, hidden, layout, resume.original_file_name, len(raw))
        return build_report(findings, skipped)["score"]
    except Exception:
        logger.warning("couldn't score the uploaded file of %s", resume.id, exc_info=True)
        return None


async def _settle_lost_runs(db: AsyncSession, uid: uuid.UUID) -> None:
    """Fails and refunds runs a restart cut short. One conditional UPDATE, so
    no run is refunded twice."""
    lost = (
        await db.execute(
            update(ResumeImprovement)
            .where(
                ResumeImprovement.user_id == uid, ResumeImprovement.status == "pending",
                ResumeImprovement.created_at <= utcnow() - RUNNING_WINDOW,
            )
            .values(status="failed").returning(ResumeImprovement.id)
            .execution_options(synchronize_session=False)
        )
    ).scalars().all()
    for _ in lost:
        await refund_credits(db, uid, ACTION)
    await db.commit()


async def _finish(db: AsyncSession, run_id: uuid.UUID, status: str, result: dict | None = None) -> bool:
    """Ends a run still pending. False when it isn't: given up on already."""
    ended = (
        await db.execute(
            update(ResumeImprovement)
            .where(ResumeImprovement.id == run_id, ResumeImprovement.status == "pending")
            .values(status=status, result=result).returning(ResumeImprovement.id)
            .execution_options(synchronize_session=False)
        )
    ).scalar_one_or_none()
    return ended is not None


async def _run(run_id: uuid.UUID, user: dict, source: dict) -> None:
    uid, content = uuid.UUID(user["sub"]), source["content"]
    result, status = None, "failed"

    async def score(c: dict) -> int:
        async with AsyncSessionLocal() as db:
            return await _export_score(db, user, c, source["look"])

    try:
        # An upload's file and its saved copy can score apart: beat both.
        floor = max(source["score_before"], await score(content)) if source["scored_file"] else source["score_before"]
        async with record_ai_usage(uid, "improve_resume"):
            result = await improve_resume(content, get_ai_provider(), score, floor)
        if result:
            result["score_floor"] = floor
        status = "completed" if result else "nothing"
    except Exception:
        logger.exception("improving a resume failed (run %s)", run_id)
    async with AsyncSessionLocal() as db:
        # Nothing delivered, nothing charged.
        if await _finish(db, run_id, status, result) and status != "completed":
            await refund_credits(db, uid, ACTION)
        await db.commit()


@router.post("", response_model=ImproveStartOut, status_code=202)
@limiter.limit("10/minute")
@ai_global_limit
async def start_improving(
    request: Request,
    response: Response,
    body: ImproveIn,
    background_tasks: BackgroundTasks,
    user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Starts improving a saved résumé, or hands back the run there is for it
    as it stands: the same résumé is never paid for twice."""
    uid = uuid.UUID(user["sub"])
    resume = await _owned_resume(db, uid, body.resume_id)
    if not can_improve(resume.content or {}):
        raise HTTPException(
            status_code=422, detail="This resume has no points to improve yet. Add experience or projects first.",
        )
    title, content, look = resume.title, resume.content, {k: getattr(resume, k) for k in _LOOK}
    checked = fingerprint({"content": content, "look": look})

    async def existing() -> ResumeImprovement | None:
        return (
            await db.execute(
                select(ResumeImprovement).where(
                    ResumeImprovement.user_id == uid, ResumeImprovement.fingerprint == checked,
                    ResumeImprovement.status != "failed",
                ).order_by(ResumeImprovement.created_at.desc()).limit(1)
            )
        ).scalar_one_or_none()

    before = await _file_score(resume) if body.from_upload else None
    scored_file = before is not None
    await _settle_lost_runs(db, uid)
    if (run := await existing()) is None:
        # Before anything is charged: a template that can't print refuses here.
        if before is None:
            before = await _export_score(db, user, content, look)
        # Two starts at once: the second waits here, then finds the first's.
        await db.execute(
            text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"), {"key": f"kripax:improve:{uid}"}
        )
        run = await existing()
    if run is not None:
        response.status_code = 200
        return ImproveStartOut(id=run.id, status=run.status)

    await spend_credits(db, uid, ACTION, email=user.get("email"))
    source = {"title": title, "content": content, "look": look, "score_before": before, "scored_file": scored_file}
    run = ResumeImprovement(
        id=uuid.uuid4(), user_id=uid, resume_id=body.resume_id, fingerprint=checked, status="pending", source=source,
    )
    db.add(run)
    await db.commit()
    background_tasks.add_task(_run, run.id, {"sub": user["sub"], "email": user.get("email")}, source)
    return ImproveStartOut(id=run.id, status="pending")


async def _own_run(db: AsyncSession, uid: uuid.UUID, run_id: uuid.UUID, lock: bool = False) -> ResumeImprovement:
    query = select(ResumeImprovement).where(ResumeImprovement.id == run_id, ResumeImprovement.user_id == uid)
    run = (await db.execute(query.with_for_update() if lock else query)).scalar_one_or_none()
    if run is None:
        raise HTTPException(status_code=404, detail="Not found")
    return run


def _floor(run: ResumeImprovement) -> int:
    return (run.result or {}).get("score_floor", run.source["score_before"])


def _chosen(run: ResumeImprovement, choices: ChoicesIn) -> dict:
    """The résumé with the wording chosen, points this run knows only."""
    if run.status != "completed":
        raise HTTPException(status_code=409, detail="This resume isn't ready yet.")
    known = {p["id"] for p in run.result["points"]}
    points = {k: v for k, t in choices.points.items() if k in known and (v := plain_text(t).strip())}
    summary = run.result["summary"] if choices.use_summary else None
    return apply_choices(run.source["content"], points, summary and summary["after"])


@router.get("/{run_id}", response_model=ImproveOut)
async def get_improvement(run_id: uuid.UUID, user=Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    uid = uuid.UUID(user["sub"])
    run = await _own_run(db, uid, run_id)
    if run.status == "pending" and run.created_at <= utcnow() - RUNNING_WINDOW:
        await _settle_lost_runs(db, uid)
        await db.refresh(run)
    return ImproveOut(
        id=run.id, status=run.status, title=run.source["title"], score_before=run.source["score_before"],
        scored_file=run.source["scored_file"], saved_resume_id=run.saved_resume_id,
        **{"score_floor": _floor(run), **(run.result or {})},
    )


@router.post("/{run_id}/score", response_model=ScoreOut)
@limiter.limit("30/minute")
async def score_choices(
    request: Request, run_id: uuid.UUID, body: ChoicesIn,
    user=Depends(get_current_user), db: AsyncSession = Depends(get_db),
):
    """The ATS score with these choices. Part of the run's price: no model."""
    run = await _own_run(db, uuid.UUID(user["sub"]), run_id)
    content = _chosen(run, body)
    return ScoreOut(
        score=await _export_score(db, user, content, run.source["look"]), numbers_needed=numbers_needed(content),
    )


@router.post("/{run_id}/save", response_model=ResumeOut)
@limiter.limit("20/minute")
async def save_improved(
    request: Request, run_id: uuid.UUID, body: ChoicesIn,
    user=Depends(get_current_user), db: AsyncSession = Depends(get_db),
):
    """Saves the choices as a new résumé; the one improved stays as it is.
    Saved already, it hands back that résumé, which may have been edited
    since. The run's row is locked, so pressing Save twice makes one."""
    uid = uuid.UUID(user["sub"])
    run = await _own_run(db, uid, run_id, lock=True)
    if run.saved_resume_id is not None:
        return await _owned_resume(db, uid, run.saved_resume_id)
    chosen, look = _chosen(run, body), run.source["look"]
    # Never a résumé that scores lower than the one improved. If contact
    # details changed since, the review's own starting point is what to match.
    score = await _export_score(db, user, chosen, look)
    if score < _floor(run) and score < await _export_score(
        db, user, apply_choices(run.source["content"], *default_choices(run.result)), look
    ):
        raise HTTPException(
            status_code=409, detail="These choices score lower than the original resume. Switch a point back to save.",
        )
    content = account_contact.onto(plain_deep(chosen), await account_contact.load(db, user))
    await _claim_room_for_a_new_resume(db, uid)
    title = await _dedupe_title(db, uid, f"{run.source['title'][:230]} - Improved")
    resume = Resume(id=uuid.uuid4(), user_id=uid, title=title, content=content, origin="built", **look)
    db.add(resume)
    await db.flush()
    run.saved_resume_id = resume.id
    await db.commit()
    await db.refresh(resume)
    return resume
