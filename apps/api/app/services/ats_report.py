"""The ATS score: one number out of the ATS check's findings, and how it was
reached.

The peer research this follows (the ATS reference, sections 9 and 10) splits
what checker tools look at into five areas: can it be read, format, impact,
writing, length. It ranks what matters and gives no percentages, saying the
published ones aren't backed by data. So a check here isn't given a number
of its own, only an importance:

  top     what the résumé is judged on
  high    the parser loses it, or every recruiter stops at it
  medium  it is misread on some systems, or noticed by every recruiter
  low     polish

Each area has a share of the 100 points, and its checks divide that share by
importance. What the work shows has the largest, close to half. Most résumés
can be read and are tidy, so while those were most of the score a page of
duties had 88 and a page of nonsense 100 (the user's review, 2026-12-14).

Then one rule. Something to improve loses the check's points, or the part of
them it is worth where it is a matter of degree (4 of 10 points have a
number). Something an ATS would lose costs several times that out of the same
area: good formatting doesn't make up for a job whose dates never came out.
With no work written there is nothing to judge, and Impact earns nothing. An
area can't go below zero, and the five add up to the score exactly.

Fixed rules, no model: the same file always scores the same. It is KripaX's own number. No ATS gives one and no
employer sees it, which every screen showing it says.
"""
from dataclasses import dataclass, replace

from app.services.ats_check import Finding

AREAS: tuple[tuple[str, str], ...] = (
    ("read", "Can it be read"),
    ("format", "Format"),
    ("impact", "Impact"),
    ("writing", "Writing"),
    ("length", "Length and sections"),
)

# Each area's share of the score.
SHARE = {"read": 19, "format": 11, "impact": 45, "writing": 13, "length": 12}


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
    _check("results", "impact", "top", "Points say what came of the work", "few-results"),
    _check("numbers", "impact", "top", "Points have numbers that measure it", "few-numbers"),
    _check("verbs", "impact", "high", "Points open with strong, varied verbs", "weak-opener", "repeated-opener", "filler"),
    _check("detail", "impact", "medium", "Enough points to judge the work by", "few-points"),
    _check("points", "impact", "low", "Work is written as points", "work-missing", "no-points"),
    _check("spelling", "writing", "high", "No spelling mistakes", "misspelled"),
    _check("passive", "writing", "low", "Active voice", "passive-voice"),
    _check("person", "writing", "low", 'No "I" or "my"', "first-person"),
    _check("buzzwords", "writing", "low", "No buzzwords or empty claims", "buzzwords", "claims-listed"),
    _check("stuffing", "writing", "low", "Each skill is listed once", "skills-repeated"),
    _check("education", "writing", "low", "Degrees and grades are written in full", "degree-short-form", "gpa-scale"),
    _check("sections", "length", "high", "Summary, skills and education are there", "summary-missing", "skills-missing",
           "education-missing"),
    _check("substance", "length", "medium", "The summary and skills say enough", "summary-short", "few-skills"),
    _check("pages", "length", "high", "Page count", "too-long"),
    _check("point-length", "length", "low", "Points are one or two lines", "point-too-long", "point-too-short"),
)

# Judged only where there are points to judge.
NEEDS_POINTS = frozenset({"results", "numbers", "verbs", "detail", "passive", "point-length"})
# What an exported KripaX PDF can't be wrong about: its file is named and
# laid out by KripaX. Not claimed as passed, just not listed.
NOT_FOR_OWN_EXPORT = frozenset({"columns", "hidden", "file"})
# Findings about a job post, not the résumé on its own: never in this score.
JOB_FINDINGS = frozenset({
    "skill-not-shown", "title-not-mentioned", "keyword-repeated", "soft-skill-not-shown", "years-short", "degree-missing",
})

# Worth knowing, and not in the score: a rule can't be sure of them.
TIPS = frozenset({"skills-not-shown", "said-twice"})

# How much more one importance counts than another. Only the proportions mean
# anything: the points come from sharing out the area's.
IMPORTANCE = {"top": 12, "high": 6, "medium": 4, "low": 3}
# What a check costs, as a share of its points. Half as much again for
# something to improve, so four small ones together still take a résumé out of
# the nineties (the user, 2026-12-13).
_LOST = {"pass": 0, "warn": 1.5, "fail": 3}


def _lost(status: str, findings: list[Finding]) -> float:
    if status == "warn" and all(f.loss is not None for f in findings):
        return min(1, sum(f.loss for f in findings))
    return _LOST[status]


def _shared_out(shares: dict[str, float], total: int) -> dict[str, int]:
    """*shares*, which sum to about *total*, as whole numbers that sum to it
    exactly: each rounded down, the rest to the largest remainders."""
    whole = {k: int(v + 1e-9) for k, v in shares.items()}
    by_remainder = sorted(shares, key=lambda k: shares[k] - whole[k], reverse=True)
    for k in by_remainder[: total - sum(whole.values())]:
        whole[k] += 1
    return whole


def build_report(findings: list[Finding], skipped: frozenset[str] = frozenset()) -> dict:
    """{"score", "areas", "counts", "checks", "tips"} for *findings*. *skipped*: keys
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
    nothing: set[str] = set()
    for c in made:
        mine = found.get(c.key, [])
        # No work to judge comes before any detail of it.
        mine = [replace(f, level="error") if f.absent else f for f in mine]
        status = "pass" if not mine else "fail" if any(f.level == "error" for f in mine) else "warn"
        weight = IMPORTANCE[c.importance]
        worth[c.area] = worth.get(c.area, 0) + weight
        kept[c.area] = kept.get(c.area, 0) + weight * (1 - _lost(status, mine))
        if any(f.absent for f in mine):
            nothing.add(c.area)
        checks.append({
            "key": c.key, "area": c.area, "label": c.label, "status": status,
            "findings": [f.to_dict() for f in mine],
        })
    if not made:
        return {"score": 0, "areas": [], "counts": {"first": 0, "next": 0, "passed": 0}, "checks": [], "tips": []}

    of = sum(SHARE[area] for area in worth)
    most = _shared_out({area: 100 * SHARE[area] / of for area in worth}, 100)
    earned = {area: 0.0 if area in nothing else most[area] * max(0, kept[area]) / worth[area] for area in worth}
    # Rounded down: 100 means nothing was found.
    score = int(sum(earned.values()) + 1e-9)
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
        "tips": [f.to_dict() for f in findings if f.id in TIPS],
    }


def skipped_for_own_export(has_points: bool) -> frozenset[str]:
    return NOT_FOR_OWN_EXPORT | (frozenset() if has_points else NEEDS_POINTS)
