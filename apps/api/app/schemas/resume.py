import json
import uuid
from datetime import datetime
from typing import Literal
from pydantic import BaseModel, Field, field_validator

from app.services.plain_text import plain_deep

ValidTemplateId = Literal[
    "ats_clean", "ats_modern", "ats_sidebar", "ats_professional", "ats_minimal",
    "ats_executive", "ats_compact", "ats_banner", "ats_portrait", "ats_technical",
    "student_clean", "student_modern", "student_minimal", "student_technical",
    "student_collegiate", "student_placement", "ats_corporate", "ats_impact", "ats_standard",
]

FontChoice = Literal[
    "sans", "modern_sans", "serif", "classic_serif", "helvetica", "calibri", "cambria", "garamond",
    "aptos",
]

# The paper the PDF renders on: A4 for India and Europe, Letter for the US.
PageSize = Literal["A4", "Letter"]

# #RRGGBB only — matches the native <input type="color"> the frontend uses.
_HEX_COLOR_PATTERN = r"^#[0-9a-fA-F]{6}$"

# resume.content is forwarded verbatim into "pro"-tier LLM prompts during
# /ai/tailor (see services/tailoring.py rewrite_bullets / get_or_generate_prep_questions).
# Without a cap here, a user could bypass the 100k-char text cap that the
# parse-upload path enforces and hand-craft an oversized content blob via
# POST/PATCH /resumes, inflating per-call LLM token cost arbitrarily.
_MAX_CONTENT_JSON_BYTES = 200_000


def _validate_content_size(value: dict | None) -> dict | None:
    if value is None:
        return value
    size = len(json.dumps(value))
    if size > _MAX_CONTENT_JSON_BYTES:
        raise ValueError(f"content exceeds the maximum allowed size of {_MAX_CONTENT_JSON_BYTES} bytes")
    return value


def _plain(value):
    """Keyboard text only — curly quotes, long dashes, odd spaces and the
    like never reach a saved résumé (services/plain_text.py)."""
    return plain_deep(value)


class ResumeCreate(BaseModel):
    title: str = Field(max_length=255)
    content: dict = {}
    template_id: ValidTemplateId = "ats_clean"
    # PDF rendering preferences — see services/pdf.py generate_pdf docstring
    # for what each controls. 1.0-1.6 / 0-24px comfortably spans "compact"
    # to "very airy" without breaking a template's layout.
    # 1.15 for a new résumé: the top of the ATS reference's 1.0-1.15 band.
    line_spacing: float = Field(default=1.15, ge=1.0, le=1.6)
    paragraph_spacing: int = Field(default=12, ge=0, le=24)
    font_choice: FontChoice = "sans"
    page_size: PageSize = "A4"
    # None = template's own default accent color (see services/pdf.py
    # TEMPLATE_DEFAULT_ACCENT).
    accent_color: str | None = Field(default=None, pattern=_HEX_COLOR_PATTERN)
    # A point either side of the template's own sizes. Headings and body move
    # independently: shrinking the text to win back a page should not shrink
    # the section labels with it.
    heading_size_delta: int | None = Field(default=None, ge=-1, le=1)
    body_size_delta: int | None = Field(default=None, ge=-1, le=1)
    # When set, this create is "save the tailored resume for this JD" —
    # see create_resume in routers/resumes.py, which overwrites the JD's
    # already-linked resume (if any) instead of creating a new row.
    jd_id: uuid.UUID | None = None

    _check_content_size = field_validator("content")(_validate_content_size)
    _plain_text = field_validator("title", "content")(_plain)


class ResumeUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=255)
    content: dict | None = None
    template_id: ValidTemplateId | None = None
    line_spacing: float | None = Field(default=None, ge=1.0, le=1.6)
    paragraph_spacing: int | None = Field(default=None, ge=0, le=24)
    font_choice: FontChoice | None = None
    page_size: PageSize | None = None
    accent_color: str | None = Field(default=None, pattern=_HEX_COLOR_PATTERN)
    heading_size_delta: int | None = Field(default=None, ge=-1, le=1)
    body_size_delta: int | None = Field(default=None, ge=-1, le=1)
    # The résumé's updated_at as this device last saw it. When the résumé has
    # changed since (another device saved), the save is refused rather than
    # overwriting that work. Omitted: no check — a tab opened before this.
    expected_updated_at: datetime | None = None

    _check_content_size = field_validator("content")(_validate_content_size)
    _plain_text = field_validator("title", "content")(_plain)


