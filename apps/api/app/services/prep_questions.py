"""Interview prep questions: made when a tailored résumé is saved to its JD.

The one way questions come into being. Analyzing a JD makes none, and neither
does opening an interview page — saving the reviewed, tailored résumé for a JD
is the user saying "this is the version I'm applying with", and that version is
what the questions are about.

The client asks for them (POST /jd/{id}/prep-questions) the moment its save
succeeds and waits on the answer. It used to be a background task the client
could not see finish, so every list of questions stayed empty until something
happened to fetch it again.

They hang off the tailoring run (PrepQuestion.session_id) that produced the
saved résumé, but are written from the résumé as saved, edits included.
"""
import hashlib
import json
import logging
import uuid
from datetime import datetime

from fastapi import HTTPException
from sqlalchemy import delete, select, func, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.credits import refund_credits, spend_credits
from app.core.usage import record_ai_usage
from app.db.models import (
    PREP_ANSWER_WINDOW, PREP_SET_WINDOW, JobDescription, PrepFollowup, PrepQuestion, Resume, TailoringSession, utcnow,
)
from app.services.ai_engine.factory import get_ai_provider
from app.services.tailoring import (
    JDAnalysis, _agent1_parse_jd, answer_followup, get_or_generate_prep_questions,
)

logger = logging.getLogger("app")


