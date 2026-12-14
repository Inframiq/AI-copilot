import asyncio
import base64
import json
import logging
import uuid
from datetime import timezone
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response, status, UploadFile, File, Form
from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import func, select, text, update
from app.db.session import get_db, AsyncSessionLocal
from app.db.models import Resume, JobDescription, ResumeDeletionLog
from app.core.security import get_current_user
from app.core.rate_limit import ai_global_limit, limiter
from app.core.credits import spend_credits, refund_credits
from app.core.nul_chars import _without_nul
from app.core.usage import record_ai_usage
from app.schemas.resume import (
    ResumeCreate, ResumeUpdate, ResumeOut, UploadedResumeOut, UnplacedSection, PdfGenerateRequest,
    OriginalFileOut, ReadUploadOut, OtherPersonOut, LeftOutText, ResumesMadeOut, AtsScoreRequest,
)
from app.schemas.ai import GenerateResumeRequest, GenerateResumeOut
from app.services.skill_identity import tidy_skills
from app.services import account_contact, ats_access
from app.services.job_reading import shown_reading
from app.services.pdf import (
    UPLOAD_FONT,
    generate_pdf, generate_pdf_with_meta, upload_pdf, get_signed_url,
    render_resume_html_with_meta, PhotoRequiredError, photo_owned_by, ALLOWED_TEMPLATES,
)
from app.services.ats_check import check_accent, check_against_jd, check_pdf, has_points
from app.services.ats_report import build_report, skipped_for_own_export
from app.services.resume_layout import LINKS_MARK
from app.services.upload_check import check_upload
from app.services.jd_requirements import with_requirements
from app.services.tailoring import JDAnalysis
from app.services.resume_parser import ResumeUnreadable, parse_resume_text, without_instructions
from app.services import sandbox
from app.services.resume_generator import generate_resume
from app.services.summary_writer import facts_hold, write_summary
from app.services.ai_engine.factory import get_ai_provider
from supabase import create_client
from app.core.config import settings

router = APIRouter(prefix="/resumes", tags=["resumes"])
logger = logging.getLogger("app")

# Singleton Supabase service-role client — one connection pool per process
_sb_client = None


def _supabase():
    global _sb_client
    if _sb_client is None:
        _sb_client = create_client(settings.supabase_url, settings.supabase_service_role_key)
    return _sb_client


def _remove_stored_file(path: str) -> None:
    """Best effort: a file left behind is wasted space, never a broken
    résumé, so a failure here is logged rather than raised."""
    try:
        _supabase().storage.from_("resumes").remove([path])
    except Exception:
        logger.warning("could not remove stored file %s", path, exc_info=True)


_MAX_RESUMES_PER_USER = 5


async def _ensure_room_for_a_new_resume(db: AsyncSession, user_id: uuid.UUID) -> None:
    """Refuse (409) to create a résumé past _MAX_RESUMES_PER_USER — never
    delete one to make room. The oldest unprotected résumé used to be deleted
    silently, and people lost work without being asked.

    The refusal carries what the web app's popup needs to ask instead: every
    résumé (newest first) with whether it's the profile's main résumé or the
    one saved for a JD, how many must go (more than one for anyone already
    over the limit — protected résumés were never evicted), and which would
    have gone (the oldest unprotected). The user exports or picks, the app
    deletes through DELETE /resumes/{id}, then retries the create.

    Called before any credits are charged, so a refusal costs nothing.
    """
    rows = (
        await db.execute(
            select(Resume.id, Resume.title, Resume.updated_at, Resume.template_id)
            .where(Resume.user_id == user_id)
            .order_by(Resume.updated_at.desc())
        )
    ).all()
    if len(rows) < _MAX_RESUMES_PER_USER:
        return

    master_id = await _master_resume_id(db, user_id)
    jd_for: dict[uuid.UUID, str] = {
        rid: title
        for rid, title in (
            await db.execute(
                select(JobDescription.tailored_resume_id, JobDescription.title).where(
                    JobDescription.user_id == user_id,
                    JobDescription.tailored_resume_id.isnot(None),
                )
            )
        ).all()
    }

    need = len(rows) - _MAX_RESUMES_PER_USER + 1
    oldest_first = list(reversed(rows))
    # The master résumé is never suggested: it is deleted from Profile only.
    unprotected = [r.id for r in oldest_first if r.id != master_id and r.id not in jd_for]
    protected = [r.id for r in oldest_first if r.id != master_id and r.id in jd_for]
    suggested = (unprotected + protected)[:need]

    raise HTTPException(
        status_code=409,
        detail={
            "code": "resume_limit",
            "message": (
                f"You can keep up to {_MAX_RESUMES_PER_USER} résumés. "
                + ("Delete one" if need == 1 else f"Delete {need}")
                + " to add another."
            ),
            "limit": _MAX_RESUMES_PER_USER,
            "need": need,
            "suggested": [str(i) for i in suggested],
            "resumes": [
                {
                    "id": str(r.id),
                    "title": r.title,
                    "updated_at": r.updated_at.isoformat() if r.updated_at else None,
                    "template_id": r.template_id,
                    "is_master": r.id == master_id,
                    "jd_title": jd_for.get(r.id),
                }
                for r in rows
            ],
        },
    )


async def _claim_room_for_a_new_resume(db: AsyncSession, user_id: uuid.UUID) -> None:
    """_ensure_room_for_a_new_resume, made safe for requests sent together:
    called in the transaction that inserts the résumé, it holds this user's
    résumé count still until that commits. Unlocked, several creates sent at
    once with four résumés all counted four and all went in (test ATK-038);
    now each waits its turn and the one past the limit is refused. Callers
    that run a model first still check up front, so a refusal is usually
    free, and refund if this later check refuses."""
    await db.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"),
        {"key": f"kripax:resumes:{user_id}"},
    )
    await _ensure_room_for_a_new_resume(db, user_id)


async def _master_resume_id(db: AsyncSession, user_id: uuid.UUID) -> uuid.UUID | None:
    """career_profiles.master_resume_id for this user, if set."""
    master = (
        await db.execute(
            text(
                "SELECT master_resume_id FROM career_profiles "
                "WHERE user_id = :uid AND master_resume_id IS NOT NULL"
            ),
            {"uid": str(user_id)},
        )
    ).scalar_one_or_none()
    return uuid.UUID(str(master)) if master else None


async def _is_master_resume(db: AsyncSession, user_id: uuid.UUID, resume_id: uuid.UUID) -> bool:
    """Whether career_profiles.master_resume_id points at this résumé."""
    result = await db.execute(
        text("SELECT 1 FROM career_profiles WHERE user_id = :uid AND master_resume_id = :rid"),
        {"uid": str(user_id), "rid": str(resume_id)},
    )
    return result.first() is not None


