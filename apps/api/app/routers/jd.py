import logging
import uuid
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func
from sqlalchemy.orm import selectinload
from app.db.session import get_db, read_from_one_snapshot
from app.db.models import JobDescription, TailoringSession, PrepQuestion, CoverLetter, Resume
from app.core.security import get_current_user
from app.core.rate_limit import ai_global_limit, limiter
from app.core.credits import spend_credits, refund_credits
from app.core.usage import record_ai_usage
from app.routers.cover_letters import remove_letter_files
from app.schemas.jd import JDCompanyUpdate, JDCreate, JDOut, JDStatusUpdate, JDTitleUpdate
from app.services.plain_text import plain_text
from app.services.tailor_runs import give_up_lost_runs
from app.services.prep_access import require_prep
from app.services.prep_questions import (
    claim_set, generate_for_session, give_up_lost_sets, latest_session_with_questions, release_set,
    resume_fingerprint, run_for_saved_resume, set_for_saved_resume,
)

router = APIRouter(prefix="/jd", tags=["jd"])
logger = logging.getLogger("app")


@router.post("", response_model=JDOut, status_code=201)
@limiter.limit("20/minute")
async def create_jd(
    request: Request,
    response: Response,
    body: JDCreate,
    user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    uid = uuid.UUID(user["sub"])
    # Saved as keyboard text (services/plain_text.py); the text as pasted is
    # kept only to find a JD saved before that, which still holds it.
    pasted = body.raw_text.strip()
    raw_text = plain_text(pasted)
    company_name = (body.company_name or "").strip() or None

    # Re-submitting the same JD text (e.g. clicking "Analyze Description"
    # again on unchanged text) must not silently create a duplicate entry —
    # every duplicate starts with an empty parse cache, which defeats the
    # determinism /ai/analyze relies on (same JD → same cached skill list →
    # same score) and wastes an AI call re-parsing text we've already parsed.
    # .first() rather than .scalar_one_or_none() — accounts that used the app
    # before this dedup check existed can already have multiple rows with
    # identical raw_text (every resubmission used to create a new one), and
    # .scalar_one_or_none() throws MultipleResultsFound the moment more than
    # one match exists. Oldest first: the earliest entry for this text is the
    # one most likely to already carry an analyzed skill cache.
    existing = (
        await db.execute(
            select(JobDescription)
            .where(
                JobDescription.user_id == uid,
                JobDescription.raw_text.in_({raw_text, pasted}),
            )
            .order_by(JobDescription.created_at.asc())
            .limit(1)
        )
    ).scalars().first()
    if existing is not None:
        # Honor the caller's requested title even on a content match — the
        # earlier "reuse silently, ignore the title" behavior meant an
        # explicit "Save As" name could go in and never actually take
        # effect (or show up anywhere) whenever the pasted text happened to
        # match a previously saved JD, which is exactly what "Save As" is
        # supposed to prevent being confusing about.
        # Same for a company typed with it: blank leaves the saved one alone.
        changed = False
        if body.title and body.title.strip() and body.title.strip() != existing.title:
            existing.title = body.title.strip()[:255]
            changed = True
        if company_name and company_name != existing.company_name:
            existing.company_name = company_name
            changed = True
        if changed:
            await db.commit()
            await db.refresh(existing)
        response.status_code = status.HTTP_200_OK
        return existing

    # No model call here any more. This used to run a legacy skill extractor
    # whose output the JD page showed beside Agent 1's matched/not-matched
    # columns, where the two disagreed. Agent 1 runs on Analyze and now feeds
    # both, so creating a JD is a plain insert — instant, and one paid call
    # cheaper. `parsed` starts empty and Analyze fills in agent1/semantic.
    title = body.title or raw_text.split("\n")[0][:120] or "Untitled JD"
    jd = JobDescription(
        user_id=uid,
        title=title,
        raw_text=raw_text,
        parsed={},
        company_name=company_name,
    )
    db.add(jd)
    await db.commit()
    await db.refresh(jd)
    return jd


@router.get("", response_model=list[JDOut])
async def list_jds(user=Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    uid = uuid.UUID(user["sub"])
    result = await db.execute(
        select(JobDescription)
        .where(JobDescription.user_id == uid)
        .order_by(JobDescription.created_at.desc())
    )
    jds = result.scalars().all()

    # Latest completed session's score per JD, same "latest per group" pattern
    # as get_jd_details below — batched here instead of one query per JD.
    latest_scores: dict[uuid.UUID, int | None] = {}
    if jds:
        latest_per_jd = (
            select(
                TailoringSession.jd_id,
                func.max(TailoringSession.created_at).label("latest_created_at"),
            )
            .where(
                TailoringSession.user_id == uid,
                TailoringSession.status == "completed",
                TailoringSession.jd_id.in_([jd.id for jd in jds]),
            )
            .group_by(TailoringSession.jd_id)
            .subquery()
        )
        score_result = await db.execute(
            select(TailoringSession.jd_id, TailoringSession.ats_score).join(
                latest_per_jd,
                (TailoringSession.jd_id == latest_per_jd.c.jd_id)
                & (TailoringSession.created_at == latest_per_jd.c.latest_created_at),
            )
        )
        latest_scores = dict(score_result.all())

    if any(jd.questions_lost for jd in jds):
        await give_up_lost_sets(db, uid)
    if jds:
        await give_up_lost_runs(db, uid)

    return [
        JDOut(
            id=jd.id, user_id=jd.user_id, title=jd.title, raw_text=jd.raw_text,
            parsed=jd.parsed, status=jd.status, created_at=jd.created_at,
            ats_score=latest_scores.get(jd.id),
            tailored_resume_id=jd.tailored_resume_id,
            company_name=jd.company_name,
            questions_pending=jd.questions_pending,
        )
        for jd in jds
    ]


@router.get("/{jd_id}", response_model=JDOut)
async def get_jd(jd_id: uuid.UUID, user=Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(JobDescription).where(
            JobDescription.id == jd_id,
            JobDescription.user_id == uuid.UUID(user["sub"]),
        )
    )
    jd = result.scalar_one_or_none()
    if not jd:
        raise HTTPException(status_code=404, detail="JD not found")
    return jd


async def _require_own_jd(db: AsyncSession, jd_id: uuid.UUID, uid: uuid.UUID) -> JobDescription:
    """404 unless the JD is the caller's: a JD someone else owns answers
    exactly like one that doesn't exist, on every route (test API-001)."""
    jd = (
        await db.execute(select(JobDescription).where(JobDescription.id == jd_id, JobDescription.user_id == uid))
    ).scalar_one_or_none()
    if jd is None:
        raise HTTPException(status_code=404, detail="JD not found")
    return jd


@router.get("/{jd_id}/latest-session")
async def get_latest_session(jd_id: uuid.UUID, user=Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Most recent tailoring session for this JD, if any — lets the frontend
    route a "prepare for interview?" prompt to an existing session without
    requiring the user to re-tailor just to get there."""
    await _require_own_jd(db, jd_id, uuid.UUID(user["sub"]))
    result = await db.execute(
        select(TailoringSession.id)
        .where(
            TailoringSession.jd_id == jd_id,
            TailoringSession.user_id == uuid.UUID(user["sub"]),
            TailoringSession.status == "completed",
        )
        .order_by(TailoringSession.created_at.desc())
        .limit(1)
    )
    session_id = result.scalar_one_or_none()
    return {"session_id": str(session_id) if session_id else None}


@router.get("/{jd_id}/details")
async def get_jd_details(jd_id: uuid.UUID, user=Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Everything generated from this JD so far — the latest tailored resume
    and its interview prep progress — so the JD detail page can show them
    directly instead of the user having to re-tailor or dig through
    Interview Center to find work already done for this JD."""
    await read_from_one_snapshot(db)
    uid = uuid.UUID(user["sub"])
    jd = await _require_own_jd(db, jd_id, uid)
    result = await db.execute(
        select(TailoringSession)
        .options(selectinload(TailoringSession.resume))
        .where(
            TailoringSession.jd_id == jd_id,
            TailoringSession.user_id == uid,
            TailoringSession.status == "completed",
        )
        .order_by(TailoringSession.created_at.desc())
        .limit(1)
    )
    session = result.scalars().first()

    # The resume the user explicitly saved (Studio's "Save tailored resume")
    # for this JD, if any — distinct from session.resume, which is the
    # resume tailoring was RUN against (the input, not the reviewed/saved
    # output). Preferred over session.resume whenever it exists, since it's
    # what the user actually chose to keep for this JD.
    tailored_resume = None
    if jd.tailored_resume_id:
        tr_result = await db.execute(
            select(Resume).where(Resume.id == jd.tailored_resume_id, Resume.user_id == uid)
        )
        tailored_resume = tr_result.scalar_one_or_none()

    if not session and not tailored_resume:
        return {
            "session_id": None,
            "ats_score": None,
            "resume_id": None,
            "resume_title": None,
            "resume_pdf_url": None,
            "session_created_at": None,
            "questions_total": 0,
            "questions_practiced": 0,
            "questions_session_id": None,
            "questions_match_resume": None,
            "questions_pending": False,
            "resume_saved": False,
        }

    # Questions come from the run that has them, which need not be the latest
    # (a later re-tailor that was never saved has none).
    questions_total = questions_practiced = 0
    questions_session = await latest_session_with_questions(db, uid, jd_id)
    if questions_session:
        q_result = await db.execute(
            select(
                func.count(PrepQuestion.id),
                func.count(PrepQuestion.practiced_at),
            ).where(PrepQuestion.session_id == questions_session.id)
        )
        questions_total, questions_practiced = q_result.one()

    # Whether the set was written from the saved résumé as it is now: a set
    # for this résumé comes back free; any other is replaced by a new one.
    # None when unknown (no set, no saved résumé, a set from before 052).
    questions_match_resume = None
    if questions_session and tailored_resume is not None:
        written_from = (
            await db.execute(
                select(PrepQuestion.resume_fingerprint)
                .where(PrepQuestion.session_id == questions_session.id)
                .limit(1)
            )
        ).scalar_one_or_none()
        if written_from is not None:
            questions_match_resume = written_from == resume_fingerprint(tailored_resume.content)

    resume_for_display = tailored_resume or (session.resume if session else None)
    if jd.questions_lost:
        await give_up_lost_sets(db, uid)

    return {
        "session_id": str(session.id) if session else None,
        "ats_score": session.ats_score if session else None,
        "resume_id": str(resume_for_display.id) if resume_for_display else None,
        "resume_title": resume_for_display.title if resume_for_display else None,
        "resume_pdf_url": resume_for_display.pdf_url if resume_for_display else None,
        "session_created_at": session.created_at.isoformat() if session else None,
        "questions_total": questions_total,
        "questions_practiced": questions_practiced,
        "questions_session_id": str(questions_session.id) if questions_session else None,
        "questions_match_resume": questions_match_resume,
        # A set is being made right now, by this page or another.
        "questions_pending": jd.questions_pending,
        # Questions are made from the tailored résumé saved to this JD.
        "resume_saved": tailored_resume is not None,
    }


class PrepQuestionsRequest(BaseModel):
    # The tailoring run the saved résumé came out of; else the JD's latest.
    tailoring_session_id: uuid.UUID | None = None
    # Replace the existing set with a new one (and charge for it) instead of
    # returning it — the "Regenerate questions" action.
    regenerate: bool = False


# Why a set didn't come, by whether it was to replace one.
_NOT_MADE = {
    False: "The questions couldn't be made. No credits were used - try again.",
    True: "A new set couldn't be made. Your current questions are unchanged and no credits were used - try again.",
}


@router.post("/{jd_id}/prep-questions", dependencies=[Depends(require_prep)])
@limiter.limit("10/minute")
@ai_global_limit
async def generate_jd_prep_questions(
    request: Request,
    response: Response,
    jd_id: uuid.UUID,
    body: PrepQuestionsRequest | None = None,
    user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Interview prep questions for a JD whose tailored résumé is saved. The
    client calls this right after Save to JD and waits for it; the JD page
    also offers it for a JD saved before that was so. Returns the existing
    set if there is one, unless regenerate asks for a new one in its place.
    While a set is being made, asking again starts and charges nothing: 202
    with `pending`, and GET /jd or /jd/{id}/details says when it is done.
    Refuses a JD that was only analyzed: questions are about the résumé you
    are applying with."""
    uid = uuid.UUID(user["sub"])
    jd = (
        await db.execute(
            select(JobDescription).where(JobDescription.id == jd_id, JobDescription.user_id == uid)
        )
    ).scalar_one_or_none()
    if not jd:
        raise HTTPException(status_code=404, detail="JD not found")
    saved = None
    if jd.tailored_resume_id:
        saved = (
            await db.execute(
                select(Resume).where(Resume.id == jd.tailored_resume_id, Resume.user_id == uid)
            )
        ).scalar_one_or_none()
    session = await run_for_saved_resume(
        db, uid, jd_id, body.tailoring_session_id if body else None,
    )
    if saved is None or session is None:
        raise HTTPException(
            status_code=409,
            detail="Tailor your résumé to this job and save it to the JD first - that is what interview questions are made from.",
        )
    # An existing set for this saved résumé is returned as it is, free —
    # whichever run it hangs off, so the Studio and the Interview Center
    # find the same one. Making one — first time or regenerated — is a model
    # call, so it is charged: the cost is reserved up front (atomically, so
    # simultaneous requests can't share credits), committed before the model
    # runs, and refunded if nothing was made or the set that comes back is
    # one another request made meanwhile.
    regenerate = bool(body and body.regenerate)
    have = await set_for_saved_resume(db, session, jd, saved.content)
    makes_new = regenerate or not have
    email = user.get("email")
    if makes_new:
        # The claim and the charge are one commit: out of credits (402) or a
        # crash before it leaves neither.
        claim = await claim_set(db, uid, jd_id)
        if claim is None:
            await db.commit()
            response.status_code = status.HTTP_202_ACCEPTED
            return {"session_id": str(session.id), "questions_total": len(have), "pending": True}
        await spend_credits(db, uid, "prep_questions", email=email)
        await db.commit()
    try:
        async with record_ai_usage(uid, "prep_questions") as calls:
            rows, made = await generate_for_session(db, session, jd, saved.content, replace=regenerate)
    except Exception as exc:
        if makes_new:
            await db.rollback()
            if await release_set(db, jd_id, claim):
                await refund_credits(db, uid, "prep_questions")
            await db.commit()
        if isinstance(exc, HTTPException):
            raise
        logger.exception("making interview questions failed (jd=%s)", jd_id)
        raise HTTPException(status_code=502, detail=_NOT_MADE[regenerate])
    if makes_new:
        if await release_set(db, jd_id, claim) and (not made or not calls):
            await refund_credits(db, uid, "prep_questions")
        await db.commit()
    if not rows:
        raise HTTPException(status_code=502, detail=_NOT_MADE[regenerate])
    # The run the set hangs off: an existing set may be another run's.
    return {"session_id": str(rows[0].session_id if rows else session.id), "questions_total": len(rows)}


@router.get("/{jd_id}/cover-letter")
async def get_jd_cover_letter(jd_id: uuid.UUID, user=Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Latest saved cover letter for this JD — the JD detail page's
    "Generated for This JD" card and the Studio's next step use this to open
    it, or offer to write one if there's none yet. An unsaved draft is not
    the JD's letter."""
    uid = uuid.UUID(user["sub"])
    await _require_own_jd(db, jd_id, uid)
    result = await db.execute(
        select(CoverLetter)
        .where(CoverLetter.jd_id == jd_id, CoverLetter.user_id == uid, CoverLetter.saved_at.is_not(None))
        .order_by(CoverLetter.created_at.desc())
        .limit(1)
    )
    letter = result.scalars().first()
    if not letter:
        return {"cover_letter_id": None, "status": None, "created_at": None}
    return {
        "cover_letter_id": str(letter.id),
        "status": letter.status,
        "created_at": letter.created_at.isoformat(),
    }


@router.delete("/{jd_id}", status_code=204)
async def delete_jd(
    jd_id: uuid.UUID,
    user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(JobDescription).where(
            JobDescription.id == jd_id,
            JobDescription.user_id == uuid.UUID(user["sub"]),
        )
    )
    jd = result.scalar_one_or_none()
    if not jd:
        raise HTTPException(status_code=404, detail="JD not found")
    # Its cover letters go with it (ON DELETE CASCADE); their PDFs in Storage
    # don't, so they're removed once the rows are gone.
    letter_files = (
        await db.execute(
            select(CoverLetter.pdf_url).where(CoverLetter.jd_id == jd.id, CoverLetter.pdf_url.isnot(None))
        )
    ).scalars().all()
    await db.delete(jd)
    await db.commit()
    remove_letter_files(list(letter_files))


@router.patch("/{jd_id}/title", response_model=JDOut)
async def update_jd_title(
    jd_id: uuid.UUID,
    body: JDTitleUpdate,
    user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(JobDescription).where(
            JobDescription.id == jd_id,
            JobDescription.user_id == uuid.UUID(user["sub"]),
        )
    )
    jd = result.scalar_one_or_none()
    if not jd:
        raise HTTPException(status_code=404, detail="JD not found")
    jd.title = body.title
    await db.commit()
    await db.refresh(jd)
    return jd


@router.patch("/{jd_id}/company", response_model=JDOut)
async def update_jd_company(
    jd_id: uuid.UUID,
    body: JDCompanyUpdate,
    user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Save the target company for this JD, so tailoring it again prefills it."""
    result = await db.execute(
        select(JobDescription).where(
            JobDescription.id == jd_id,
            JobDescription.user_id == uuid.UUID(user["sub"]),
        )
    )
    jd = result.scalar_one_or_none()
    if not jd:
        raise HTTPException(status_code=404, detail="JD not found")
    jd.company_name = body.company_name.strip() or None
    await db.commit()
    await db.refresh(jd)
    return jd


@router.patch("/{jd_id}/status", response_model=JDOut)
async def update_jd_status(
    jd_id: uuid.UUID,
    body: JDStatusUpdate,
    user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(JobDescription).where(
            JobDescription.id == jd_id,
            JobDescription.user_id == uuid.UUID(user["sub"]),
        )
    )
    jd = result.scalar_one_or_none()
    if not jd:
        raise HTTPException(status_code=404, detail="JD not found")

    jd.status = body.status
    await db.commit()
    await db.refresh(jd)
    return jd