def resume_fingerprint(content: dict | None) -> str:
    """sha256 of a résumé's content, key order ignored. Stored with a set so
    the Interview Center can tell when the saved résumé has been edited since
    (the Studio keeps autosaving into it). Content only: a template or
    spacing change is not an edit the questions care about."""
    canonical = json.dumps(content or {}, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def sessions_with_questions():
    """Subquery: the ids of tailoring runs that have prep questions."""
    return select(PrepQuestion.session_id).distinct()


async def run_for_saved_resume(
    db: AsyncSession, user_id: uuid.UUID, jd_id: uuid.UUID,
    requested_session_id: uuid.UUID | None = None,
) -> TailoringSession | None:
    """The completed tailoring run a résumé saved for this JD came from.

    The run the client names when it is this user's, for this JD and finished;
    otherwise the JD's most recent completed run. None when the JD was only
    ever analyzed — then there is nothing to make questions from.
    """
    base = select(TailoringSession).where(
        TailoringSession.user_id == user_id,
        TailoringSession.jd_id == jd_id,
        TailoringSession.status == "completed",
    )
    if requested_session_id is not None:
        named = (
            await db.execute(base.where(TailoringSession.id == requested_session_id))
        ).scalar_one_or_none()
        if named is not None:
            return named
    return (
        await db.execute(base.order_by(TailoringSession.created_at.desc()).limit(1))
    ).scalars().first()


async def set_for_saved_resume(
    db: AsyncSession, session: TailoringSession, jd: JobDescription, resume_content: dict,
) -> list[PrepQuestion]:
    """The JD's set already made for this saved résumé: the run's own, or one
    another run of the same JD wrote from the very same content. Asking from
    the Studio (which names its run) and from the Interview Center (which
    can't) must find the same set, not make a second one."""
    own = list(
        (
            await db.execute(
                select(PrepQuestion)
                .where(PrepQuestion.session_id == session.id)
                .order_by(PrepQuestion.order_index)
            )
        ).scalars().all()
    )
    if own:
        return own
    return list(
        (
            await db.execute(
                select(PrepQuestion)
                .join(TailoringSession, PrepQuestion.session_id == TailoringSession.id)
                .where(
                    TailoringSession.jd_id == jd.id,
                    TailoringSession.user_id == session.user_id,
                    PrepQuestion.resume_fingerprint == resume_fingerprint(resume_content),
                )
                .order_by(PrepQuestion.order_index)
            )
        ).scalars().all()
    )


# ── One set at a time per job ───────────────────────────────────────────────
# A set takes up to a minute to write, long enough for the page to be
# refreshed or the reply to be lost. The job is claimed in the same commit
# that takes the credits, so a claim always means "being made, and paid for":
# asking again meanwhile starts nothing, and a claim left behind by a server
# restart is given its credits back once (whoever clears it refunds).

async def claim_set(db: AsyncSession, user_id: uuid.UUID, jd_id: uuid.UUID) -> datetime | None:
    """Claims the job for a new set, or None when one is being made already.
    Part of the caller's transaction: spend in it too, then commit. A lost
    set found here is refunded and taken over."""
    held = (
        await db.execute(
            select(JobDescription.prep_claimed_at).where(JobDescription.id == jd_id).with_for_update()
        )
    ).scalar_one_or_none()
    now = utcnow()
    if held is not None:
        if held > now - PREP_SET_WINDOW:
            return None
        await refund_credits(db, user_id, "prep_questions")
    await db.execute(
        update(JobDescription).where(JobDescription.id == jd_id).values(prep_claimed_at=now)
        .execution_options(synchronize_session=False)
    )
    return now


async def release_set(db: AsyncSession, jd_id: uuid.UUID, claim: datetime) -> bool:
    """Ends a claim. False when it was no longer this request's: the set took
    so long that it was given up on, and refunded then. True for a job that
    has been deleted meanwhile, whose credits nobody has given back."""
    mine = (
        await db.execute(
            update(JobDescription)
            .where(JobDescription.id == jd_id, JobDescription.prep_claimed_at == claim)
            .values(prep_claimed_at=None)
            .returning(JobDescription.id)
            .execution_options(synchronize_session=False)
        )
    ).scalar_one_or_none()
    if mine is not None:
        return True
    return (
        await db.execute(select(JobDescription.id).where(JobDescription.id == jd_id))
    ).scalar_one_or_none() is None


async def give_up_lost_sets(db: AsyncSession, user_id: uuid.UUID) -> None:
    """Refunds this user's sets the server lost mid-write. Called by the reads
    that come across one, after their own queries: it ends the read's
    transaction (a snapshot can't update a row another read has just cleared)
    and commits its own."""
    await db.commit()
    lost = (
        await db.execute(
            update(JobDescription)
            .where(
                JobDescription.user_id == user_id,
                JobDescription.prep_claimed_at <= utcnow() - PREP_SET_WINDOW,
            )
            .values(prep_claimed_at=None)
            .returning(JobDescription.id)
            .execution_options(synchronize_session=False)
        )
    ).scalars().all()
    for _ in lost:
        await refund_credits(db, user_id, "prep_questions")
    await db.commit()


async def give_up_lost_answers(
    db: AsyncSession, user_id: uuid.UUID, chains: dict[uuid.UUID, list[PrepFollowup]],
) -> None:
    """The same for follow-up answers, among the chains a read has loaded.
    Nothing to do, and no query, when none is lost."""
    ids = [f.id for chain in chains.values() for f in chain if f.lost]
    if not ids:
        return
    await db.commit()
    lost = (
        await db.execute(
            update(PrepFollowup)
            .where(PrepFollowup.id.in_(ids), PrepFollowup.claimed_at <= utcnow() - PREP_ANSWER_WINDOW)
            .values(claimed_at=None)
            .returning(PrepFollowup.id)
            .execution_options(synchronize_session=False)
        )
    ).scalars().all()
    for _ in lost:
        await refund_credits(db, user_id, "followup_answer")
    await db.commit()


async def generate_for_session(
    db: AsyncSession, session: TailoringSession, jd: JobDescription, resume_content: dict,
    *, replace: bool = False,
) -> tuple[list[PrepQuestion], bool]:
    """Writes the JD's questions, from the saved résumé, on this run. A JD has
    one set: a set already made for this résumé is kept — saving the same JD
    again must not replace questions the user may already be practicing —
    unless the user asked for a new set (replace). A new set replaces the
    JD's other runs' sets in the same commit, and is made before anything is
    removed, so a failed or empty generation leaves the old set as it was
    (and returns []).

    Returns the set and whether this call made it: False when it found one
    (one another request made meanwhile included) or made nothing, which is
    what the caller refunds on."""
    written_from = resume_content or session.tailored_content or {}
    if not replace and (have := await set_for_saved_resume(db, session, jd, written_from)):
        return have, False

    provider = get_ai_provider()
    # The JD's cached parse when it has one. A run made with a target company
    # leaves none behind (that parse is company-specific, so it isn't cached),
    # which used to mean no questions at all — parse the JD here instead.
    # Not cached either: the cache is what the displayed score was computed
    # from, and is only ever written by analyze/tailor.
    raw_cached = (jd.parsed or {}).get("agent1")
    jd_analysis: JDAnalysis | None = None
    if raw_cached:
        try:
            jd_analysis = JDAnalysis(**raw_cached)
        except Exception:
            jd_analysis = None

    # End the read above before the model runs: an open transaction keeps
    # its database connection for the whole generation (two model calls),
    # and the pool is small (app.db.session). Nothing is locked or pending
    # here, and loaded rows stay readable (expire_on_commit=False). A
    # regeneration reads nothing first, so has nothing to end.
    if db.in_transaction():
        await db.commit()
    async with record_ai_usage(session.user_id, "prep_questions"):
        if jd_analysis is None:
            jd_analysis = await _agent1_parse_jd(jd.raw_text, provider)
        questions = await get_or_generate_prep_questions(
            session.missing_skills or [],
            written_from,
            provider,
            db,
            jd_analysis=jd_analysis,
            # The target company saved beside Tailor: without it a "why this
            # company" question could only ever say "this role".
            company_name=jd.company_name,
            matched_skills=session.matched_skills or [],
        )
    fingerprint = resume_fingerprint(written_from)
    rows = [
        PrepQuestion(
            id=uuid.uuid4(), session_id=session.id, topic=q.topic, question=q.question,
            answer_framework=q.answer_framework, likely_answer=q.likely_answer or None,
            interviewer_intent=q.interviewer_intent or None, resume_fingerprint=fingerprint,
            is_gap_based=q.is_gap_based, source=q.source, basis=q.basis, order_index=q.order_index,
        )
        for q in questions
    ]
    # Each question's first follow-up: shown with it, answered on request.
    followups = [
        PrepFollowup(question_id=row.id, position=1, question=q.follow_up)
        for row, q in zip(rows, questions)
        if q.follow_up
    ]
    if replace and not rows:
        return [], False  # nothing to swap in; the old set stays
    # Two requests can both get this far for one JD: Save to JD pressed
    # twice, a second tab, the JD page's or the Interview Center's "Generate"
    # at the same time — even for two different runs. Checking for a set and
    # then adding one used to let both add one (test ATK-038). The JD's row
    # is locked until this commits, so the second waits here, then finds the
    # first's set and keeps it.
    job = await db.execute(select(JobDescription.id).where(JobDescription.id == jd.id).with_for_update())
    if job.scalar_one_or_none() is None:
        raise HTTPException(
            status_code=404,
            detail="This job was deleted while its questions were being made. No credits were used.",
        )
    if replace:
        await db.execute(delete(PrepQuestion).where(PrepQuestion.session_id == session.id))
    elif have := await set_for_saved_resume(db, session, jd, written_from):
        await db.commit()  # lets the next one in
        return have, False
    if rows:
        # One set per JD: this one replaces any other run's.
        await db.execute(
            delete(PrepQuestion).where(
                PrepQuestion.session_id.in_(
                    select(TailoringSession.id).where(
                        TailoringSession.jd_id == jd.id,
                        TailoringSession.user_id == session.user_id,
                        TailoringSession.id != session.id,
                    )
                )
            )
        )
        db.add_all(rows)
        await db.flush()  # the questions exist before their follow-ups point at them
        db.add_all(followups)
    await db.commit()
    for r in rows:
        await db.refresh(r)
    return rows, bool(rows)


async def latest_session_with_questions(
    db: AsyncSession, user_id: uuid.UUID, jd_id: uuid.UUID,
) -> TailoringSession | None:
    """The JD's most recent completed run that has questions — the set the
    Interview Center and the JD page show. Not simply its latest run: a later
    re-tailor that was never saved has none, and used to hide the set that
    exists."""
    return (
        await db.execute(
            select(TailoringSession)
            .where(
                TailoringSession.user_id == user_id,
                TailoringSession.jd_id == jd_id,
                TailoringSession.status == "completed",
                TailoringSession.id.in_(sessions_with_questions()),
            )
            .order_by(TailoringSession.created_at.desc())
            .limit(1)
        )
    ).scalars().first()


def latest_with_questions_per_jd(user_id: uuid.UUID):
    """Subquery (jd_id, latest_created_at) over runs that have questions."""
    return (
        select(
            TailoringSession.jd_id,
            func.max(TailoringSession.created_at).label("latest_created_at"),
        )
        .where(
            TailoringSession.user_id == user_id,
            TailoringSession.status == "completed",
            TailoringSession.id.in_(sessions_with_questions()),
        )
        .group_by(TailoringSession.jd_id)
        .subquery()
    )


async def followups_by_question(
    db: AsyncSession, question_ids: list[uuid.UUID],
) -> dict[uuid.UUID, list[PrepFollowup]]:
    """Each question's follow-up chain, in order."""
    if not question_ids:
        return {}
    rows = (
        await db.execute(
            select(PrepFollowup)
            .where(PrepFollowup.question_id.in_(question_ids))
            .order_by(PrepFollowup.question_id, PrepFollowup.position)
        )
    ).scalars().all()
    out: dict[uuid.UUID, list[PrepFollowup]] = {}
    for r in rows:
        out.setdefault(r.question_id, []).append(r)
    return out


async def answer_followup_for_user(
    db: AsyncSession, user_id: uuid.UUID, email: str | None, followup_id: uuid.UUID,
) -> list[PrepFollowup]:
    """Writes the likely answer to one follow-up and adds the next follow-up.
    Returns the question's whole chain.

    Charged ("followup_answer") only when an answer is written: one already
    written comes back free. The row is claimed in the commit that takes the
    credits, so a double click or a second tab can't pay twice for the same
    answer; a failed answer gives the credits back and releases the claim,
    and so does one lost mid-write (give_up_lost_answers, or here)."""
    found = (
        await db.execute(
            select(PrepFollowup, PrepQuestion, TailoringSession)
            .join(PrepQuestion, PrepFollowup.question_id == PrepQuestion.id)
            .join(TailoringSession, PrepQuestion.session_id == TailoringSession.id)
            .where(PrepFollowup.id == followup_id, TailoringSession.user_id == user_id)
        )
    ).first()
    if found is None:
        raise HTTPException(status_code=404, detail="Follow-up not found")
    followup, question, session = found
    # Plain values: a rollback below expires the ORM objects.
    fid, qid, position = followup.id, question.id, followup.position

    async def chain() -> list[PrepFollowup]:
        return (await followups_by_question(db, [qid])).get(qid, [])

    now = (
        await db.execute(
            select(PrepFollowup.answer, PrepFollowup.claimed_at).where(PrepFollowup.id == fid).with_for_update()
        )
    ).first()
    if now is None:
        raise HTTPException(status_code=404, detail="Follow-up not found")
    if now.answer:
        await db.commit()
        db.expire_all()
        return await chain()
    claim = utcnow()
    if now.claimed_at is not None:
        if now.claimed_at > claim - PREP_ANSWER_WINDOW:
            await db.commit()
            raise HTTPException(status_code=409, detail="This answer is already being written.")
        await refund_credits(db, user_id, "followup_answer")  # the one that was lost
    await db.execute(
        update(PrepFollowup).where(PrepFollowup.id == fid).values(claimed_at=claim)
        .execution_options(synchronize_session=False)
    )
    try:
        await spend_credits(db, user_id, "followup_answer", email=email)
    except HTTPException:
        await db.rollback()  # the claim goes with it
        raise
    await db.commit()

    async def release() -> bool:
        """Whether the claim was still this request's, and so its refund."""
        return (
            await db.execute(
                update(PrepFollowup).where(PrepFollowup.id == fid, PrepFollowup.claimed_at == claim)
                .values(claimed_at=None).returning(PrepFollowup.id)
                .execution_options(synchronize_session=False)
            )
        ).scalar_one_or_none() is not None

    try:
        jd = (
            await db.execute(select(JobDescription).where(JobDescription.id == session.jd_id))
        ).scalar_one_or_none()
        resume_content = session.tailored_content or {}
        if jd is not None and jd.tailored_resume_id:
            saved = (
                await db.execute(
                    select(Resume).where(Resume.id == jd.tailored_resume_id, Resume.user_id == user_id)
                )
            ).scalar_one_or_none()
            if saved is not None and saved.content:
                resume_content = saved.content
        jd_analysis: JDAnalysis | None = None
        raw_cached = ((jd.parsed if jd else None) or {}).get("agent1")
        if raw_cached:
            try:
                jd_analysis = JDAnalysis(**raw_cached)
            except Exception:
                jd_analysis = None
        earlier = [
            (f.question, f.answer)
            for f in await chain()
            if f.position < position and f.answer
        ]
        # The reads above end here, so the connection is free while the
        # model writes (app.db.session: the pool is small). The claim was
        # committed already; values used later are plain (fid, qid).
        await db.commit()
        async with record_ai_usage(user_id, "followup_answer"):
            result = await answer_followup(
                jd_analysis=jd_analysis,
                jd_text=jd.raw_text if jd else "",
                matched_skills=session.matched_skills or [],
                missing_skills=session.missing_skills or [],
                resume_content=resume_content,
                question=question.question,
                likely_answer=question.likely_answer or question.answer_framework,
                earlier=earlier,
                follow_up=followup.question,
                provider=get_ai_provider(),
            )
        answer = result.likely_answer.strip()
        if not answer:
            raise ValueError("empty follow-up answer")
    except Exception:
        logger.exception("follow-up answer failed (followup=%s)", fid)
        await db.rollback()
        if await release() or utcnow() - claim < PREP_ANSWER_WINDOW:
            await refund_credits(db, user_id, "followup_answer")
        await db.commit()
        raise HTTPException(
            status_code=502,
            detail="Couldn't write this answer. No credits were used - try again.",
        )

    # The set can be replaced while the answer was being written — Regenerate,
    # or a new résumé's set, in another tab — and its follow-ups go with it.
    # Writing on regardless failed after the credits were taken (the next
    # follow-up pointed at a question that was gone). Lock the question
    # (FOR KEY SHARE: a delete of it waits for this) and then the follow-up,
    # in the order a delete takes them, so the two can't deadlock; if either
    # is gone, nothing is written and the credits come back.
    still_there = (
        await db.execute(
            select(PrepQuestion.id).where(PrepQuestion.id == qid).with_for_update(read=True, key_share=True)
        )
    ).scalar_one_or_none() and (
        await db.execute(select(PrepFollowup.id).where(PrepFollowup.id == fid).with_for_update())
    ).scalar_one_or_none()
    if not still_there:
        await db.rollback()
        # Past the window it may have been refunded as lost before it went.
        if utcnow() - claim < PREP_ANSWER_WINDOW:
            await refund_credits(db, user_id, "followup_answer")
        await db.commit()
        raise HTTPException(
            status_code=409,
            detail="This question was replaced by a new set while the answer was being written. No credits were used.",
        )
    await db.execute(
        update(PrepFollowup).where(PrepFollowup.id == fid, PrepFollowup.answer.is_(None))
        .values(answer=answer, claimed_at=None)
        .execution_options(synchronize_session=False)
    )
    next_question = result.next_follow_up.strip()
    if next_question:
        await db.execute(
            pg_insert(PrepFollowup)
            .values(id=uuid.uuid4(), question_id=qid, position=position + 1,
                    question=next_question, created_at=utcnow())
            .on_conflict_do_nothing(constraint="uq_prep_followups_question_position")
        )
    await db.commit()
    db.expire_all()
    return await chain()