async def _dedupe_title(db: AsyncSession, user_id: uuid.UUID, base_title: str) -> str:
    """Appends "(2)", "(3)", ... when base_title collides with one of this
    user's existing resume titles — otherwise every upload/generate of the
    same underlying resume (re-uploading the same PDF, regenerating from the
    same profile) produces an identically-titled row with no way to tell
    them apart in a list."""
    existing = (
        await db.execute(select(Resume.title).where(Resume.user_id == user_id))
    ).scalars().all()
    if base_title not in existing:
        return base_title
    existing_set = set(existing)
    n = 2
    while f"{base_title} ({n})" in existing_set:
        n += 1
    return f"{base_title} ({n})"


# Upload only accepts PDF — the uploaded file is stored untouched as the
# user's master copy and shown verbatim in Preview, so there's no DOCX/DOC
# conversion path (and no need for a LibreOffice dependency). Users with a
# DOCX resume convert it to PDF themselves before uploading.
_ALLOWED_MIME = {"application/pdf"}
_MAX_UPLOAD_BYTES = 10 * 1024 * 1024
_MAGIC: list[tuple[bytes, str]] = [
    (b"%PDF", "pdf"),
]

# One list of templates: the renderer's.
_VALID_TEMPLATES = ALLOWED_TEMPLATES


def _check_magic_bytes(data: bytes) -> None:
    """Raise ValueError if the file doesn't start with a recognised magic sequence."""
    for magic, _ in _MAGIC:
        if data[: len(magic)] == magic:
            return
    raise ValueError("Unrecognised file format - only PDF and DOCX are supported.")