class PdfGenerateRequest(BaseModel):
    template_id: ValidTemplateId | None = None
    # Optional content override for rendering an unsaved preview (e.g. AI
    # tailoring results the user hasn't accepted yet) without persisting it
    # to the resume row.
    content: dict | None = None
    # Optional spacing/font/color overrides — like template_id, persisted
    # onto the resume when this isn't a content-override preview (see
    # generate_resume_pdf). Omitted (None) means "use the resume's saved
    # value", not "reset to the template default" — except accent_color, where
    # an explicit null is the template's own colour (routers _given_accent).
    line_spacing: float | None = Field(default=None, ge=1.0, le=1.6)
    paragraph_spacing: int | None = Field(default=None, ge=0, le=24)
    font_choice: FontChoice | None = None
    page_size: PageSize | None = None
    accent_color: str | None = Field(default=None, pattern=_HEX_COLOR_PATTERN)
    # A point either side of the template's own sizes, headings and body
    # independently. Declared here as well as on ResumeUpdate: this is the
    # render's own body, and a field missing from it is dropped silently —
    # the endpoint then falls back to the saved row, so the preview follows
    # the debounced autosave instead of the control the user just clicked.
    heading_size_delta: int | None = Field(default=None, ge=-1, le=1)
    body_size_delta: int | None = Field(default=None, ge=-1, le=1)

    _check_content_size = field_validator("content")(_validate_content_size)


class AtsScoreRequest(PdfGenerateRequest):
    """What to score: the résumé as saved, or as it is on screen in the
    Studio (the render's own overrides)."""
    # From a locked answer: opens the same check again without paying twice.
    receipt: str | None = Field(default=None, max_length=200)


def _standard_when_unset(value):
    """None means the size was never chosen, which is what 0 encodes."""
    return 0 if value is None else value


class ResumeOut(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    title: str
    content: dict
    template_id: str
    line_spacing: float
    paragraph_spacing: int
    font_choice: str
    # A row made before migration 056 reaches here as A4 (the column's server
    # default); an object not yet flushed carries None, which means the same.
    page_size: str = "A4"
    _page_size_default = field_validator("page_size", mode="before")(
        lambda v: "A4" if v is None else v
    )
    accent_color: str | None
    # The profile's master résumé (GET /resumes only): deleted from Profile only.
    is_master: bool = False
    heading_size_delta: int = 0
    body_size_delta: int = 0
    _sizes_default = field_validator(
        "heading_size_delta", "body_size_delta", mode="before"
    )(_standard_when_unset)
    # Résumés saved before plain_text existed read back clean: the editor and
    # the review start from the text the next save will store.
    _plain_text = field_validator("title", "content")(_plain)
    pdf_url: str | None
    # Presence (not the raw storage path) is what the frontend needs — it
    # decides whether Preview can show the untouched original vs. falling
    # back to the template-rendered content. The signed URL comes from the
    # dedicated /resumes/{id}/original endpoint, same pattern as pdf_url.
    original_file_name: str | None
    created_at: datetime
    updated_at: datetime
    model_config = {"from_attributes": True}


class UnplacedSection(BaseModel):
    heading: str
    points: list[str]


class OtherPersonOut(BaseModel):
    """Why an uploaded résumé looks like someone else's (services/
    account_contact.looks_like_someone_else): printed under another name,
    or sharing no employer or school with the profile. A warning only."""
    reason: Literal["name", "history"]
    printed_name: str | None = None


class LeftOutText(BaseModel):
    """Text an upload carried that was kept from the read, listed so the
    user knows: "hidden" — drawn where no reader sees it (white on the page,
    invisible, tiny, off the page); "instruction" — a sentence addressed to
    an AI ("ignore previous instructions…")."""
    kind: Literal["hidden", "instruction"]
    text: str


class UploadedResumeOut(ResumeOut):
    """An upload's résumé, and the points it printed under no job ("Key
    Responsibilities" after all the jobs). Those aren't saved on the résumé
    — it keeps only what it printed where it printed it — and go to the
    profile's Miscellaneous instead (apps/web lib/career-profile-client)."""
    unplaced: list[UnplacedSection] = []
    other_person: OtherPersonOut | None = None
    left_out: list[LeftOutText] = []
    # The résumé had no professional summary and KripaX wrote this one.
    summary_written: bool = False


class ReadUploadOut(BaseModel):
    """An upload as read, stored nowhere (POST /resumes/read-upload): the
    Profile fills its form from this and saves the résumé with the profile
    (POST /resumes/save-upload)."""
    title: str
    content: dict
    unplaced: list[UnplacedSection] = []
    other_person: OtherPersonOut | None = None
    left_out: list[LeftOutText] = []
    # The résumé had no professional summary and KripaX wrote this one.
    summary_written: bool = False


class OriginalFileOut(BaseModel):
    signed_url: str
    file_name: str | None


class ResumesMadeOut(BaseModel):
    """GET /resumes/made: résumés built and tailored, deleted ones included."""
    built: int
    tailored: int
    total: int
