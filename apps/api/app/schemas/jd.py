import uuid
from datetime import datetime
from typing import Literal
from pydantic import BaseModel, Field, computed_field, field_validator

from app.services.certification_names import certifications_among, without_certifications
from app.services.plain_text import plain_text

def _plain(value):
    """Keyboard text only (services/plain_text.py)."""
    return plain_text(value) if isinstance(value, str) else value


JDStatus = Literal["not_applied", "applied", "interview", "final_round", "offer", "accepted", "rejected"]


class JDCreate(BaseModel):
    raw_text: str = Field(max_length=50_000)
    title: str | None = Field(default=None, max_length=255)
    # The target company typed with it (Studio's paste form), saved to the JD.
    company_name: str | None = Field(default=None, max_length=200)

    # raw_text is cleaned in create_jd, which also needs it as pasted.
    _plain_text = field_validator("title", "company_name")(_plain)


class JDStatusUpdate(BaseModel):
    status: JDStatus


class JDTitleUpdate(BaseModel):
    title: str = Field(min_length=1, max_length=255)

    _plain_text = field_validator("title")(_plain)


class JDCompanyUpdate(BaseModel):
    # Blank clears it.
    company_name: str = Field(max_length=200)

    _plain_text = field_validator("company_name")(_plain)


class JDOut(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    title: str
    raw_text: str
    parsed: dict | None
    status: str
    created_at: datetime
    # Latest completed tailoring session's score for this JD — not a column
    # on JobDescription itself, populated separately in list_jds/get_jd.
    # Lives on the JD (not Resume, which has no ats_score column at all)
    # because match quality is a property of "this resume against this job",
    # and one resume can be tailored against many JDs with different scores.
    ats_score: int | None = None
    # The tailored résumé the user saved for this JD from the Studio, if any.
    tailored_resume_id: uuid.UUID | None = None
    # The target company saved for this JD, if any.
    company_name: str | None = None
    # A set of interview questions is being made for it right now.
    questions_pending: bool = False
    model_config = {"from_attributes": True}

    @computed_field
    @property
    def parsed_skills(self) -> list[str]:
        """The JD's skills as a flat chip list, from Agent 1's parse.

        This used to come from a separate legacy extractor (extract_jd_skills)
        whose output sat on the JD page beside Agent 1's matched/not-matched
        columns and disagreed with them — a skill could appear here and in
        neither column. One extraction now feeds both, and creating a JD no
        longer costs an extra model call.

        Only the buckets that are genuinely skill-shaped are included:
        domain_expertise_themes, seniority_indicators, core_responsibilities
        and target_job_titles hold sentences and would render as garbage chips.

        Certifications the post asks for sit in the same buckets but aren't
        skills: they are parsed_certifications.
        """
        return without_certifications(self._terms(), self.raw_text)

    @computed_field
    @property
    def parsed_certifications(self) -> list[str]:
        """The certifications the post asks for, as it names them."""
        return certifications_among(self._terms(), self.raw_text)

    def _terms(self) -> list[str]:
        if not self.parsed:
            return []
        # The job's one reading: its company's, when it has one
        # (services/job_reading), so these chips are the terms it scores.
        from app.services.job_reading import shown_reading

        agent1 = shown_reading(self.parsed, self.company_name)
        if agent1:
            buckets = (
                "exact_technical_tools",
                "methodologies_and_frameworks",
                "ats_filter_phrases",
                "nice_to_have_skills",
            )
            out: list[str] = []
            seen: set[str] = set()
            for bucket in buckets:
                for skill in agent1.get(bucket) or []:
                    key = str(skill).strip().lower()
                    if key and key not in seen:
                        seen.add(key)
                        out.append(skill)
            return out
        # Rows created before the legacy extractor was removed.
        required = self.parsed.get("required") or []
        nice_to_have = self.parsed.get("nice_to_have") or []
        return [*required, *nice_to_have]