@router.get("", response_model=list[ResumeOut])
async def list_resumes(user=Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    uid = uuid.UUID(user["sub"])
    result = await db.execute(select(Resume).where(Resume.user_id == uid))
    resumes = result.scalars().all()
    # Which one is the profile's master résumé: the lists mark it, and offer
    # no Delete for it (it is deleted from Profile only, see delete_resume).
    master_id = await _master_resume_id(db, uid)
    for r in resumes:
        r.is_master = r.id == master_id
    return resumes


@router.get("/made", response_model=ResumesMadeOut)
async def resumes_made(user=Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """How many résumés this account has built and tailored, deleted ones
    included (the Dashboard's fourth card; the user, 2026-12-08). Uploads
    aren't counted, and deletions from before migration 061 aren't on
    record."""
    uid = uuid.UUID(user["sub"])
    counts = {"built": 0, "tailored": 0}
    for model in (Resume, ResumeDeletionLog):
        rows = await db.execute(
            select(model.origin, func.count())
            .where(model.user_id == uid, model.origin.in_(tuple(counts)))
            .group_by(model.origin)
        )
        for origin, n in rows.all():
            counts[origin] += n
    return ResumesMadeOut(**counts, total=counts["built"] + counts["tailored"])


@router.post("", response_model=ResumeOut, status_code=status.HTTP_201_CREATED)
async def create_resume(body: ResumeCreate, user=Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    # Saving with jd_id is what makes the JD's interview prep questions: the
    # client calls POST /jd/{jd_id}/prep-questions straight after, and waits
    # on it, so every view of the questions updates the moment they exist.
    uid = uuid.UUID(user["sub"])
    payload = body.model_dump(exclude={"jd_id"})
    # The account's name, email and phone, whatever the request says.
    payload["content"] = account_contact.onto(payload.get("content") or {}, await account_contact.load(db, user))
    # Each skill once (skill_identity): a tailored copy merged its own
    # skills with the ones picked in review and could hold both spellings.
    payload["content"] = tidy_skills(payload["content"])
    # The size columns are NOT NULL; None means "not chosen", which the
    # column default already encodes. Passing it through writes a NULL.
    for field in ("heading_size_delta", "body_size_delta"):
        if payload.get(field) is None:
            payload.pop(field, None)

    jd = None
    if body.jd_id:
        # Locked until this save commits: Save and Export pressed together, or
        # Save twice, send two of these at once. Unlocked, both saw no linked
        # résumé and made one each; now the second waits, then finds the
        # first's résumé linked and updates it.
        result = await db.execute(
            select(JobDescription)
            .where(JobDescription.id == body.jd_id, JobDescription.user_id == uid)
            .with_for_update()
        )
        jd = result.scalar_one_or_none()
        if not jd:
            raise HTTPException(status_code=404, detail="JD not found")
        # A resume is already linked to this JD (e.g. a previous "Save as
        # new") — overwrite it in place instead of creating another row, so
        # re-tailoring the same JD and saving again doesn't pile up
        # duplicate resumes.
        if jd.tailored_resume_id:
            result = await db.execute(
                select(Resume).where(Resume.id == jd.tailored_resume_id, Resume.user_id == uid)
            )
            existing = result.scalar_one_or_none()
            # Never overwrite the profile's master résumé, even if an older
            # flow linked it to this JD: a tailored save goes to its own row,
            # and the link moves to that row below.
            if existing and await _is_master_resume(db, uid, existing.id):
                existing = None
            if existing:
                for field, value in payload.items():
                    setattr(existing, field, value)
                await db.commit()
                await db.refresh(existing)
                return existing

    await _claim_room_for_a_new_resume(db, uid)
    # Saved to a job is a tailored copy; anything else made here is built.
    resume = Resume(user_id=uid, **payload, origin="tailored" if jd else "built")
    db.add(resume)
    # One commit for the résumé and the JD's link to it: committing the
    # résumé first released the JD lock before the link existed, and a
    # failure in between left a résumé the JD didn't know about.
    await db.flush()
    if jd:
        jd.tailored_resume_id = resume.id
    await db.commit()
    await db.refresh(resume)
    return resume


@router.get("/{resume_id}", response_model=ResumeOut)
async def get_resume(resume_id: uuid.UUID, user=Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(Resume).where(Resume.id == resume_id, Resume.user_id == uuid.UUID(user["sub"]))
    )
    resume = result.scalar_one_or_none()
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")
    return resume


@router.get("/{resume_id}/original", response_model=OriginalFileOut)
async def get_original_resume_file(
    resume_id: uuid.UUID, user=Depends(get_current_user), db: AsyncSession = Depends(get_db)
):
    """Signed URL for the untouched file the user uploaded — Preview's source
    of truth when one exists, instead of the AI-parsed/templated version."""
    result = await db.execute(
        select(Resume).where(Resume.id == resume_id, Resume.user_id == uuid.UUID(user["sub"]))
    )
    resume = result.scalar_one_or_none()
    if not resume or not resume.original_file_path:
        raise HTTPException(status_code=404, detail="No original file for this resume")
    signed_url = get_signed_url(resume.original_file_path, _supabase())
    return OriginalFileOut(signed_url=signed_url, file_name=resume.original_file_name)


@router.get("/{resume_id}/pdf", response_model=OriginalFileOut)
async def get_latest_resume_pdf(
    resume_id: uuid.UUID, user=Depends(get_current_user), db: AsyncSession = Depends(get_db)
):
    """Signed URL for the most recently generated PDF, if this resume has
    one — a cheap storage lookup, not a re-render. Lets Studio show a saved
    resume's existing preview the moment it's opened instead of presenting
    "No PDF generated yet" for a resume that plainly already has one; the
    user can still hit Generate/Regenerate PDF (POST to this same path) at
    any time to render fresh content. 404 (not an empty/null body) when
    nothing has ever been generated, so the frontend can tell "never
    generated" apart from "the lookup itself failed" the same way it
    already does for /original."""
    result = await db.execute(
        select(Resume).where(Resume.id == resume_id, Resume.user_id == uuid.UUID(user["sub"]))
    )
    resume = result.scalar_one_or_none()
    if not resume or not resume.pdf_url:
        raise HTTPException(status_code=404, detail="No PDF generated yet for this resume")
    signed_url = get_signed_url(resume.pdf_url, _supabase())
    return OriginalFileOut(signed_url=signed_url, file_name=None)


@router.patch("/{resume_id}", response_model=ResumeOut)
async def update_resume(
    resume_id: uuid.UUID,
    body: ResumeUpdate,
    user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    # The account's name, email and phone, whatever the request says. Read
    # before the row is locked, to keep the lock short.
    if body.content is not None:
        body.content = tidy_skills(account_contact.onto(body.content, await account_contact.load(db, user)))
    # Locked, so two saves made from the same version can't both pass the
    # check below: the second waits, then sees the first's updated_at.
    result = await db.execute(
        select(Resume)
        .where(Resume.id == resume_id, Resume.user_id == uuid.UUID(user["sub"]))
        .with_for_update()
    )
    resume = result.scalar_one_or_none()
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")
    expected = body.expected_updated_at
    if expected is not None:
        if expected.tzinfo is None:
            expected = expected.replace(tzinfo=timezone.utc)
        if resume.updated_at != expected:
            # Another device saved since this one loaded the résumé. Its
            # updated_at goes back so "keep mine" can save over exactly that.
            raise HTTPException(
                status_code=409,
                detail={
                    "code": "resume_changed",
                    "message": "This résumé was changed on another device.",
                    "updated_at": resume.updated_at.isoformat(),
                },
            )
    for field, value in body.model_dump(exclude_none=True, exclude={"expected_updated_at"}).items():
        setattr(resume, field, value)
    resume.accent_color = _given_accent(body, resume.accent_color)
    await db.commit()
    await db.refresh(resume)
    return resume


@router.delete("/{resume_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_resume(
    resume_id: uuid.UUID,
    from_profile: bool = False,
    user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Delete a résumé. The profile's master résumé only from Profile
    (from_profile=true; the user's rule, 2026-12-08): the Builder list and
    the résumé-limit dialog took it out from under the profile, which then
    showed "Your uploaded resume was deleted"."""
    result = await db.execute(
        select(Resume).where(Resume.id == resume_id, Resume.user_id == uuid.UUID(user["sub"]))
    )
    resume = result.scalar_one_or_none()
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")

    # Snapshot whether this resume was the user's linked master resume BEFORE
    # nulling that reference below, so the audit log answers "was this the
    # one my profile pointed at" directly instead of requiring a timestamp
    # cross-reference after the fact — exactly what took a live-debugging
    # session to reconstruct the last time this happened.
    master_check = await db.execute(
        text("SELECT 1 FROM career_profiles WHERE user_id = :uid AND master_resume_id = :rid"),
        {"uid": str(resume.user_id), "rid": str(resume_id)},
    )
    was_master_resume = master_check.first() is not None
    if was_master_resume and not from_profile:
        raise HTTPException(
            status_code=409,
            detail={
                "code": "master_resume",
                "message": "The master résumé can only be deleted from Profile.",
            },
        )

    db.add(ResumeDeletionLog(
        resume_id=resume_id,
        user_id=resume.user_id,
        # No title: the log outlives the resume, and a title is often the
        # user's name. The ids answer "who deleted what, when" without it.
        title="",
        was_master_resume=was_master_resume,
        # Kept, so the count of résumés made doesn't drop (GET /resumes/made).
        origin=resume.origin,
    ))

    # Captured before delete/commit — accessing ORM attributes on `resume`
    # after that point isn't reliable.
    storage_paths = [p for p in (resume.original_file_path, resume.pdf_url) if p]

    await db.delete(resume)
    # career_profiles lives outside this backend's ORM models — it's written
    # directly from the frontend via the Supabase client (lib/career-profile-
    # client.ts) — but it's the same physical Postgres database, so a raw
    # UPDATE here keeps its master_resume_id from dangling once this resume
    # is gone. Without this, the Profile page's fetch of that id 404s, gets
    # silently swallowed, and renders identically to "never uploaded a
    # resume" even though the user's career profile data is still intact.
    await db.execute(
        text("UPDATE career_profiles SET master_resume_id = NULL WHERE master_resume_id = :rid"),
        {"rid": str(resume_id)},
    )
    await db.commit()
    logger.info(
        "resume_deleted resume_id=%s user_id=%s was_master_resume=%s",
        resume_id, resume.user_id, was_master_resume,
    )

    # Best-effort — the resume row is already gone regardless of whether
    # this succeeds. Without this, every deleted resume's PDF and original
    # upload sit in Supabase Storage forever with nothing pointing at them.
    if storage_paths:
        try:
            _supabase().storage.from_("resumes").remove(storage_paths)
        except Exception:
            logger.warning(
                "Failed to remove storage objects for deleted resume %s: %s",
                resume_id, storage_paths,
            )


async def _persist_pdf_to_storage(pdf_bytes: bytes, user_id: str, resume_id: uuid.UUID) -> None:
    """Upload the rendered PDF and record its storage path, off the request path.

    Runs as a FastAPI background task after the response has already been sent,
    so it uses its own DB session rather than the (possibly closed) request-scoped
    one from get_db().
    """
    sb = _supabase()
    path = await upload_pdf(pdf_bytes, user_id, str(resume_id), sb)
    async with AsyncSessionLocal() as session:
        # updated_at set to itself: a cached export isn't an edit. Bumping it
        # would make the device's next autosave look stale (see update_resume)
        # and reorder the résumé list on a download.
        result = await session.execute(
            update(Resume)
            .where(Resume.id == resume_id)
            .values(pdf_url=path, updated_at=Resume.updated_at)
        )
        await session.commit()
    if result.rowcount == 0:
        # Deleted while it rendered: nothing will ever point at this file.
        _remove_stored_file(path)


@router.post("/{resume_id}/pdf")
@limiter.limit("10/minute")
async def generate_resume_pdf(
    request: Request,
    resume_id: uuid.UUID,
    background_tasks: BackgroundTasks,
    body: PdfGenerateRequest | None = None,
    user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Resume).where(Resume.id == resume_id, Resume.user_id == uuid.UUID(user["sub"]))
    )
    resume = result.scalar_one_or_none()
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")
    template_id = (body.template_id if body else None) or resume.template_id
    if template_id not in _VALID_TEMPLATES:
        raise HTTPException(status_code=400, detail="Invalid template_id.")
    is_preview = body is not None and body.content is not None
    # template_id and the spacing prefs all persist onto the resume the same
    # way — a direct "how this resume renders" setting change, not tied to
    # any one render — except during a content-override preview, where nothing
    # persists (the resume's own saved content isn't even what's rendering).
    if not is_preview:
        changed = False
        if template_id != resume.template_id:
            resume.template_id = template_id
            changed = True
        if body and body.line_spacing is not None and body.line_spacing != resume.line_spacing:
            resume.line_spacing = body.line_spacing
            changed = True
        if body and body.paragraph_spacing is not None and body.paragraph_spacing != resume.paragraph_spacing:
            resume.paragraph_spacing = body.paragraph_spacing
            changed = True
        if body and body.font_choice is not None and body.font_choice != resume.font_choice:
            resume.font_choice = body.font_choice
            changed = True
        accent_color = _given_accent(body, resume.accent_color)
        if accent_color != resume.accent_color:
            resume.accent_color = accent_color
            changed = True
        if body and body.page_size is not None and body.page_size != resume.page_size:
            resume.page_size = body.page_size
            changed = True
        if changed:
            await db.commit()
    # Only the user's own photo: the render reads the private bucket with the
    # service key, so a photo URL is never trusted on the content's word.
    content = photo_owned_by((body.content if is_preview else resume.content) or {}, user["sub"])
    # Printed with the account's name, email and phone — a row saved before
    # these were fixed, or a preview sent by hand, included.
    content = account_contact.onto(content, await account_contact.load(db, user))
    # WeasyPrint layout/rasterization is synchronous CPU work — offload it so it
    # doesn't block every other concurrent request (including autosave PATCHes)
    # on this worker for the duration of rendering.
    # The request's own settings win over the saved row: an unsaved preview
    # (a tailored draft not yet saved to its JD) persists none of them, so
    # reading the row would export the master's layout, not the draft's.
    try:
        pdf_bytes, page_meta = await asyncio.to_thread(
            generate_pdf_with_meta,
            content,
            template_id,
            _given(body, "line_spacing", resume.line_spacing),
            _given(body, "paragraph_spacing", resume.paragraph_spacing),
            _given(body, "font_choice", resume.font_choice),
            _given_accent(body, resume.accent_color),
            _given(body, "heading_size_delta", resume.heading_size_delta) or 0,
            _given(body, "body_size_delta", resume.body_size_delta) or 0,
            _given(body, "page_size", resume.page_size),
        )
    except PhotoRequiredError as exc:
        # 409, matching the /html route. The Studio keys the "add a photo"
        # prompt off this status, and the two routes disagreeing meant the
        # same refusal raised the prompt on one path and a generic error on
        # the other.
        raise HTTPException(
            status_code=409,
            detail="This template requires a profile photo. Add one before previewing or downloading.",
        ) from exc
    # Hand the bytes straight back as a data URI so the browser can render the
    # preview immediately — the client no longer waits on a Supabase upload +
    # signed-URL round trip before it can show anything. Storage persistence
    # (for future re-download without re-rendering) happens after the response,
    # and only for the resume's actually-saved content — an unsaved preview
    # (e.g. AI tailoring the user hasn't accepted) must never overwrite the
    # stored pdf_url with content that isn't in resume.content yet.
    if not is_preview:
        background_tasks.add_task(_persist_pdf_to_storage, pdf_bytes, str(user["sub"]), resume_id)
    data_url = f"data:application/pdf;base64,{base64.b64encode(pdf_bytes).decode('ascii')}"
    # page_count / page_fill / underfilled drive the "resume is shorter than a
    # page" advisory banner in Studio's preview pane and the tailoring review
    # panel (both render through this endpoint).
    # updated_at: saving the template or spacing above moves the résumé's
    # version, and the device must carry the new one or its next autosave is
    # refused as stale.
    return {
        "signed_url": data_url, "expires_in": None, **page_meta,
        "updated_at": resume.updated_at.isoformat() if resume.updated_at else None,
    }


def _given(body, field: str, saved):
    """The request's value for *field*, falling back to *saved* only when the
    request omitted it. An explicit 0 or "" is a value, not an omission."""
    value = getattr(body, field, None) if body else None
    return saved if value is None else value


def _given_accent(body, saved: str | None) -> str | None:
    """The accent asked for. An explicit null is the template's own colour,
    which is a choice like any other; only leaving it out keeps the saved one."""
    if body is None or "accent_color" not in body.model_fields_set:
        return saved
    return body.accent_color


@router.post("/{resume_id}/html")
@limiter.limit("30/minute")
async def render_resume_html_endpoint(
    request: Request,
    resume_id: uuid.UUID,
    body: PdfGenerateRequest | None = None,
    user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """The document the Studio edits in place.

    Same template path as the PDF route, so what the user edits is exactly
    what will export. Unlike that route this persists nothing and uploads
    nothing — it is a pure render, which is why its rate limit is looser.
    """
    result = await db.execute(
        select(Resume).where(Resume.id == resume_id, Resume.user_id == uuid.UUID(user["sub"]))
    )
    resume = result.scalar_one_or_none()
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")

    template_id = (body.template_id if body else None) or resume.template_id
    if template_id not in _VALID_TEMPLATES:
        raise HTTPException(status_code=400, detail="Invalid template_id.")

    content = photo_owned_by(
        (body.content if body and body.content is not None else resume.content) or {}, user["sub"]
    )
    content = account_contact.onto(content, await account_contact.load(db, user))
    try:
        html, meta = await asyncio.to_thread(
            render_resume_html_with_meta,
            content,
            template_id,
            # `x or saved` would drop a paragraph_spacing of 0, which the
            # Studio's Custom slider can produce: the user drags it to zero
            # and the saved value silently comes back instead.
            _given(body, "line_spacing", resume.line_spacing),
            _given(body, "paragraph_spacing", resume.paragraph_spacing),
            _given(body, "font_choice", resume.font_choice),
            _given_accent(body, resume.accent_color),
            _given(body, "heading_size_delta", resume.heading_size_delta),
            _given(body, "body_size_delta", resume.body_size_delta),
            _given(body, "page_size", resume.page_size),
        )
    except PhotoRequiredError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    # photo_placeholder rides along so the Studio can say the portrait on
    # screen is a stand-in. Silence here is what would let it reach a PDF.
    return {"html": html, "photo_placeholder": meta["photo_placeholder"]}


@router.post("/{resume_id}/ats-check")
@limiter.limit("10/minute")
async def ats_check_endpoint(
    request: Request,
    resume_id: uuid.UUID,
    body: PdfGenerateRequest | None = None,
    jd_id: uuid.UUID | None = None,
    user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """What an ATS would lose of this résumé's PDF: free on every plan, so a
    broken PDF is never exported unawares. What is only worth improving, and
    the text an ATS reads, are Premium's (ats_access.export_findings).

    With ?jd_id (a job the caller owns), also the tailoring checks against
    that job's stored analysis — skills only listed, the job title nowhere,
    a keyword repeated. Only an analysis already stored is used: a job never
    analysed simply gets none of those, never a model call.

    Renders exactly what the download would (same template, settings and
    content override as the PDF route), pulls the text back out and runs
    services/ats_check.py over it. Persists nothing and uploads nothing, and
    no model runs — so it costs no credits. Rate-limited like the PDF route,
    since it does the same render.
    """
    result = await db.execute(
        select(Resume).where(Resume.id == resume_id, Resume.user_id == uuid.UUID(user["sub"]))
    )
    resume = result.scalar_one_or_none()
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")
    content, template_id, look = await _as_exported(db, user, resume, body)
    jd_analysis = None
    if jd_id is not None:
        jd_row = (await db.execute(
            select(JobDescription).where(
                JobDescription.id == jd_id, JobDescription.user_id == uuid.UUID(user["sub"])
            )
        )).scalar_one_or_none()
        if not jd_row:
            raise HTTPException(status_code=404, detail="JD not found")
        # The job's one reading (services/job_reading): what its score uses.
        raw = shown_reading(jd_row.parsed, jd_row.company_name) if isinstance(jd_row.parsed, dict) else None
        if raw:
            try:
                jd_analysis = with_requirements(JDAnalysis(**raw), jd_row.raw_text)
            except Exception:
                jd_analysis = None  # an unreadable cache is no analysis, not an error

    text, findings, page_count = await _check_export(content, template_id, look)
    if jd_analysis is not None:
        findings += await asyncio.to_thread(check_against_jd, content, jd_analysis)
    return await ats_access.export_findings(db, uuid.UUID(user["sub"]), user.get("email"), {
        "text": text, "findings": [f.to_dict() for f in findings], "page_count": page_count,
    })


async def _as_exported(db: AsyncSession, user: dict, resume: Resume, body: PdfGenerateRequest | None):
    """(content, template, look) of the PDF *resume* exports to, with what
    *body* overrides. look: see _check_export."""
    template_id = (body.template_id if body else None) or resume.template_id
    if template_id not in _VALID_TEMPLATES:
        raise HTTPException(status_code=400, detail="Invalid template_id.")
    content = photo_owned_by(
        (body.content if body and body.content is not None else resume.content) or {}, user["sub"]
    )
    content = account_contact.onto(content, await account_contact.load(db, user))
    return content, template_id, (
        _given(body, "line_spacing", resume.line_spacing),
        _given(body, "paragraph_spacing", resume.paragraph_spacing),
        _given(body, "font_choice", resume.font_choice),
        _given_accent(body, resume.accent_color),
        _given(body, "heading_size_delta", resume.heading_size_delta) or 0,
        _given(body, "body_size_delta", resume.body_size_delta) or 0,
        _given(body, "page_size", resume.page_size),
    )


async def _check_export(content: dict, template_id: str, look: tuple):
    """(text, findings, page count) of the PDF this content exports to.
    *look*: generate_pdf's arguments after the template, in its order."""
    def run():
        pdf_bytes, page_meta = generate_pdf_with_meta(content, template_id, *look)
        text, findings = check_pdf(content, pdf_bytes, template_id)
        return text, findings + check_accent(look[3], template_id), page_meta["page_count"]

    try:
        return await asyncio.to_thread(run)
    except PhotoRequiredError as exc:
        raise HTTPException(
            status_code=409,
            detail="This template requires a profile photo. Add one before previewing or downloading.",
        ) from exc


@router.post("/{resume_id}/ats-score")
@limiter.limit("10/minute")
async def ats_score_endpoint(
    request: Request,
    resume_id: uuid.UUID,
    body: AtsScoreRequest | None = None,
    user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """The ATS Checker on a résumé in KripaX, as saved or as the Studio has
    it on screen: scored by the same rules as an upload, with the same price and the same report kept for
    Premium (services/ats_access.py)."""
    uid = uuid.UUID(user["sub"])
    resume = await _owned_resume(db, uid, resume_id)
    content, template_id, look = await _as_exported(db, user, resume, body)
    checked = ats_access.fingerprint(
        str(resume_id), json.dumps([content, template_id, look], sort_keys=True, default=str)
    )
    receipt = body.receipt if body else None
    if receipt:
        ats_access.require_receipt(receipt, uid, checked)
    async with ats_access.watch(request) as left:
        text, findings, page_count = await _check_export(content, template_id, look)
        return await ats_access.deliver(left, db, uid, user.get("email"), checked, {
            "text": text,
            "page_count": page_count,
            "report": build_report(findings, skipped_for_own_export(has_points(content))),
        }, receipt)


# What the ATS checker shows of a file's text: a long résumé many times over.
_MAX_SHOWN_TEXT = 20_000


@router.post("/ats-check-upload")
@limiter.limit("10/minute")
async def ats_check_upload(
    request: Request,
    file: UploadFile = File(...),
    # From a locked answer: opens the same check again without paying twice.
    receipt: str | None = Form(default=None, max_length=200),
    user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """The ATS checker: score an uploaded résumé PDF and say what to fix.

    The file is opened only in the sandbox, read as text and dropped: nothing
    is stored and no model runs (services/upload_check.py, ats_report.py).
    It costs credits, and only Premium gets more than the score
    (services/ats_access.py). A scan is an answer here, not an error: an ATS
    gets no text from it either."""
    uid = uuid.UUID(user["sub"])
    raw_bytes, file_name = await _vetted_upload(file)
    checked = ats_access.fingerprint(raw_bytes, file_name or "")
    if receipt:
        ats_access.require_receipt(receipt, uid, checked)
    async with ats_access.watch(request) as left:
        text, hidden, layout = await _in_sandbox(sandbox.read_pdf_with_layout, raw_bytes)
        findings, skipped = await asyncio.to_thread(check_upload, text, hidden, layout, file_name, len(raw_bytes))
        return await ats_access.deliver(left, db, uid, user.get("email"), checked, {
            "text": text.split(LINKS_MARK)[0].strip()[:_MAX_SHOWN_TEXT],
            "page_count": layout["pages"],
            "report": build_report(findings, skipped),
        }, receipt)


@router.post("/generate", response_model=GenerateResumeOut, status_code=status.HTTP_201_CREATED)
@limiter.limit("5/minute")
@ai_global_limit
async def generate_resume_endpoint(
    request: Request,
    response: Response,
    body: GenerateResumeRequest,
    user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Generate a full, spec-compliant resume from a raw candidate profile —
    relevance-filtered, evidence-bound, and validated/compressed against the
    hard content limits in resume_spec.py. See services/resume_generator.py."""
    if body.template_id not in _VALID_TEMPLATES:
        raise HTTPException(status_code=400, detail="Invalid template_id.")

    existing: Resume | None = None
    if body.resume_id is not None:
        result = await db.execute(
            select(Resume).where(Resume.id == body.resume_id, Resume.user_id == uuid.UUID(user["sub"]))
        )
        existing = result.scalar_one_or_none()
        if existing is None:
            raise HTTPException(status_code=404, detail="Resume not found")

    if existing is None:
        await _ensure_room_for_a_new_resume(db, uuid.UUID(user["sub"]))

    # Three model calls. The deduction is committed up front (so the
    # balance isn't held locked through them) and refunded if anything
    # after it fails.
    await spend_credits(db, uuid.UUID(user["sub"]), "generate_resume", email=user.get("email"))
    await db.commit()
    try:
        provider = get_ai_provider()
        async with record_ai_usage(uuid.UUID(user["sub"]), "generate_resume"):
            generated = await generate_resume(
                body.profile,
                body.candidate_type,
                provider,
                target_role=body.target_role,
                jd_text=body.jd_text,
                template_id=body.template_id,
            )

        generated.resume_content = account_contact.onto(
            generated.resume_content, await account_contact.load(db, user)
        )
        name = (generated.resume_content.get("contact") or {}).get("name", "").strip()
        title = body.title or (f"{name}'s Resume" if name else "Generated Resume")

        if existing is not None:
            existing.title = title[:255]
            existing.template_id = body.template_id
            existing.content = generated.resume_content
            await db.commit()
            await db.refresh(existing)
            resume = existing
            response.status_code = status.HTTP_200_OK
        else:
            # Only dedupe the auto-generated fallback title — an explicit
            # body.title is the caller's deliberate choice (e.g. "Save As"),
            # same as create_jd honoring an explicit title on a content match.
            await _claim_room_for_a_new_resume(db, uuid.UUID(user["sub"]))
            final_title = title if body.title else await _dedupe_title(db, uuid.UUID(user["sub"]), title[:255])
            resume = Resume(
                user_id=uuid.UUID(user["sub"]),
                title=final_title[:255],
                template_id=body.template_id,
                content=generated.resume_content,
                origin="built",
            )
            db.add(resume)
            await db.commit()
            await db.refresh(resume)

        return GenerateResumeOut(
            resume_id=resume.id,
            content=generated.resume_content,
            template_id=body.template_id,
            valid=generated.validation.valid,
            violations=generated.validation.to_dict()["violations"],
            # Computed inside generate_resume from the final content (see
            # GenerationResult.underfilled) — advisory, independent of `valid`.
            underfilled=generated.underfilled,
        )
    except Exception:
        # Charged above and committed — nothing was delivered, give it back.
        await db.rollback()
        await refund_credits(db, uuid.UUID(user["sub"]), "generate_resume")
        await db.commit()
        raise


def _uploaded(
    resume: Resume,
    unplaced: list[dict],
    other: account_contact.OtherPerson | None = None,
    left_out: list[LeftOutText] | None = None,
    summary_written: bool = False,
) -> UploadedResumeOut:
    out = UploadedResumeOut.model_validate(resume)
    out.unplaced = [UnplacedSection(**g) for g in unplaced]
    out.other_person = _other_person_out(other)
    out.left_out = list(left_out or [])
    out.summary_written = summary_written
    return out


def _other_person_out(other: account_contact.OtherPerson | None) -> OtherPersonOut | None:
    return OtherPersonOut(reason=other.reason, printed_name=other.printed_name) if other else None


async def _as_the_accounts(db: AsyncSession, user: dict, parsed: dict):
    """An upload as read, made the account's: its name, email and phone are
    replaced, after noting whether it looks like someone else's résumé."""
    account = await account_contact.load(db, user)
    return account_contact.onto(parsed, account), account_contact.looks_like_someone_else(parsed, account)


async def _vetted_upload(file: UploadFile) -> tuple[bytes, str | None]:
    """The upload's bytes and file name, once it's a PDF of at most 10 MB."""
    # Kept as the résumé's file name (and its title when the parse finds no
    # name): no NUL, which the database can't store, and no longer than the
    # column. Either one used to fail the save after the parse (test ATK-029).
    file_name = (file.filename or "").replace("\x00", "")[:255] or None

    content_type = file.content_type or ""
    if content_type not in _ALLOWED_MIME and not (file_name or "").lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are supported. Convert your resume to PDF and re-upload.")

    # Read one byte past the limit rather than the whole upload: a
    # multi-gigabyte file must not be pulled into memory just to be refused.
    raw_bytes = await file.read(_MAX_UPLOAD_BYTES + 1)

    if len(raw_bytes) > _MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=400, detail="File must be smaller than 10 MB.")

    # Magic byte check — prevents content-type spoofing
    try:
        _check_magic_bytes(raw_bytes)
    except ValueError:
        raise HTTPException(status_code=400, detail="Only PDF files are supported. Convert your resume to PDF and re-upload.")
    return raw_bytes, file_name


async def _pdf_text(raw_bytes: bytes) -> str:
    """The PDF's text, read in the sandbox; refuses a file it won't open."""
    return (await _pdf_read(raw_bytes))[0]


async def _in_sandbox(read, raw_bytes: bytes):
    """read(raw_bytes), one of app/services/sandbox.py's readers, with its
    refusals as answers the uploader can act on.

    Opened only there: a separate process with none of the API's secrets,
    locked down and killed outright on timeout. A thread could only be
    stopped waiting for (security review M5). It also refuses a PDF carrying
    scripts, launch actions or embedded files."""
    try:
        return await asyncio.to_thread(read, raw_bytes)
    except sandbox.SandboxRejected as exc:
        # Too long, password-protected, or active content: the reason.
        raise HTTPException(status_code=422, detail=str(exc))
    except sandbox.SandboxTimeout:
        raise HTTPException(status_code=422, detail="File took too long to process.")
    except sandbox.SandboxBusy:
        raise HTTPException(status_code=503, detail="Too many uploads right now. Try again in a minute.")
    except Exception:
        logger.warning("upload text extraction failed", exc_info=True)
        raise HTTPException(status_code=422, detail="Could not extract text from the file.")


async def _pdf_read(raw_bytes: bytes) -> tuple[str, list[LeftOutText]]:
    """(the PDF's text as the model may read it, what was kept from it), read
    in the sandbox; refuses a file it won't open. Kept out: text no reader
    sees (pdf_text, in the sandbox) and sentences addressed to an AI
    (resume_parser.without_instructions)."""
    raw_text, hidden = await _in_sandbox(sandbox.read_pdf, raw_bytes)

    if not raw_text.strip():
        raise HTTPException(status_code=422, detail="No text could be extracted from the file.")
    raw_text, instructions = without_instructions(raw_text)
    if hidden or instructions:
        logger.info("upload: left out %d hidden and %d instruction pieces", len(hidden), len(instructions))
    left_out = [LeftOutText(kind="hidden", text=t) for t in hidden]
    left_out += [LeftOutText(kind="instruction", text=t) for t in instructions]
    return raw_text, left_out[:20]


async def _read_with_model(raw_text: str) -> dict:
    provider = get_ai_provider()
    try:
        return await parse_resume_text(raw_text, provider)
    except ResumeUnreadable:
        logger.warning("upload parse returned unreadable output")
        raise HTTPException(
            status_code=502,
            detail="We couldn't read your résumé this time. Your credit was refunded - please try again.",
        )


# A slow summary never holds up the upload: the Builder offers one.
_SUMMARY_WAIT_S = 30


async def _with_summary(db: AsyncSession, user: dict, parsed: dict) -> bool:
    """A professional summary for an upload that has none, put in *parsed*;
    whether one was. Written, checked and charged (write_summary) as the
    Builder's "Generate with KripaX"; a draft that says anything the résumé
    doesn't is left off. Nothing here fails the upload: without the credits,
    or on any failure, it goes on as it was read and nothing is charged."""
    if parsed.get("summary") or not any(parsed.get(k) for k in ("experience", "projects", "education")):
        return False
    user_id = uuid.UUID(user["sub"])
    try:
        await spend_credits(db, user_id, "write_summary", email=user.get("email"))
    except HTTPException:
        return False
    await db.commit()
    result = None
    try:
        async with record_ai_usage(user_id, "write_summary"):
            result = await asyncio.wait_for(write_summary(parsed, get_ai_provider()), _SUMMARY_WAIT_S)
    except Exception:
        logger.warning("no summary written for the upload", exc_info=True)
    if result is None or not facts_hold(result):
        await refund_credits(db, user_id, "write_summary")
        await db.commit()
        return False
    parsed["summary"] = result.text
    return True


def _upload_title(content: dict, file_name: str | None) -> str:
    """From the candidate's name, else the file's."""
    contact = content.get("contact")
    name = contact.get("name") if isinstance(contact, dict) else None
    name = name.strip() if isinstance(name, str) else ""
    return (f"{name}'s Resume" if name else (file_name or "Uploaded Resume"))[:255]


def _store_original(user_id: str, resume_id: uuid.UUID, raw_bytes: bytes) -> str:
    """Stores the user's master copy, shown verbatim in Preview. Synchronous
    and required (unlike the best-effort background upload used for
    generated preview PDFs): if this fails, the whole upload fails rather
    than leaving a Resume row with no master file. A name of its own per
    upload: replacing a résumé used to overwrite its original.pdf before
    parsing, so a failed parse left the old résumé showing the new file. The
    old file goes once the row points at the new one."""
    path = f"resumes/{user_id}/{resume_id}/original-{uuid.uuid4().hex}.pdf"
    try:
        _supabase().storage.from_("resumes").upload(
            path, raw_bytes, {"content-type": "application/pdf", "upsert": "true"}
        )
    except Exception:
        raise HTTPException(status_code=502, detail="Could not store the uploaded file. Please try again.")
    return path


async def _owned_resume(db: AsyncSession, user_id: uuid.UUID, resume_id: uuid.UUID, lock: bool = False) -> Resume:
    query = select(Resume).where(Resume.id == resume_id, Resume.user_id == user_id)
    resume = (await db.execute(query.with_for_update() if lock else query)).scalar_one_or_none()
    if resume is None:
        raise HTTPException(status_code=404, detail="Resume not found")
    return resume


@router.post("/parse-upload", response_model=UploadedResumeOut, status_code=status.HTTP_201_CREATED)
@limiter.limit("5/minute")
@ai_global_limit
async def parse_and_create_resume(
    request: Request,
    response: Response,
    file: UploadFile = File(...),
    template_id: str = Form("ats_clean"),
    # When set, the parsed content overwrites this existing resume in place
    # instead of creating a new, orphaned row — otherwise every re-upload
    # left the old resume dangling and callers that pick "the" resume by id
    # could keep resolving to it. (The Profile reads with read-upload and
    # saves with save-upload instead, so leaving it unsaved changes nothing.)
    resume_id: uuid.UUID | None = Form(None),
    user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Upload a PDF or DOCX resume, parse it with AI, and create (or replace) a Resume row."""
    if template_id not in _VALID_TEMPLATES:
        raise HTTPException(status_code=400, detail="Invalid template_id.")

    existing_resume: Resume | None = None
    if resume_id is not None:
        existing_resume = await _owned_resume(db, uuid.UUID(user["sub"]), resume_id)

    raw_bytes, file_name = await _vetted_upload(file)

    if existing_resume is None:
        await _ensure_room_for_a_new_resume(db, uuid.UUID(user["sub"]))

    # A model call reads the text into fields. Charged before anything is
    # stored, so a refusal leaves no orphaned file. The deduction is
    # committed up front (so the balance isn't held locked through the
    # parse) and refunded if anything after it fails.
    await spend_credits(db, uuid.UUID(user["sub"]), "parse_resume", email=user.get("email"))
    await db.commit()
    # What the failure path has to undo (test DB-004): the file stored for
    # this upload, until the row pointing at it is committed. After that
    # commit the upload has happened; nothing is undone or refunded.
    stored_path: str | None = None
    saved = False
    summary_written = False
    try:

        # Fixed up front (rather than left to the DB default) so the original file
        # can be uploaded to its final storage path before the Resume row exists.
        resume_id = existing_resume.id if existing_resume is not None else uuid.uuid4()

        raw_text, left_out = await _pdf_read(raw_bytes)

        # Stored only now, once the sandbox has read it and found nothing
        # active in it — a refused file never reaches storage.
        original_path = _store_original(user["sub"], resume_id, raw_bytes)
        stored_path = original_path

        async with record_ai_usage(uuid.UUID(user["sub"]), "parse_resume"):
            parsed = await _read_with_model(raw_text)
        # Points printed under no job go back to the page for the profile's
        # Miscellaneous; the résumé keeps only what it printed in place.
        unplaced = parsed.pop("unplaced", [])
        parsed, other = await _as_the_accounts(db, user, parsed)
        summary_written = await _with_summary(db, user, parsed)

        title = _upload_title(parsed, file_name)

        if existing_resume is not None:
            previous_path = existing_resume.original_file_path
            existing_resume.title = title
            existing_resume.template_id = template_id
            existing_resume.content = parsed
            existing_resume.original_file_path = original_path
            existing_resume.original_file_name = file_name
            await db.commit()
            saved = True
            if previous_path and previous_path != original_path:
                _remove_stored_file(previous_path)
            await db.refresh(existing_resume)
            response.status_code = status.HTTP_200_OK
            return _uploaded(existing_resume, unplaced, other, left_out, summary_written)

        await _claim_room_for_a_new_resume(db, uuid.UUID(user["sub"]))
        title = await _dedupe_title(db, uuid.UUID(user["sub"]), title)
        resume = Resume(
            id=resume_id,
            user_id=uuid.UUID(user["sub"]),
            title=title[:255],
            template_id=template_id,
            font_choice=UPLOAD_FONT.get(template_id, "sans"),
            content=parsed,
            original_file_path=original_path,
            origin="uploaded",
            original_file_name=file_name,
        )
        db.add(resume)
        await db.commit()
        saved = True
        await db.refresh(resume)
        return _uploaded(resume, unplaced, other, left_out, summary_written)
    except Exception:
        if saved:
            raise
        # Charged above and committed — nothing was delivered: drop the file
        # stored for it and give the credit back.
        await db.rollback()
        if stored_path:
            _remove_stored_file(stored_path)
        await refund_credits(db, uuid.UUID(user["sub"]), "parse_resume")
        if summary_written:
            await refund_credits(db, uuid.UUID(user["sub"]), "write_summary")
        await db.commit()
        raise


@router.post("/read-upload", response_model=ReadUploadOut)
@limiter.limit("5/minute")
@ai_global_limit
async def read_uploaded_resume(
    request: Request,
    response: Response,
    file: UploadFile = File(...),
    # The résumé a save would replace; without it, the save makes a new one.
    resume_id: uuid.UUID | None = Form(None),
    user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Read a PDF résumé with the model and return what it holds. Nothing is
    stored: the Profile fills its form from this, and the résumé is written
    by save-upload when the profile is saved. Leaving unsaved changes
    nothing but the credit the read cost."""
    user_id = uuid.UUID(user["sub"])
    if resume_id is not None:
        await _owned_resume(db, user_id, resume_id)
    raw_bytes, file_name = await _vetted_upload(file)
    if resume_id is None:
        # No charge for a read that could never be saved.
        await _ensure_room_for_a_new_resume(db, user_id)

    await spend_credits(db, user_id, "parse_resume", email=user.get("email"))
    await db.commit()
    try:
        raw_text, left_out = await _pdf_read(raw_bytes)
        async with record_ai_usage(user_id, "parse_resume"):
            parsed = await _read_with_model(raw_text)
    except Exception:
        # Nothing was delivered: the credit goes back.
        await db.rollback()
        await refund_credits(db, user_id, "parse_resume")
        await db.commit()
        raise
    unplaced = parsed.pop("unplaced", [])
    parsed, other = await _as_the_accounts(db, user, parsed)
    summary_written = await _with_summary(db, user, parsed)
    return ReadUploadOut(
        title=_upload_title(parsed, file_name),
        content=parsed,
        unplaced=[UnplacedSection(**g) for g in unplaced],
        other_person=_other_person_out(other),
        left_out=left_out,
        summary_written=summary_written,
    )


@router.post("/save-upload", response_model=ResumeOut)
@limiter.limit("10/minute")
async def save_uploaded_resume(
    request: Request,
    response: Response,
    file: UploadFile = File(...),
    # The résumé as read-upload returned it (headline confirmed), as JSON.
    content: str = Form(...),
    template_id: str = Form("ats_clean"),
    # Replaced in place when set; a new résumé otherwise.
    resume_id: uuid.UUID | None = Form(None),
    user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Store a résumé read by read-upload: the file as its original, the
    content as its fields. No model runs, so nothing is charged. The file is
    checked again, sandbox included, since this is where it's stored."""
    user_id = uuid.UUID(user["sub"])
    if template_id not in _VALID_TEMPLATES:
        raise HTTPException(status_code=400, detail="Invalid template_id.")
    # Checked like any résumé content saved (PATCH /resumes): the size cap
    # and keyboard text. A NUL can't be stored and means nothing: dropped.
    try:
        decoded = _without_nul(json.loads(content))
        if not isinstance(decoded, dict):
            raise ValueError("not an object")
        fields = ResumeUpdate(content=decoded).content
    except (ValueError, ValidationError):
        raise HTTPException(status_code=422, detail="The résumé's content couldn't be read. Upload it again.")
    fields = account_contact.onto(fields, await account_contact.load(db, user))
    if resume_id is not None:
        await _owned_resume(db, user_id, resume_id)
    raw_bytes, file_name = await _vetted_upload(file)
    await _pdf_text(raw_bytes)
    if resume_id is None:
        await _ensure_room_for_a_new_resume(db, user_id)

    new_id = resume_id or uuid.uuid4()
    stored_path = _store_original(user["sub"], new_id, raw_bytes)
    title = _upload_title(fields, file_name)
    previous_path: str | None = None
    try:
        if resume_id is not None:
            # Locked, like every save of a résumé: one replace at a time.
            resume = await _owned_resume(db, user_id, resume_id, lock=True)
            previous_path = resume.original_file_path
            resume.title = title
            resume.template_id = template_id
            resume.content = fields
            resume.original_file_path = stored_path
            resume.original_file_name = file_name
        else:
            await _claim_room_for_a_new_resume(db, user_id)
            resume = Resume(
                id=new_id, user_id=user_id,
                title=await _dedupe_title(db, user_id, title),
                template_id=template_id, content=fields,
                font_choice=UPLOAD_FONT.get(template_id, "sans"),
                original_file_path=stored_path, original_file_name=file_name,
                origin="uploaded",
            )
            db.add(resume)
        await db.commit()
    except Exception:
        # Nothing saved: the file stored for it goes too.
        await db.rollback()
        _remove_stored_file(stored_path)
        raise
    if previous_path and previous_path != stored_path:
        _remove_stored_file(previous_path)
    await db.refresh(resume)
    if resume_id is None:
        response.status_code = status.HTTP_201_CREATED
    return resume
