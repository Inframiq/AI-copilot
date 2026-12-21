"""Runs for a job outside the person's field: a JD match under 30%.

Rewording someone's own points can't bridge that gap, so the full pipeline
isn't offered there (the user, 2026-12-17). Their points and summary stay as
written, and they choose one of two things:

  basics      the skills the job asks for, and the headline
  new_points  the same, plus a few points written from nothing

A new point describes work the résumé doesn't show. It starts off, has no
place until the person picks one, and goes in only once they say they have
actually done it.
"""
import asyncio
import json
import logging

from pydantic import BaseModel

from app.services.ai_engine.base import AIProvider
from app.services.ats import (
    AtsFix, build_resume_text, bullet_already_present, estimate_fix_delta, fix_lowers_score, fix_slug,
)
from app.services.bullet_guard import invented_numbers
from app.services.certification_names import without_certifications
from app.services.resume_spec import for_model
from app.services.tailoring import (
    _IMPORTANCE_RANK, GapFillerOutput, JDAnalysis, TailoringResult, _agent_gap_filler, _agent_quantify_questions,
    _collect_all_bullets, analyze_jd_match, headline_fix, importance_of, open_gaps, skill_candidates, skill_fixes,
)

logger = logging.getLogger("app")

MAX_POINTS = 6
_MAX_TOKENS = 4000
# Where a point can go, as the review's list names them
# (apps/web/lib/misc-points.ts).
SECTIONS = ("experience", "project", "leadership", "volunteer", "achievements")


class NewPoint(BaseModel):
    gap: str
    section: str
    text: str


class NewPointsOutput(BaseModel):
    points: list[NewPoint] = []


# The wording the user approved on 2026-12-17; only the output line is added.
# Ask before changing it.
NEW_POINTS_SYSTEM = f"""\
<system_role>
You write résumé points for a candidate applying for a job outside their \
past line of work. They will keep only the points that are true of them.
</system_role>

<rules>
1. Write at most {MAX_POINTS} points, each for one of the job's most important \
duties or skills that the résumé does not show.
2. Each is one complete sentence of 12-25 words: a past-tense verb, what was \
done, and with what or for whom. Use the job's own phrase once.
3. Describe hands-on work someone could have done in a course, a project, \
volunteering or part of a role. Never claim leadership, ownership or \
seniority the résumé does not show.
4. Never write a number, employer, client, date, certificate or result.
5. Suggest where each fits best: experience, project, leadership, volunteer \
or achievements.
6. Plain words, no buzzwords, no purpose endings such as ", ensuring...".
</rules>

<output>
JSON matching the schema. "gap" is the duty or skill the point is for, copied \
exactly from the list given; "section" is rule 5's suggestion.
</output>"""


async def write_new_points(resume_content: dict, jd: JDAnalysis, gaps: list[dict], provider: AIProvider) -> list[AtsFix]:
    """The points, checked: each for a different gap of this job, none
    restating the résumé or carrying a figure nobody gave. Raises when the
    call fails or leaves nothing, so the run is refunded."""
    gaps = sorted(gaps, key=lambda g: _IMPORTANCE_RANK.get(g["importance"], 1))
    out = await provider.complete_structured(
        NEW_POINTS_SYSTEM,
        json.dumps({
            "resume": for_model(resume_content),
            "job_titles": jd.target_job_titles,
            "not_on_the_resume": gaps,
        }),
        NewPointsOutput,
        model_tier="premium", max_output_tokens=_MAX_TOKENS, call_name="new_points",
    )
    known = {g["gap"].strip().lower(): g["gap"] for g in gaps}
    own = _collect_all_bullets(resume_content)
    evidence = " ".join([build_resume_text(resume_content)[0], *(g["gap"] for g in gaps)])
    importance = importance_of(jd)
    fixes: list[AtsFix] = []
    for p in out.points:
        text = p.text.strip()
        gap = known.get(p.gap.strip().lower(), p.gap.strip())
        fix_id = fix_slug("bullet", gap)
        if not text or not gap or any(f.id == fix_id for f in fixes):
            continue
        if bullet_already_present(own + [f.text for f in fixes], text):
            continue
        assumed = invented_numbers(text, evidence)
        if assumed:
            logger.info("new point dropped, assumed numbers %s: %r", assumed, text)
            continue
        section = p.section.strip().lower()
        fixes.append(AtsFix(
            id=fix_id, type="bullet", gap=gap, importance=importance(gap), grounded=False, text=text,
            section=section if section in SECTIONS else "experience",
        ))
        if len(fixes) == MAX_POINTS:
            break
    if not fixes:
        raise ValueError("no usable new points came back")
    return fixes


