"""The ATS score: one number out of the ATS check's findings, and how it was
reached.

The peer research this follows (the ATS reference, sections 9 and 10) splits
what checker tools look at into five areas: can it be read, format, impact,
writing, length. Each check below belongs to one area and carries a weight;
the score is the share of the weight earned. A clean check earns all of it
and a warning a little under half. An error, where an ATS would lose or misread something,
costs half as much again as the check was worth: good writing doesn't make up
for a job whose dates never came out.

Fixed rules, no model: the same file always scores the same, and a check
costs no credits. It is KripaX's own number. No ATS gives one and no
employer sees it, which every screen showing it says.
"""
from dataclasses import dataclass

from app.services.ats_check import Finding

AREAS: tuple[tuple[str, str], ...] = (
    ("read", "Can it be read"),
    ("format", "Format"),
    ("impact", "Impact"),
    ("writing", "Writing"),
    ("length", "Length and sections"),
)


@dataclass(frozen=True)
class Check:
    key: str
    area: str
    label: str
    weight: int
    ids: frozenset[str]


def _check(key: str, area: str, weight: int, label: str, *ids: str) -> Check:
    return Check(key, area, label, weight, frozenset(ids))


CHECKS: tuple[Check, ...] = (
    _check("text", "read", 10, "The text can be read and copied", "no-text", "letter-spaced", "words-missing"),
    _check("characters", "read", 4, "No broken characters", "broken-characters", "icon-characters", "stray-bullets"),
    _check("name", "read", 3, "The name is the first line", "name-missing", "name-not-first", "name-has-resume"),
    _check("contact", "read", 8, "Email and phone are at the top", "email-missing", "email-unreadable",
           "phone-missing", "phone-unreadable", "contact-not-at-top"),
    _check("headings", "read", 10, "Section headings a parser knows", "heading-unreadable", "heading-out-of-order",
           "heading-missing", "heading-nonstandard"),
    _check("dates", "read", 10, "Dates a parser can read", "date-missing", "date-unreadable", "date-wording", "dates-mixed"),
    _check("jobs", "read", 4, "Job title, company and dates read as one entry", "title-missing", "title-check", "entry-split"),
    _check("links", "read", 3, "Links are written out", "link-unreadable", "link-hidden"),
    _check("columns", "format", 10, "One column", "two-columns"),
    _check("pictures", "format", 4, "No photo or pictures", "photo-template", "picture"),
    _check("hidden", "format", 4, "No hidden text", "hidden-text"),
    _check("type", "format", 3, "Type is easy to read", "small-text", "accent-light"),
    _check("file", "format", 1, "File name and size suit a job portal", "file-name", "file-large"),
    _check("points", "impact", 6, "Work is written as points", "work-missing", "no-points"),
    _check("numbers", "impact", 10, "Points show results in numbers", "few-numbers"),
    _check("verbs", "impact", 6, "Points open with strong, varied verbs", "weak-opener", "repeated-opener"),
    _check("filler", "impact", 3, 'No "responsible for" filler', "filler"),
    _check("passive", "writing", 2, "Active voice", "passive-voice"),
    _check("person", "writing", 2, 'No "I" or "my"', "first-person"),
    _check("buzzwords", "writing", 3, "No buzzwords", "buzzwords"),
    _check("education", "writing", 3, "Degrees and grades are written in full", "degree-short-form", "gpa-scale"),
    _check("sections", "length", 8, "Summary, skills and education are there", "summary-missing", "skills-missing",
           "education-missing"),
    _check("pages", "length", 6, "Page count", "too-long"),
    _check("point-length", "length", 4, "Points are one or two lines", "point-too-long", "point-too-short"),
)

# Judged only where there are points to judge.
NEEDS_POINTS = frozenset({"numbers", "verbs", "filler", "passive", "point-length"})
# What an exported KripaX PDF can't be wrong about: its file is named and
# laid out by KripaX. Not claimed as passed, just not listed.
NOT_FOR_OWN_EXPORT = frozenset({"columns", "hidden", "file"})
# Findings about a job post, not the résumé on its own: never in this score.
JOB_FINDINGS = frozenset({
    "skill-not-shown", "title-not-mentioned", "keyword-repeated", "soft-skill-not-shown", "years-short", "degree-missing",
})

_PENALTY = {"error": 1.5, "warning": 0.6}
_LEAST_CREDIT = -0.5


def build_report(findings: list[Finding], skipped: frozenset[str] = frozenset()) -> dict:
    """{"score", "areas", "checks"} for *findings*. *skipped*: keys of the
    checks that weren't made on this résumé, left out of the score and the
    list alike."""
    by_id = {i: c.key for c in CHECKS for i in c.ids}
    found: dict[str, list[Finding]] = {}
    for f in findings:
        if f.id in by_id:
            found.setdefault(by_id[f.id], []).append(f)

    checks: list[dict] = []
    earned: dict[str, float] = {}
    possible: dict[str, float] = {}
    for c in CHECKS:
        if c.key in skipped:
            continue
        mine = found.get(c.key, [])
        # Each kind of finding counts once: three weak openers are one habit.
        worst: dict[str, float] = {}
        for f in mine:
            worst[f.id] = max(worst.get(f.id, 0.0), _PENALTY.get(f.level, 0.6), 1.0 if f.absent else 0.0)
        credit = max(_LEAST_CREDIT, 1.0 - sum(worst.values()))
        status = "pass" if not mine else "fail" if any(f.level == "error" for f in mine) else "warn"
        checks.append({
            "key": c.key, "area": c.area, "label": c.label, "status": status,
            "findings": [f.to_dict() for f in mine],
        })
        earned[c.area] = earned.get(c.area, 0.0) + c.weight * credit
        possible[c.area] = possible.get(c.area, 0.0) + c.weight

    def percent(got: float, of: float) -> int:
        # Rounded down short of full marks: 100 means nothing was found.
        return 100 if got >= of else min(99, round(100 * got / of))

    earned = {area: max(0.0, got) for area, got in earned.items()}
    return {
        "score": percent(sum(earned.values()), sum(possible.values())) if possible else 0,
        "areas": [
            {"key": key, "label": label, "score": percent(earned[key], possible[key])}
            for key, label in AREAS if key in possible
        ],
        "checks": checks,
    }


def skipped_for_own_export(has_points: bool) -> frozenset[str]:
    return NOT_FOR_OWN_EXPORT | (frozenset() if has_points else NEEDS_POINTS)
