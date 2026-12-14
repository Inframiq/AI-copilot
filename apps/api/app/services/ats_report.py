"""The ATS score: one number out of the ATS check's findings, and how it was
reached.

The peer research this follows (the ATS reference, sections 9 and 10) splits
what checker tools look at into five areas: can it be read, format, impact,
writing, length. It ranks what matters and gives no percentages, saying the
published ones aren't backed by data. So a check here isn't given a number
of its own, only an importance:

  high    the parser loses it, or it is what the résumé is judged on
  medium  it is misread on some systems, or noticed by every recruiter
  low     polish

and one rule turns that into the score. The 100 points are shared among the
checks made, by importance. Something to improve loses the check's points;
something an ATS would lose, or work with nothing to show, loses twice as
many out of the same area: good writing doesn't make up for a job whose dates
never came out. An area can't go below zero, and the five add up to the score
exactly.

Fixed rules, no model: the same file always scores the same. It is KripaX's own number. No ATS gives one and no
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
    importance: str
    ids: frozenset[str]


def _check(key: str, area: str, importance: str, label: str, *ids: str) -> Check:
    return Check(key, area, label, importance, frozenset(ids))


CHECKS: tuple[Check, ...] = (
    _check("text", "read", "high", "The text can be read and copied", "no-text", "letter-spaced", "words-missing"),
    _check("characters", "read", "medium", "No broken characters", "broken-characters", "icon-characters", "stray-bullets"),
    _check("name", "read", "medium", "The name is the first line", "name-missing", "name-not-first", "name-has-resume"),
    _check("contact", "read", "high", "Email and phone are at the top", "email-missing", "email-unreadable",
           "phone-missing", "phone-unreadable", "contact-not-at-top"),
    _check("headings", "read", "high", "Section headings a parser knows", "heading-unreadable", "heading-out-of-order",
           "heading-missing", "heading-nonstandard"),
    _check("dates", "read", "high", "Dates a parser can read", "date-missing", "date-unreadable", "date-wording", "dates-mixed"),
    _check("jobs", "read", "medium", "Job title, company and dates read as one entry", "title-missing", "title-check", "entry-split"),
    _check("links", "read", "medium", "Links are written out", "link-unreadable", "link-hidden"),
    _check("columns", "format", "high", "One column", "two-columns"),
    _check("pictures", "format", "medium", "No photo or pictures", "photo-template", "picture"),
    _check("hidden", "format", "high", "No hidden text", "hidden-text"),
    _check("type", "format", "medium", "Type is easy to read", "small-text", "accent-light"),
    _check("file", "format", "low", "File name and size suit a job portal", "file-name", "file-large"),
    _check("points", "impact", "medium", "Work is written as points", "work-missing", "no-points"),
    _check("numbers", "impact", "high", "Points show results in numbers", "few-numbers"),
    _check("verbs", "impact", "medium", "Points open with strong, varied verbs", "weak-opener", "repeated-opener"),
    _check("filler", "impact", "low", 'No "responsible for" filler', "filler"),
    _check("passive", "writing", "low", "Active voice", "passive-voice"),
    _check("person", "writing", "low", 'No "I" or "my"', "first-person"),
    _check("buzzwords", "writing", "low", "No buzzwords", "buzzwords"),
    _check("education", "writing", "low", "Degrees and grades are written in full", "degree-short-form", "gpa-scale"),
    _check("sections", "length", "high", "Summary, skills and education are there", "summary-missing", "skills-missing",
           "education-missing"),
    _check("pages", "length", "medium", "Page count", "too-long"),
    _check("point-length", "length", "low", "Points are one or two lines", "point-too-long", "point-too-short"),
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

# How much more one importance counts than another. Only the proportions mean
# anything: the points come from sharing out 100.
IMPORTANCE = {"high": 6, "medium": 4, "low": 3}
# What a check costs, as a share of its points.
_LOST = {"pass": 0, "warn": 1, "fail": 2}


def _shared_out(shares: dict[str, float], total: int) -> dict[str, int]:
    """*shares*, which sum to about *total*, as whole numbers that sum to it
    exactly: each rounded down, the rest to the largest remainders."""
    whole = {k: int(v + 1e-9) for k, v in shares.items()}
    by_remainder = sorted(shares, key=lambda k: shares[k] - whole[k], reverse=True)
    for k in by_remainder[: total - sum(whole.values())]:
        whole[k] += 1
    return whole


def build_report(findings: list[Finding], skipped: frozenset[str] = frozenset()) -> dict:
    """{"score", "areas", "counts", "checks"} for *findings*. *skipped*: keys
    of the checks that weren't made on this résumé, left out of the score and
    the list alike. An area's points add up to the score, its max to 100; its
    score is the same as a percentage, its status the worst of its checks.
    "counts" is how many there are to fix first, to improve, and passed."""
    by_id = {i: c.key for c in CHECKS for i in c.ids}
    found: dict[str, list[Finding]] = {}
    for f in findings:
        if f.id in by_id:
            found.setdefault(by_id[f.id], []).append(f)

    made = [c for c in CHECKS if c.key not in skipped]
    checks: list[dict] = []
    worth: dict[str, float] = {}
    kept: dict[str, float] = {}
    for c in made:
        mine = found.get(c.key, [])
        status = "pass" if not mine else "fail" if any(f.level == "error" for f in mine) else "warn"
        lost = _LOST["fail" if any(f.absent for f in mine) else status]
        weight = IMPORTANCE[c.importance]
        worth[c.area] = worth.get(c.area, 0) + weight
        kept[c.area] = kept.get(c.area, 0) + weight * (1 - lost)
        checks.append({
            "key": c.key, "area": c.area, "label": c.label, "status": status,
            "findings": [f.to_dict() for f in mine],
        })
    if not made:
        return {"score": 0, "areas": [], "counts": {"first": 0, "next": 0, "passed": 0}, "checks": []}

    of = sum(worth.values())
    most = _shared_out({area: 100 * w / of for area, w in worth.items()}, 100)
    earned = {area: most[area] * max(0, kept[area]) / worth[area] for area in worth}
    score = round(sum(earned.values()))
    points = _shared_out(earned, score)
    statuses = {area: {c["status"] for c in checks if c["area"] == area} for area in worth}
    levels = [f["level"] for c in checks for f in c["findings"]]
    return {
        "score": score,
        "areas": [
            {"key": key, "label": label, "points": points[key], "max": most[key],
             "score": round(100 * points[key] / most[key]),
             "status": next(s for s in ("fail", "warn", "pass") if s in statuses[key])}
            for key, label in AREAS if key in worth
        ],
        "counts": {
            "first": levels.count("error"),
            "next": len(levels) - levels.count("error"),
            "passed": sum(c["status"] == "pass" for c in checks),
        },
        "checks": checks,
    }


def skipped_for_own_export(has_points: bool) -> frozenset[str]:
    return NOT_FOR_OWN_EXPORT | (frozenset() if has_points else NEEDS_POINTS)