async def run_outside_field(
    resume_content: dict,
    jd_text: str,
    provider: AIProvider,
    *,
    new_points: bool,
    company_name: str | None = None,
    cached_jd_analysis: JDAnalysis | None = None,
    cached_semantic_verdicts: dict[str, str] | None = None,
) -> TailoringResult:
    """Same shape as run_tailoring_pipeline's result, with the résumé itself
    untouched: everything it offers is a fix the review starts switched off,
    but a headline that only rewords the person's own."""
    analysis = await analyze_jd_match(
        resume_content, jd_text, provider, company_name,
        cached_jd_analysis=cached_jd_analysis, cached_semantic_verdicts=cached_semantic_verdicts,
    )
    jd = analysis.jd_analysis
    importance = importance_of(jd)
    titles = [t for t in (jd.target_job_titles or []) if t and t.strip()]

    async def headline() -> AtsFix | None:
        if not titles:
            return None
        title_gap = {"gap": "job title", "kind": "title", "importance": importance("job title")}
        out: GapFillerOutput = await _agent_gap_filler(resume_content, jd, [title_gap], provider, must_answer=True)
        return headline_fix(
            resume_content, str(resume_content.get("headline") or "").strip(), out, titles, importance("job title"),
        )

    async def points() -> list[AtsFix]:
        gaps = open_gaps(analysis, jd_text)
        return await write_new_points(resume_content, jd, gaps, provider) if new_points and gaps else []

    new_headline, written = await asyncio.gather(headline(), points())
    # Nothing on the résumé vouches for a skill here, so all start off.
    skills = skill_fixes(
        skill_candidates(
            missing=without_certifications(analysis.missing_skills, jd_text, jd.certifications), plausible=[], existing=list(resume_content.get("skills") or []),
        ),
        importance, set(),
    )
    fixes = skills + written + ([new_headline] if new_headline else [])
    if not fixes or (new_points and not written):
        raise ValueError("nothing to offer for this job")

    verdicts = dict(analysis.semantic_verdicts)
    for f in fixes:
        f.score_delta = estimate_fix_delta(resume_content, jd, verdicts, analysis.ats_score, f)
        if f.default_accept and fix_lowers_score(resume_content, jd, verdicts, f):
            f.default_accept = False
    fixes.sort(key=lambda f: (_IMPORTANCE_RANK[f.importance], -f.score_delta))

    quantify: dict[str, str] = {}
    if written:
        quantify = await _agent_quantify_questions({}, provider, extra=[(f"fix:{f.id}", f.text) for f in written])

    return TailoringResult(
        tailored_content=resume_content,
        matched_skills=analysis.matched_skills,
        missing_skills=analysis.missing_skills,
        ats_score=analysis.ats_score,
        ats_score_before=analysis.ats_score,
        prep_questions=[],
        company_keywords=analysis.company_keywords,
        suggested_skills=[],
        ats_fixes=fixes,
        quantify_prompts=quantify,
        jd_analysis=jd,
        score_verdicts={
            "before": verdicts,
            "after": verdicts,
            "jd_analysis": jd.model_dump(),
            "requirements": jd.requirements.model_dump() if jd.requirements is not None else None,
        },
    )
