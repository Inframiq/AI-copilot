"""What a job asks for, in sections, each part with whether the résumé shows
it: the page's account of the match score. Built from the same verdicts the
score is made of, so the two never disagree. No model runs here."""
from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import BaseModel

from app.services.jd_requirements import LEVELS, degree_level, requirement_verdicts
from app.services.skill_identity import skill_key

Status = Literal["matched", "partial", "missing"]


class JobAsk(BaseModel):
    name: str
    # None: asked for, but not something the résumé is checked on.
    status: Status | None = None


class JobSection(BaseModel):
    key: Literal["title", "skills", "preferred", "keywords", "certifications", "experience", "soft_skills", "responsibilities"]
    items: list[JobAsk]
    # Certifications: any one of them meets the ask.
    any_one: bool = False


def job_sections(content: dict, jd, matched: list[str], verdicts: dict[str, str], title_match: str) -> list[JobSection]:
    """*jd* sorted (services/job_terms) and carrying its requirements;
    *matched* and *verdicts* as analyze_jd_match returns them."""
    have = {m.strip().lower() for m in matched}
    seen: set[str] = set()

    def status(term: str) -> Status:
        key = term.strip().lower()
        verdict = "matched" if key in have else verdicts.get(key, "missing")
        return verdict if verdict in ("matched", "partial") else "missing"

    def asks(terms: list[str]) -> list[JobAsk]:
        out = []
        for term in terms or []:
            key = skill_key(term) or term.strip().lower()
            if term.strip() and key not in seen:
                seen.add(key)
                out.append(JobAsk(name=term, status=status(term)))
        return out

    skills = asks(jd.exact_technical_tools) + asks(jd.methodologies_and_frameworks)
    keywords = asks(jd.ats_filter_phrases)
    preferred = asks(jd.nice_to_have_skills)
    # Held or not: there is no partly holding one.
    certifications = [
        JobAsk(name=a.name, status="matched" if a.status == "matched" else "missing") for a in asks(jd.certifications)
    ]
    titles = [t for t in jd.target_job_titles or [] if t.strip()]

    req = jd.requirements
    checked = requirement_verdicts(content, req, date.today()) if req is not None else {}
    experience: list[JobAsk] = []
    if req is not None and req.min_years:
        experience.append(JobAsk(name=f"{req.min_years:g}+ years of experience", status=checked.get("years")))
    need = LEVELS.get(req.advanced_degree or "") if req is not None else None
    for name in jd.education or []:
        if name.strip():
            experience.append(JobAsk(name=name, status=checked.get("degree") if need and degree_level(name) == need else None))
    if need and not any(degree_level(a.name) == need for a in experience):
        experience.append(JobAsk(name="Master's degree" if need == 2 else "Doctorate", status=checked.get("degree")))

    sections = [
        JobSection(key="title", items=[JobAsk(name=titles[0], status=title_match or None)] if titles else []),
        JobSection(key="skills", items=skills),
        JobSection(key="keywords", items=keywords),
        JobSection(key="preferred", items=preferred),
        JobSection(key="certifications", items=certifications, any_one=len(certifications) > 1 and jd.any_certification),
        JobSection(key="experience", items=experience),
        JobSection(key="soft_skills", items=[
            JobAsk(name=s[:1].upper() + s[1:], status=v) for s, v in (checked.get("soft_skills") or {}).items()
        ]),
        JobSection(key="responsibilities", items=[
            JobAsk(name=r.strip(), status=status(r)) for r in jd.core_responsibilities or [] if r and r.strip()
        ]),
    ]
    return [s for s in sections if s.items]
