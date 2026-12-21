import re
from copy import deepcopy
from dataclasses import dataclass
from typing import Literal

from pydantic import BaseModel

from app.services.rich_text import strip_inline_tags


@dataclass
class DeltaResult:
    matched: list[str]
    missing: list[str]
    ats_score: int
    # The same score before rounding, and the total weight it was taken
    # over — what the review's evidence credit (with_evidence) is sized by.
    exact: float = 0.0
    weight_total: float = 0.0


def build_resume_text(resume_content: dict) -> tuple[str, str]:
    """Return (full_text, skills_text) from a resume_content dict.

    full_text   — every piece of readable content joined for broad matching
    skills_text — only the skills[] array, for high-confidence exact matching
    """
    parts: list[str] = []

    if headline := resume_content.get("headline"):
        parts.append(str(headline))
    if summary := resume_content.get("summary"):
        parts.append(str(summary))

    for exp in resume_content.get("experience") or []:
        parts.append(str(exp.get("title") or ""))
        parts.append(str(exp.get("company") or ""))
        for bullet in exp.get("bullets") or []:
            parts.append(str(bullet))
        # Projects inside the role, as the templates print them
        # (_job_projects.html): client or else name, domain, role, points.
        # Name (beside a client) and technologies stay in the profile, so
        # they aren't evidence an ATS would read.
        for proj in exp.get("projects") or []:
            if not isinstance(proj, dict):
                continue
            parts.append(str(proj.get("client") or proj.get("name") or ""))
            parts.append(str(proj.get("domain") or ""))
            parts.append(str(proj.get("role") or ""))
            for bullet in proj.get("bullets") or []:
                parts.append(str(bullet))

    # Projects carry a fresher's entire technical evidence and, per
    # resume_spec.SECTION_ORDER, outrank Experience for that candidate type —
    # leaving them out scored those résumés as if they were empty.
    for proj in resume_content.get("projects") or []:
        parts.append(str(proj.get("name") or ""))
        parts.append(str(proj.get("tech_stack") or ""))
        for bullet in proj.get("bullets") or []:
            parts.append(str(bullet))

    for edu in resume_content.get("education") or []:
        parts.append(str(edu.get("degree") or ""))
        parts.append(str(edu.get("institution") or ""))
        # Printed after the year, so evidence like any other line.
        parts.append(str(edu.get("honors") or ""))

    skills: list[str] = [str(s) for s in (resume_content.get("skills") or []) if s]
    parts.extend(skills)

    # Every remaining free-text section a résumé can carry. These hold real
    # JD-relevant evidence ("Led the campus coding club", "Taught Python at a
    # local school") and were previously invisible to the scorer.
    for key in ("certifications", "awards", "achievements", "leadership", "volunteer", "interests", "coursework"):
        for item in resume_content.get(key) or []:
            parts.append(str(item))

    for lang in resume_content.get("languages") or []:
        parts.append(str(lang.get("name") or "") if isinstance(lang, dict) else str(lang))

    # Formatting the Studio applied is not part of what an ATS reads, and a
    # tag inside a phrase would split it out of a match.
    parts = [strip_inline_tags(p) for p in parts]
    full_text = " | ".join(p for p in parts if p.strip())
    skills_text = " | ".join(skills)
    return full_text, skills_text


def _exact_pattern(term: str) -> re.Pattern:
    """Compile a case-insensitive no-adjacent-alphanum pattern for *term*.

    A multi-word phrase's first word may appear in its usual verb forms: a JD
    asks to "own the platform roadmap", a résumé — in past tense, as every
    bullet is — says "owned the platform roadmap". Requiring the JD's tense
    scored the grammatical bullet as missing and pushed the writer toward
    "Own the platform roadmap by…". Single words are left exact, so "Go"
    never matches "Going"."""
    words = term.strip().split()
    if len(words) >= 2 and words[0].isalpha():
        body = _lead_inflections(words[0]) + re.escape(" " + " ".join(words[1:]))
    else:
        body = re.escape(term.strip())
    return re.compile(r"(?<![A-Za-z0-9])" + body + r"(?![A-Za-z0-9])", re.IGNORECASE)


def _lead_inflections(word: str) -> str:
    """Regex for *word* and its regular -s / -ed / -ing forms."""
    low = word.lower()
    if low.endswith("e"):                                   # automate → automated
        return re.escape(word[:-1]) + "(?:e|es|ed|ing)"
    if low.endswith("y") and len(low) > 2 and low[-2] not in "aeiou":  # apply → applied
        return re.escape(word[:-1]) + "(?:y|ies|ied|ying)"
    # own → owned; plan → planned (a doubled final consonant is allowed)
    return re.escape(word) + "(?:" + re.escape(word[-1]) + "?(?:ed|ing)|s|es)?"


# Words that carry no evidence of a skill on their own. A phrase's meaning
# lives in its distinctive tokens ("revenue", "product"), never in its
# connectives ("through", "with") — counting those as matched tokens is how
# "revenue growth through product-led growth" scored against a résumé whose
# only overlap was the words "revenue", "growth" and "through".
# Tokens of ≤ 2 chars ("of", "to", "in") are dropped by length and need no
# entry here.
_PHRASE_STOPWORDS = frozenset("""
    the and for with from through into using via across over under per about
    within without upon among between during against than then that this these
    those their its our your you are was were been being has have had will
    would can could may might must not but else while which who whom whose
    all any each both few more most other same such some only own too very
    ability able strong excellent proven solid deep broad hands experience
    experienced knowledge familiarity proficiency proficient understanding
    work working works year years plus bonus etc related relevant various
    including include includes new general overall key core
""".split())


def _distinctive_tokens(phrase: str) -> list[str]:
    """The tokens of *phrase* that actually carry meaning, de-duplicated and
    in first-appearance order.

    Drops short tokens, filler words, and parenthesised fragments like
    "(LLMs)" (an acronym the exact-phrase passes already tried). De-duplicates
    so a phrase that repeats a word ("growth ... growth") cannot satisfy its
    own threshold twice off a single occurrence in the résumé.
    """
    out: list[str] = []
    seen: set[str] = set()
    for raw in re.split(r"[\s\-/]+", phrase):
        # A parenthesised fragment is a gloss on the phrase, not another word
        # the résumé has to repeat: "Search Engine Optimization (SEO)" must
        # still match a résumé that only spells the term out. Passes 1 and 2
        # already tried the acronym as part of the full phrase.
        if raw.startswith("(") and raw.endswith(")"):
            continue
        t = raw.strip("()[],.;:")
        low = t.lower()
        if len(t) <= 2 or low in _PHRASE_STOPWORDS or low in seen:
            continue
        seen.add(low)
        out.append(t)
    return out


def _skill_matches(skill: str, full_text: str, skills_text: str) -> bool:
    """Return True if *skill* is considered present in the resume.

    Matching is done in three passes, in decreasing confidence order:

    1. Exact phrase in the dedicated skills list  (e.g. "Machine Learning"
       in the skills array → instant hit, highest confidence).

    2. Exact phrase anywhere in the full resume text.

    3. All-token match within a single segment, for long phrases
       (≥ 3 distinctive tokens): every distinctive token of the phrase must
       appear inside ONE segment of the resume (a bullet, a title, the
       summary — whatever build_resume_text joined with " | ").  Filler
       words are not distinctive and are dropped rather than required, and a
       token repeated in the phrase counts once.

       This pass is deliberately precision-first.  A phrase it MISSES is
       handed to the LLM semantic verifier (tailoring._verify_semantic_presence),
       which recovers paraphrases, synonyms and abbreviations — so recall
       costs nothing here.  A phrase it wrongly MATCHES is reviewed by
       nothing: it is scored as evidence the candidate does not have, and it
       inflates the "before" score, shrinking the measured lift from
       tailoring.  When in doubt, this pass says no.
    """
    skill = skill.strip()
    if not skill:
        return False

    pat = _exact_pattern(skill)

    # Pass 1 — skills list exact match
    if pat.search(skills_text):
        return True

    # Pass 2 — full-text exact match
    if pat.search(full_text):
        return True

    # Pass 3 — all distinctive tokens inside one segment
    tokens = _distinctive_tokens(skill)
    if len(tokens) >= 3:
        for segment in full_text.split(" | "):
            if all(
                re.search(
                    r"(?<![A-Za-z0-9])" + re.escape(t) + r"(?![A-Za-z0-9])",
                    segment,
                    re.IGNORECASE,
                )
                for t in tokens
            ):
                return True

    return False


_VERDICT_VALUE = {"matched": 1.0, "partial": 0.5, "missing": 0.0}

# How much a phrase's JD importance scales its weight in the score. Centred on
# medium = 1.0 so a JD with no importance data — an Agent 1 parse cached before
# importance existed, or a term the model didn't rate — scores exactly as it
# did before this was weighted at all. High-importance phrases are worth 3x a
# low-importance one, so missing a stated hard requirement finally costs more
# than missing something the JD mentions in passing.
_IMPORTANCE_WEIGHT = {"high": 1.5, "medium": 1.0, "low": 0.5}
_DEFAULT_IMPORTANCE_WEIGHT = 1.0


def _importance_weight(term: str, importance: "dict[str, str] | None") -> float:
    """Multiplier for *term*'s rated importance. Unrated or unrecognised
    levels fall back to medium — never to zero, which would silently drop the
    phrase out of the score entirely."""
    if not importance:
        return _DEFAULT_IMPORTANCE_WEIGHT
    level = importance.get(term.strip().lower())
    return _IMPORTANCE_WEIGHT.get(level, _DEFAULT_IMPORTANCE_WEIGHT)


def _certification_weight(name: str, importance: "dict[str, str] | None") -> float:
    """As a required skill weighs, or as a preferred one when the post only
    mentions it (rated low)."""
    weight = _importance_weight(name, importance)
    return weight * (1.0 if weight >= _DEFAULT_IMPORTANCE_WEIGHT else _NICE_TO_HAVE_WEIGHT)


_RESPONSIBILITY_WEIGHT = 0.5
_NICE_TO_HAVE_WEIGHT = 0.5
# Title alignment is, per every ATS-scoring writeup, the single highest-weight
# individual signal — a current/recent title matching the posting's title is
# the biggest driver of getting surfaced.  Weighted well above one skill
# phrase but not so high it dominates a 10-20 phrase JD.
_TITLE_WEIGHT = 2.0

# Words that denote seniority level rather than the role itself.  Stripped out
# to compare the *role*; the level is compared separately.
_SENIORITY_WORDS = {
    "intern", "trainee", "junior", "jr", "entry", "entrylevel", "grad",
    "associate", "mid", "midlevel", "midsenior", "senior", "snr", "sr",
    "staff", "principal", "distinguished", "fellow", "lead",
}
# Level ordinals we drop from the role comparison but don't map to a level word.
_LEVEL_ORDINALS = {"ii", "iii", "iv", "2", "3", "4"}
_SENIORITY_ALIASES = {"jr": "junior", "sr": "senior", "snr": "senior"}


def blend_scores(
    skill_verdicts: dict[str, str],
    responsibility_verdicts: dict[str, str] | None = None,
    nice_to_have_verdicts: dict[str, str] | None = None,
    title_verdict: str | None = None,
    importance: dict[str, str] | None = None,
    requirement_signals: "list[tuple[float, str]] | None" = None,
    certification_verdicts: "dict[str, str] | None" = None,
    any_certification: bool = True,
) -> DeltaResult:
    """Turn per-phrase verdicts into a blended ATS score.

    This is the hybrid scorer that runs *after* the lexical pre-filter
    (``compute_delta``) and an optional LLM semantic-verification pass:

        skill_verdicts          — every JD skill/keyword phrase mapped to
                                  "matched" | "partial" | "missing".  Phrases
                                  the lexical pass already matched exactly are
                                  passed in pre-marked "matched"; the rest carry
                                  whatever the semantic verifier decided.
        responsibility_verdicts — the JD's core_responsibilities, same verdict
                                  vocabulary.  Weighted at half a skill phrase
                                  and never surfaced as skill chips.
        nice_to_have_verdicts   — skills the JD frames as preferred / "a plus"
                                  rather than required.  Half weight; still
                                  surfaced in the matched / missing chips.
        title_verdict           — one verdict for whether the candidate's
                                  recent title(s) align with the role the JD is
                                  hiring for.  Weighted at ``_TITLE_WEIGHT``.
                                  ``None`` → the JD had no extractable title, so
                                  the signal is left out of the score entirely.

        importance             — {phrase_lowercased: "high"|"medium"|"low"}
                                  from Agent 1, plus a "job title" key.
                                  Scales each phrase's weight (see
                                  ``_IMPORTANCE_WEIGHT``).  Omitted or
                                  unrated phrases are treated as medium, so
                                  leaving this out reproduces the old
                                  flat-weight score exactly.

        requirement_signals     — (weight, verdict) for the post's soft
                                  skills, years of experience and advanced
                                  degree (services/jd_requirements). Never
                                  chips: the score only. Omitted → the
                                  score is exactly what it was without them.

    Score = round(100 × Σ(weightᵢ · valueᵢ) / Σ(weightᵢ)), where value is
    1.0 / 0.5 / 0.0 for matched / partial / missing and weight is
    ``base × importance``.  The base is 1.0 for a required skill, 0.5 for a
    responsibility or nice-to-have, and ``_TITLE_WEIGHT`` for the title; the
    importance multiplier is 1.5 / 1.0 / 0.5 for high / medium / low.  An
    unknown verdict counts as "missing".

    matched — required + nice-to-have phrases with verdict "matched".
    missing — required + nice-to-have phrases with verdict "partial" or
              "missing" (a partial match is still a gap worth strengthening).
    """
    matched: list[str] = []
    missing: list[str] = []
    weighted_hit = 0.0
    weighted_total = 0.0

    def _add_chip_group(verdicts: dict[str, str], base_weight: float) -> None:
        nonlocal weighted_hit, weighted_total
        for phrase, verdict in verdicts.items():
            weight = base_weight * _importance_weight(phrase, importance)
            weighted_hit += weight * _VERDICT_VALUE.get(verdict, 0.0)
            weighted_total += weight
            (matched if verdict == "matched" else missing).append(phrase)

    _add_chip_group(skill_verdicts, 1.0)
    _add_chip_group(nice_to_have_verdicts or {}, _NICE_TO_HAVE_WEIGHT)

    # Certifications: each is held or it isn't. Where the post takes any one
    # ("Security+, CEH or equivalent") they are one ask, met by holding one;
    # counted singly, five the person never needed dragged the score down.
    certs = {c: "matched" if v == "matched" else "missing" for c, v in (certification_verdicts or {}).items()}
    if certs:
        asks = [(_certification_weight(c, importance), v) for c, v in certs.items()]
        if any_certification:
            asks = [(max(w for w, _ in asks), "matched" if "matched" in certs.values() else "missing")]
        for weight, verdict in asks:
            weighted_hit += weight * _VERDICT_VALUE[verdict]
            weighted_total += weight
        for phrase, verdict in certs.items():
            (matched if verdict == "matched" else missing).append(phrase)

    for phrase, verdict in (responsibility_verdicts or {}).items():
        weight = _RESPONSIBILITY_WEIGHT * _importance_weight(phrase, importance)
        weighted_hit += weight * _VERDICT_VALUE.get(verdict, 0.0)
        weighted_total += weight

    if title_verdict is not None:
        # "job title" is the key Agent 1 is told to rate for exactly this —
        # how much the posting hinges on a title match (_AGENT1_SYSTEM rule 9).
        weight = _TITLE_WEIGHT * _importance_weight("job title", importance)
        weighted_hit += weight * _VERDICT_VALUE.get(title_verdict, 0.0)
        weighted_total += weight

    for weight, verdict in requirement_signals or []:
        weighted_hit += weight * _VERDICT_VALUE.get(verdict, 0.0)
        weighted_total += weight

    exact = (weighted_hit / weighted_total) * 100 if weighted_total > 0 else 0.0
    return DeltaResult(
        matched=matched, missing=missing, ats_score=round(exact),
        exact=exact, weight_total=weighted_total,
    )


@dataclass
class JdScore:
    matched: list[str]
    missing: list[str]
    ats_score: int
    title_match: str  # "" | "matched" | "partial" | "missing"
    exact: float = 0.0
    weight_total: float = 0.0


def _dedupe_ci(*groups: list[str]) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for g in groups:
        for p in g or []:
            k = p.strip().lower()
            if k and k not in seen:
                seen.add(k)
                out.append(p)
    return out


def score_content(content: dict, jd_analysis, semantic_verdicts: dict[str, str]) -> JdScore:
    """Blend a résumé's lexical + (pre-computed) semantic match against a
    parsed JD into a 0-100 score. Pure — never calls a model. Missing
    phrases fall back to whatever `semantic_verdicts` says, else "missing"."""
    required = _dedupe_ci(
        jd_analysis.exact_technical_tools,
        jd_analysis.methodologies_and_frameworks,
        jd_analysis.ats_filter_phrases,
    )
    nice = [p for p in _dedupe_ci(jd_analysis.nice_to_have_skills)
            if p.strip().lower() not in {r.strip().lower() for r in required}]
    responsibilities = [r.strip() for r in (jd_analysis.core_responsibilities or []) if r and r.strip()]

    d_req = compute_delta(required, content)
    d_nice = compute_delta(nice, content)
    # Absent on a reading stored before they had their own list: there they
    # are still among the terms above, and score as they did.
    certifications = _dedupe_ci(getattr(jd_analysis, "certifications", None) or [])
    d_cert = compute_delta(certifications, content)

    def verdicts_for(phrases: list[str], lexically_matched: list[str]) -> dict[str, str]:
        matched_set = {m.strip().lower() for m in lexically_matched}
        out: dict[str, str] = {}
        for p in phrases:
            k = p.strip().lower()
            out[p] = "matched" if k in matched_set else semantic_verdicts.get(k, "missing")
        return out

    skill_verdicts = verdicts_for(required, d_req.matched)
    nice_verdicts = verdicts_for(nice, d_nice.matched)
    resp_verdicts = {r: semantic_verdicts.get(r.strip().lower(), "missing") for r in responsibilities}

    jd_titles = [t.strip() for t in (jd_analysis.target_job_titles or []) if t and t.strip()]
    title_verdict = None
    if jd_titles:
        resume_titles = [str(content.get("headline") or "")]
        for exp in (content.get("experience") or [])[:2]:
            resume_titles.append(str(exp.get("title") or ""))
        title_verdict = title_match_verdict(jd_titles, [t for t in resume_titles if t])

    # getattr, not attribute access: a JDAnalysis rebuilt from a cache written
    # before `importance` existed (and the test doubles) may not carry it.
    from app.services.jd_requirements import requirement_signals

    blended = blend_scores(
        skill_verdicts, resp_verdicts, nice_verdicts, title_verdict,
        importance=getattr(jd_analysis, "importance", None) or {},
        requirement_signals=requirement_signals(content, getattr(jd_analysis, "requirements", None)),
        certification_verdicts=verdicts_for(certifications, d_cert.matched),
        any_certification=getattr(jd_analysis, "any_certification", True),
    )
    return JdScore(
        matched=blended.matched,
        missing=blended.missing,
        ats_score=blended.ats_score,
        title_match=title_verdict or "",
        exact=blended.exact,
        weight_total=blended.weight_total,
    )


_MAX_SKILLS = 20          # mirrors MAX_MERGED_SKILLS in apps/web/stores/tailoring-store.ts
_MAX_BULLETS_PER_ROLE = 7  # HARD_LIMITS["experience_bullets_per_role"]["max"]


class AtsFix(BaseModel):
    id: str
    type: Literal["skill", "bullet", "headline"]
    gap: str
    importance: Literal["high", "medium", "low"]
    grounded: bool
    text: str
    experience_index: int | None = None
    # Set on a point written for a job outside the person's field: the section
    # it would fit best. A suggestion only - such a point has no place until
    # the person picks one, so experience_index stays None.
    section: str | None = None
    score_delta: int = 0
    default_accept: bool = False


def fix_slug(prefix: str, gap: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", gap.lower()).strip("-")[:60]
    return f"{prefix}:{s}"


def _bullet_tokens(text: str) -> set[str]:
    return {t for t in re.sub(r"[^a-z0-9]+", " ", text.lower()).split() if len(t) > 2}


def bullet_already_present(existing: list[str], text: str) -> bool:
    """True if `text` restates a bullet already in `existing` — an exact match
    after normalisation, or ≥ 80% word overlap (so a light reword of a bullet
    the résumé already has isn't added a second time). Kept identical to the
    frontend's bulletAlreadyPresent in tailoring-store.ts."""
    norm = lambda s: re.sub(r"[^a-z0-9]+", " ", s.lower()).strip()
    target = norm(text)
    if not target:
        return False
    new_tokens = _bullet_tokens(text)
    for b in existing:
        if norm(b) == target:
            return True
        if not new_tokens:
            continue
        b_tokens = _bullet_tokens(b)
        if not b_tokens:
            continue
        overlap = len(new_tokens & b_tokens) / len(new_tokens | b_tokens)
        if overlap >= 0.8:
            return True
    return False


def apply_fix(content: dict, fix: AtsFix) -> dict:
    """Return a deep copy of `content` with the single fix folded in. No cap
    checks here — see apply_fixes for those."""
    out = deepcopy(content)
    if fix.type == "skill":
        out.setdefault("skills", [])
        if fix.text not in out["skills"]:
            out["skills"].append(fix.text)
    elif fix.type == "headline":
        out["headline"] = fix.text
    elif fix.type == "bullet" and fix.experience_index is not None:
        exps = out.get("experience") or []
        if 0 <= fix.experience_index < len(exps):
            bullets = exps[fix.experience_index].setdefault("bullets", [])
            if not bullet_already_present(bullets, fix.text):
                bullets.append(fix.text)
    return out


def apply_fixes(content: dict, fixes: list[AtsFix]) -> dict:
    """Fold a list of fixes in order. A skill fix that would push the list
    past _MAX_SKILLS, or a bullet fix past _MAX_BULLETS_PER_ROLE for its
    role, is skipped whole (never truncated mid-text)."""
    out = deepcopy(content)
    for fix in fixes:
        if fix.type == "skill":
            skills = out.setdefault("skills", [])
            if fix.text not in skills and len(skills) < _MAX_SKILLS:
                skills.append(fix.text)
        elif fix.type == "headline":
            out["headline"] = fix.text
        elif fix.type == "bullet" and fix.experience_index is not None:
            exps = out.get("experience") or []
            if 0 <= fix.experience_index < len(exps):
                bullets = exps[fix.experience_index].setdefault("bullets", [])
                if (
                    len(bullets) < _MAX_BULLETS_PER_ROLE
                    and not bullet_already_present(bullets, fix.text)
                ):
                    bullets.append(fix.text)
    return out


def verdicts_with_fixes(
    semantic_verdicts: dict[str, str], fixes: "list[AtsFix]"
) -> dict[str, str]:
    """`semantic_verdicts` updated to reflect the gaps *fixes* close.

    A fix exists to close one named gap — the gap-filler is prompted to write a
    bullet FOR that gap, and accepting a speculative one is the user asserting
    it is true of them. Scoring the patched résumé against the pre-fix verdicts
    meant only a fix whose text lexically echoed the JD phrase could ever move
    the number: a naturally-worded bullet closing the same gap scored +0, and
    the UI hides a zero delta entirely.

    So the "+X%" was telling users that parroting the JD is the only thing that
    helps — the exact behaviour Agent 2 rule 4 and Agent 3 rule 3 spend
    paragraphs forbidding. Crediting the gap makes the estimate agree with the
    prompts instead of undermining them.

    Returns a new dict; the input is never mutated (callers reuse it across
    every fix in a list).
    """
    out = dict(semantic_verdicts)
    for fix in fixes:
        key = fix.gap.strip().lower()
        if key:
            out[key] = "matched"
    return out


def credited_fixes(content: dict, fixes: "list[AtsFix]") -> "list[AtsFix]":
    """Of *fixes*, the ones whose text actually reached *content*.

    apply_fixes silently skips a fix that would breach the skills cap or a
    role's bullet cap. verdicts_with_fixes used to credit the gap from the fix
    alone, so a discarded skill still closed its gap and the résumé scored for
    a keyword it did not contain. A gap is closed by text that is there.
    """
    skills = {str(s).strip().lower() for s in (content.get("skills") or [])}
    bullets = {
        str(b).strip().lower()
        for section in ("experience", "projects")
        for entry in (content.get(section) or [])
        for b in (entry.get("bullets") or [])
    }
    headline = str(content.get("headline") or "").strip().lower()

    out: list[AtsFix] = []
    for fix in fixes:
        text = fix.text.strip().lower()
        if fix.type == "skill" and text in skills:
            out.append(fix)
        elif fix.type == "bullet" and text in bullets:
            out.append(fix)
        elif fix.type == "headline" and text == headline:
            out.append(fix)
    return out


def _without_fix(content: dict, fix: "AtsFix") -> dict:
    """*content* with this one fix's text taken back out.

    Fixes are additive, so subtracting one from an already-merged résumé is
    exact — which is what lets a delta be measured against the user's real
    current selection rather than a fixed hypothetical.
    """
    out = deepcopy(content)
    text = fix.text.strip().lower()
    if fix.type == "skill":
        out["skills"] = [s for s in (out.get("skills") or []) if str(s).strip().lower() != text]
    elif fix.type == "headline":
        out["headline"] = None
    elif fix.type == "bullet":
        for section in ("experience", "projects"):
            for entry in out.get(section) or []:
                entry["bullets"] = [
                    b for b in (entry.get("bullets") or []) if str(b).strip().lower() != text
                ]
        # A point the person placed themselves can be in one of these lists.
        for section in ("achievements", "awards", "leadership", "volunteer"):
            if out.get(section):
                out[section] = [b for b in out[section] if str(b).strip().lower() != text]
    return out


def fix_deltas(
    merged: dict,
    jd_analysis,
    semantic_verdicts: dict[str, str],
    fixes: "list[AtsFix]",
    accepted: "list[AtsFix]",
    rationale: "dict[str, dict] | None" = None,
    accepted_bullet_ids: "list[str] | set[str]" = (),
) -> dict[str, float]:
    """What each fix is worth **given what is already selected**. Pure.

    For a fix that is on, the points removing it would cost; for one that is
    off, the points adding it would give. Both answer the question the user is
    actually asking of that control, and both are recomputed on every tick —
    a value measured once against a state the user has since left is how two
    fixes closing the same gap both promised the same points and only the
    first delivered.
    """
    accepted_ids = {f.id for f in accepted}

    def score_of(content: dict, applied: "list[AtsFix]") -> float:
        return evidence_score(content, jd_analysis, semantic_verdicts, rationale or {}, accepted_bullet_ids, applied)

    base = score_of(merged, accepted)
    out: dict[str, float] = {}
    for fix in fixes:
        if fix.id in accepted_ids:
            without = [f for f in accepted if f.id != fix.id]
            # Signed, like the rewrite badges: a fix can cost points (a
            # headline that matches the job title worse than the current one).
            out[fix.id] = round(base - score_of(_without_fix(merged, fix), without), 1)
        else:
            withit = accepted + [fix]
            out[fix.id] = round(score_of(apply_fix(merged, fix), withit) - base, 1)
    return out


_VERDICT_RANK = {"missing": 0, "partial": 1, "matched": 2}


def verdicts_with_rewrites(
    before: dict[str, str],
    after: dict[str, str],
    rationale: dict[str, dict],
    accepted_bullet_ids: "list[str] | set[str]",
) -> dict[str, str]:
    """Semantic verdicts for a review where only *accepted_bullet_ids* kept
    their rewrite. Pure.

    `before` scores the original résumé, `after` the fully tailored one. Each
    accepted rewrite earns the after-verdict for exactly the terms it targeted
    (its rationale's responsibility and keywords) — so ticking one moves the
    score by what it covers and unticking gives it back. Scoring the review
    against `before` alone froze the number: a rewrite's semantic credit
    never counted. A verdict is only ever upgraded, never lowered.
    """
    out = dict(before)
    for bid in accepted_bullet_ids:
        r = rationale.get(bid) or {}
        # "carried" (see with_carried_terms): JD terms the original bullet
        # matched word for word. A rewrite that keeps one's meaning in other
        # words earns the after-verdict for it; without this, rewording
        # "Oracle Fusion" to "the platform" scored as losing it outright.
        terms = [r.get("responsibility") or ""] + list(r.get("keywords") or []) + list(r.get("carried") or [])
        for term in terms:
            k = term.strip().lower()
            verdict = after.get(k)
            if k and verdict and _VERDICT_RANK.get(verdict, 0) > _VERDICT_RANK.get(out.get(k, "missing"), 0):
                out[k] = verdict
    return out


def _scored_terms(jd_analysis) -> list[str]:
    """The JD terms the score matches against résumé text: required tools,
    methodologies and phrases, and nice-to-haves."""
    return _dedupe_ci(
        jd_analysis.exact_technical_tools,
        jd_analysis.methodologies_and_frameworks,
        jd_analysis.ats_filter_phrases,
        jd_analysis.nice_to_have_skills,
        getattr(jd_analysis, "certifications", None) or [],
    )


def lost_jd_terms(original: str, rewritten: str, jd_analysis) -> list[str]:
    """JD terms *original* matches word for word that *rewritten* no longer
    does, by the same matcher the score uses. Pure.

    A rewrite that drops one can lower the score while looking like an
    improvement — the "adding a tailored point reduced my score" testers hit.
    """
    terms = _scored_terms(jd_analysis)
    if not terms or not (original or "").strip():
        return []
    had = {t.lower() for t in compute_delta(terms, original).matched}
    if not had:
        return []
    kept = {t.lower() for t in compute_delta(terms, rewritten or "").matched}
    return [t for t in terms if t.lower() in had and t.lower() not in kept]


def credited_terms(
    original_content: dict,
    jd_analysis,
    matched: "list[str]",
    before_verdicts: dict[str, str],
) -> set[str]:
    """Lowercased JD terms the score already credits the original résumé
    with: matched word for word, or found in other words by the semantic
    pass (matched or partial). Pure."""
    out = {t.strip().lower() for t in matched or [] if t and t.strip()}
    out |= {k for k, v in (before_verdicts or {}).items() if v in ("matched", "partial")}
    terms = _scored_terms(jd_analysis)
    if terms:
        out |= {t.lower() for t in compute_delta(terms, original_content).matched}
    return out


def new_jd_terms(rewritten: str, jd_analysis, credited: set[str]) -> list[str]:
    """Scored JD terms *rewritten* brings that the original résumé got no
    credit for, by the same matcher the score uses. Pure.

    This is what "adds a JD term" has to mean. A literal "the résumé never
    says this word" check called a rewrite of "automated deployment
    pipelines" into "CI/CD" an added term, though the score had already
    credited CI/CD from the original — so it sat under "Adds JD term" and
    moved the score by nothing.
    """
    terms = _scored_terms(jd_analysis)
    if not terms or not (rewritten or "").strip():
        return []
    return [t for t in compute_delta(terms, rewritten).matched if t.lower() not in credited]


def with_carried_terms(
    rationale: dict[str, dict],
    original_by_id: dict[str, str],
    jd_analysis,
) -> dict[str, dict]:
    """*rationale* with every rewritten bullet's "carried" terms — the JD
    terms its original text matched word for word. Pure; returns a copy.

    Every bullet in *original_by_id* gets an entry, even one the mapping plan
    gave no target terms: it is still a rewrite, and the score and its badge
    must still account for what it might drop. verdicts_with_rewrites credits
    a kept rewrite with the after-verdict for these, so a faithful paraphrase
    keeps the term's credit and only a real loss costs points.
    """
    terms = _scored_terms(jd_analysis)
    out = {bid: dict(r or {}) for bid, r in (rationale or {}).items()}
    for bid, original in (original_by_id or {}).items():
        entry = out.setdefault(bid, {"responsibility": "", "keywords": []})
        entry["carried"] = list(compute_delta(terms, original).matched) if terms and original else []
    return out


def estimate_fix_delta(
    content: dict,
    jd_analysis,
    semantic_verdicts: dict[str, str],
    base_score: int,
    fix: "AtsFix",
) -> int:
    """Points this one fix would add on its own, vs base_score. Pure.

    base_score must be the score WITHOUT this fix (computed from the unmodified
    verdicts), so the delta measures only what the fix adds.
    """
    after = score_content(
        apply_fix(content, fix),
        jd_analysis,
        verdicts_with_fixes(semantic_verdicts, [fix]),
    ).ats_score
    # Signed: a fix that lowers the score must say so, not read as ±0.
    return after - base_score


def fix_lowers_score(content: dict, jd_analysis, semantic_verdicts: dict[str, str], fix: "AtsFix") -> bool:
    """True when applying *fix* to *content* scores lower than without it,
    unrounded. Pure. A headline that drops a side term only the old one
    named is the usual case: it is offered, but must not start switched on."""
    base = score_content(content, jd_analysis, semantic_verdicts).exact
    after = score_content(
        apply_fix(content, fix), jd_analysis, verdicts_with_fixes(semantic_verdicts, [fix]),
    ).exact
    return after < base - 1e-9


# ── Evidence: every kept point moves the JD match score ─────────────────────
#
# Coverage alone (score_content) is a checklist: a JD item is matched or it
# isn't, so a second point covering an item already matched moved the score
# by nothing, and switching such a point off cost nothing either. In the
# review, every point the candidate keeps is also more evidence for the job
# items it targets, and earns credit for it on top of coverage:
#
#   score = coverage + Σ over kept points of
#           max(0.1, (100 - coverage) × _EVIDENCE_SHARE × point weight / total weight)
#
# A point's weight is the weight of the JD items it targets, as the score
# weighs them (required skill 1, nice-to-have and responsibility 0.5, the
# title 2, each times its importance). So a point aimed at what the job
# leans on adds more than one aimed at a side mention, every point adds at
# least 0.1 (switching any one off always lowers the score), the credit is
# sized to the gap coverage leaves (it cannot carry a résumé past 100), and
# the review shows the score to one decimal so the small steps are seen.

_EVIDENCE_SHARE = 0.25
_EVIDENCE_FLOOR_TENTHS = 1.0
_TITLE_KEY = "\x00title"


def _scored_items(jd_analysis) -> dict[str, tuple[str, str, float]]:
    """Each scored JD item by lowercased phrase (the job title under
    _TITLE_KEY): its wording, its rated importance (high / medium / low)
    and its weight in the score. Mirrors score_content and blend_scores."""
    importance = getattr(jd_analysis, "importance", None) or {}

    def level(term: str) -> str:
        v = importance.get(term.strip().lower())
        return v if v in _IMPORTANCE_WEIGHT else "medium"

    required = _dedupe_ci(
        jd_analysis.exact_technical_tools,
        jd_analysis.methodologies_and_frameworks,
        jd_analysis.ats_filter_phrases,
    )
    out: dict[str, tuple[str, str, float]] = {}
    for p in required:
        out[p.strip().lower()] = (p.strip(), level(p), 1.0 * _importance_weight(p, importance))
    for p in _dedupe_ci(jd_analysis.nice_to_have_skills):
        out.setdefault(p.strip().lower(), (p.strip(), level(p), _NICE_TO_HAVE_WEIGHT * _importance_weight(p, importance)))
    # Where any one will do they are one ask between them.
    certifications = _dedupe_ci(getattr(jd_analysis, "certifications", None) or [])
    each = 1 / len(certifications) if certifications and getattr(jd_analysis, "any_certification", True) else 1.0
    for c in certifications:
        out.setdefault(c.strip().lower(), (c.strip(), level(c), each * _certification_weight(c, importance)))
    for r in jd_analysis.core_responsibilities or []:
        if r and r.strip():
            out.setdefault(r.strip().lower(), (r.strip(), level(r), _RESPONSIBILITY_WEIGHT * _importance_weight(r, importance)))
    if any(t and t.strip() for t in (jd_analysis.target_job_titles or [])):
        out[_TITLE_KEY] = ("Job title", level("job title"), _TITLE_WEIGHT * _importance_weight("job title", importance))
    return out


def term_weights(jd_analysis) -> dict[str, float]:
    """Each scored JD item's weight in the score, by lowercased phrase; the
    job title under _TITLE_KEY."""
    return {k: w for k, (_, _, w) in _scored_items(jd_analysis).items()}


def _point_terms(rationale: dict[str, dict], bid: str) -> list[str]:
    """The lowercased JD items a rewrite targets, in its rationale's order:
    its responsibility, its keywords, then the terms its original carried."""
    r = (rationale or {}).get(bid) or {}
    out: list[str] = []
    for t in [r.get("responsibility") or ""] + list(r.get("keywords") or []) + list(r.get("carried") or []):
        k = str(t).strip().lower() if t else ""
        if k and k not in out:
            out.append(k)
    return out


def point_targets(
    jd_analysis,
    rationale: dict[str, dict],
    bullet_ids,
    fixes: "list[AtsFix]",
) -> dict[str, list[dict]]:
    """The scored JD items each point targets — what the review's cards show
    as chips, with each item's importance and weight. Rewrites by review id,
    AI fixes as "fix:<id>"; items the score doesn't weigh are left out."""
    items = _scored_items(jd_analysis)

    def chips(keys: list[str]) -> list[dict]:
        return [
            {"term": items[k][0], "key": k, "importance": items[k][1], "weight": items[k][2]}
            for k in keys if k in items
        ]

    out = {bid: chips(_point_terms(rationale, bid)) for bid in bullet_ids}
    for f in fixes:
        out[f"fix:{f.id}"] = chips([_TITLE_KEY if f.type == "headline" else f.gap.strip().lower()])
    return out


def point_weights(
    jd_analysis,
    rationale: dict[str, dict],
    bullet_ids: "list[str] | set[str]",
    fixes: "list[AtsFix]",
    covered: "set[str] | None" = None,
) -> dict[str, float]:
    """Each point's weight: the summed weight of the JD items it targets.
    Rewrites by review id, from their rationale (the responsibility, the
    keywords, and the terms the original carried); AI fixes as
    "fix:<id>", from their gap (the title, for a headline). A point that
    names no scored item still counts, at the lightest item's weight.

    With *covered* (lowercased items the résumé currently gets credit for,
    the title as _TITLE_KEY), only those count: a rewrite that dropped a
    keyword its original had is no evidence for it."""
    all_weights = term_weights(jd_analysis)
    weights = all_weights if covered is None else {k: w for k, w in all_weights.items() if k in covered}
    floor = min(all_weights.values(), default=0.25)
    out: dict[str, float] = {}
    for bid in bullet_ids:
        out[bid] = sum(weights.get(t, 0.0) for t in _point_terms(rationale, bid)) or floor
    for f in fixes:
        w = weights.get(_TITLE_KEY, 0.0) if f.type == "headline" else weights.get(f.gap.strip().lower(), 0.0)
        out[f"fix:{f.id}"] = w or floor
    return out


def with_evidence(scored: "JdScore", point_weight_values) -> float:
    """The JD match score to one decimal: coverage plus each kept point's
    evidence credit (see above). Worked in tenths so every point's floor is
    exactly one visible step."""
    total = scored.weight_total or 1.0
    gap = max(0.0, 100.0 - scored.exact)
    tenths = scored.exact * 10 + sum(
        max(_EVIDENCE_FLOOR_TENTHS, gap * _EVIDENCE_SHARE * w / total * 10) for w in point_weight_values
    )
    return min(1000, round(tenths)) / 10


def evidence_score(
    content: dict,
    jd_analysis,
    verdicts: dict[str, str],
    rationale: dict[str, dict],
    accepted_bullet_ids: "list[str] | set[str]",
    fixes: "list[AtsFix]",
) -> float:
    """The review's JD match score for *content*: *verdicts* (rewrites
    already credited) plus the fixes whose text landed, and every kept
    point's evidence."""
    credited = credited_fixes(content, fixes)
    final = verdicts_with_fixes(verdicts, credited)
    scored = score_content(content, jd_analysis, final)
    covered = {m.strip().lower() for m in scored.matched}
    covered |= {k.strip().lower() for k, v in final.items() if v in ("matched", "partial")}
    if scored.title_match in ("matched", "partial"):
        covered.add(_TITLE_KEY)
    weights = point_weights(jd_analysis, rationale, accepted_bullet_ids, credited, covered)
    return with_evidence(scored, weights.values())


def review_score(
    content: dict,
    jd_analysis,
    before: dict[str, str],
    after: dict[str, str],
    rationale: dict[str, dict],
    accepted_bullet_ids: "list[str] | set[str]",
    fixes: "list[AtsFix]",
) -> float:
    """The JD match score of the résumé exactly as the review screen
    currently shows it, to one decimal.

    One place that knows the whole stack — kept rewrites earn their terms,
    accepted fixes close their gaps, only fixes whose text actually landed
    are credited, and every kept point adds its evidence — so every number
    on that screen is measured the same way.
    """
    verdicts = verdicts_with_rewrites(before, after, rationale, accepted_bullet_ids)
    return evidence_score(content, jd_analysis, verdicts, rationale, accepted_bullet_ids, fixes)


def bullet_deltas(
    merged: dict,
    jd_analysis,
    before: dict[str, str],
    after: dict[str, str],
    rationale: dict[str, dict],
    accepted_bullet_ids: "list[str]",
    tailored_by_id: dict[str, str],
    original_by_id: dict[str, str],
    fixes: "list[AtsFix]",
) -> dict[str, float]:
    """What each rewritten bullet is worth **given what is already selected**,
    to one decimal.

    The pipeline measures this once, as a leave-one-out from the all-accepted
    state: what the rewrite adds when every other rewrite is also on. With the
    others off it covers terms nothing else does, so it is worth more than the
    badge claims — a bullet badged +38 moved the score +75.

    A bullet whose original text was not supplied is omitted rather than
    guessed at: an older client sends none, and a wrong number is worse than
    no number.
    """
    accepted = list(accepted_bullet_ids)
    accepted_set = set(accepted)
    base = review_score(merged, jd_analysis, before, after, rationale, accepted, fixes)

    out: dict[str, float] = {}
    for bid in rationale:
        original, tailored = original_by_id.get(bid), tailored_by_id.get(bid)
        if original is None or tailored is None:
            continue
        # Signed: a rewrite that drops a JD term the original had costs
        # points, and the badge must say so. Clamping at 0 badged such a
        # rewrite "±0" while the total fell — testers saw every kept point
        # at ±0 and the score down 4.
        if bid in accepted_set:
            variant = _replace_bullet(merged, bid, original)
            others = [b for b in accepted if b != bid]
            out[bid] = round(base - review_score(
                variant, jd_analysis, before, after, rationale, others, fixes), 1)
        else:
            variant = _replace_bullet(merged, bid, tailored)
            out[bid] = round(review_score(
                variant, jd_analysis, before, after, rationale, accepted + [bid], fixes) - base, 1)
    return out


_REVIEW_BULLET_ID = re.compile(r"^(exp|proj)(\d+)_b(\d+)$")
_REVIEW_SECTION = {"exp": "experience", "proj": "projects"}


def _replace_bullet(content: dict, bullet_id: str, text: str) -> dict:
    """A copy of *content* with one review-keyed bullet set to *text*."""
    m = _REVIEW_BULLET_ID.match(bullet_id)
    if not m:
        return content
    section = _REVIEW_SECTION[m.group(1)]
    entry_idx, bullet_idx = int(m.group(2)), int(m.group(3))
    entries = content.get(section) or []
    if entry_idx >= len(entries):
        return content
    bullets = entries[entry_idx].get("bullets") or []
    if bullet_idx >= len(bullets):
        return content
    out = deepcopy(content)
    out[section][entry_idx]["bullets"][bullet_idx] = text
    return out


def _title_parts(title: str) -> "tuple[str | None, frozenset[str]]":
    """Split a job title into (seniority_level, role_token_set).

    "Sr. Data Analyst II" → ("senior", {"data", "analyst"})
    "Product Manager"     → (None, {"product", "manager"})
    """
    tokens = [t for t in re.split(r"[^a-z0-9]+", title.lower()) if t]
    level: str | None = None
    role: list[str] = []
    for tok in tokens:
        if tok in _SENIORITY_WORDS:
            if level is None:
                level = _SENIORITY_ALIASES.get(tok, tok)
        elif tok not in _LEVEL_ORDINALS:
            role.append(tok)
    return level, frozenset(role)


def title_match_verdict(jd_titles: list[str], resume_titles: list[str]) -> str:
    """Best alignment between the role a JD is hiring for and the candidate's
    recent title(s): "matched" | "partial" | "missing".

    - "matched": every role word of a JD title appears in a resume title AND
      the seniority level agrees (or the JD states no level).
    - "partial": same role but a different seniority level, or ≥ ⌈2/3⌉ of the
      JD title's role words overlap.
    - "missing": neither, or an input is empty.
    """
    best = 0
    rank = {"missing": 0, "partial": 1, "matched": 2}

    parsed_resume = [_title_parts(t) for t in resume_titles if t and t.strip()]
    for jd_title in jd_titles:
        if not jd_title or not jd_title.strip():
            continue
        jd_level, jd_role = _title_parts(jd_title)
        if not jd_role:
            continue
        for rt_level, rt_role in parsed_resume:
            if not rt_role:
                continue
            level_ok = jd_level is None or jd_level == rt_level
            if jd_role <= rt_role:
                verdict = "matched" if level_ok else "partial"
            elif len(jd_role & rt_role) / len(jd_role) >= 2 / 3:
                verdict = "partial"
            else:
                verdict = "missing"
            best = max(best, rank[verdict])

    return {0: "missing", 1: "partial", 2: "matched"}[best]


_TITLE_RANK = {"missing": 0, "partial": 1, "matched": 2}


def _title_tokens(text: str) -> set[str]:
    return {t for t in re.split(r"[^a-z0-9]+", text.lower()) if t}


_HEADLINE_SPLIT = re.compile(r"\s*(?:\||•|·|—|–|\s-\s)\s*")
_SIDE_TERM_SPLIT = re.compile(r"\s*(?:,|&|/|\||•|·|;|\band\b)\s*", re.IGNORECASE)
_LEVEL_TOKENS = _SENIORITY_WORDS | _LEVEL_ORDINALS
_TERM_FILLER = {"a", "an", "and", "of", "for", "the", "in", "on", "with", "to"}


def _headline_parts(headline: str) -> tuple[str, list[str]]:
    """("Data Analyst | SQL, Python & Power BI") → ("Data Analyst",
    ["SQL", "Python", "Power BI"]): the role, then the side terms."""
    parts = _HEADLINE_SPLIT.split(headline.strip(), maxsplit=1)
    role = parts[0].strip()
    side = parts[1] if len(parts) > 1 else ""
    return role, [t.strip() for t in _SIDE_TERM_SPLIT.split(side) if t and t.strip()]


def _plain_words(text: str) -> list[str]:
    return re.sub(r"[^a-z0-9+#]+", " ", (text or "").lower()).split()


def _term_shown(term: str, shown: set[str]) -> bool:
    """Every word of a headline side term appears in the résumé: the word
    itself, or for words of five letters or more one sharing its first five
    ("Requirements Gathering" is shown by "gathered requirements")."""
    words = [w for w in _plain_words(term) if w not in _TERM_FILLER]
    if not words:
        return False
    stems = {w[:5] for w in shown if len(w) >= 5}
    return all(w in shown or (len(w) >= 5 and w[:5] in stems) for w in words)


def _levels(text: str) -> set[str]:
    return {_SENIORITY_ALIASES.get(t, t) for t in _title_tokens(text or "") if t in _LEVEL_TOKENS}


def honest_headline(new: str, *, level_from: str, evidence: str) -> str:
    """The gap filler's headline with what it may not claim taken out. The
    model was told both rules and broke them in live runs ("Senior Java
    Developer | …, Docker" for a mid-level Java résumé with no Docker), so
    code enforces them:
      - a level word or number (Senior, Lead, II) the candidate's own
        `level_from` (their headline, else their latest job title) lacks;
      - a side term `evidence` (the résumé as written, old headline
        included) doesn't show.
    "" when no role is left."""
    role, side = _headline_parts(new or "")
    allowed = _levels(level_from)
    kept = [w for w in role.split() if _levels(w) <= allowed]
    role = " ".join(kept).strip(" ,-|")
    if not (_title_tokens(role) - _LEVEL_TOKENS):
        return ""
    shown = set(_plain_words(evidence))
    terms: list[str] = []
    for term in side:
        if _term_shown(term, shown) and term.lower() not in {t.lower() for t in terms}:
            terms.append(term)
    return f"{role} | {', '.join(terms)}" if terms else role


# Role words that name the same job: a "Java Developer" is a "Java Engineer".
# Kept to this one family on purpose — "Data Analyst" / "Data Engineer" is
# another job, and any wider list would start calling those the same.
_SAME_JOB_WORDS = frozenset({"developer", "engineer", "programmer"})


def same_role_by_wording(old: str, new: str) -> bool:
    """True when `new`'s role part is `old`'s with nothing but a
    Developer / Engineer / Programmer swap (level words aside), so it names
    the candidate's own job. The gap filler judged "Java Developer" against
    a "Lead Java Engineer" post a different role — the Lead made it look like
    one — and left an honest "Java Engineer | …" switched off."""
    old_words = _title_tokens(_headline_parts(old or "")[0]) - _LEVEL_TOKENS
    new_words = _title_tokens(_headline_parts(new or "")[0]) - _LEVEL_TOKENS
    if not old_words or not new_words:
        return False
    removed, added = old_words - new_words, new_words - old_words
    if not removed and not added:
        return True
    return (
        bool(old_words & new_words)
        and len(removed) == 1 and len(added) == 1
        and (removed | added) <= _SAME_JOB_WORDS
    )


def headline_rewrite_ok(old: str, new: str, jd_titles: list[str], evidence: str) -> bool:
    """True when `new` is the candidate's own headline rewritten for the job
    without claiming anything new — its role words in the job's wording (the
    same job under another name) and its side terms kept or refined from what
    the résumé shows — so the review may start it switched on, like a
    reworded point.

    The gap filler judges "same role"; this checks what can be checked:
      - the seniority stays the candidate's: the level word is unchanged and
        no level word or ordinal is added ("Software Developer" never becomes
        "Senior Software Engineer" because the job says Senior);
      - every word the role part adds comes from a target job title;
      - the role part matches a job title at least as well as before;
      - every side term is in the old headline or in `evidence` (the résumé
        as written, before tailoring).
    """
    old, new = (old or "").strip(), (new or "").strip()
    titles = [t for t in jd_titles if t and t.strip()]
    if not old or not new or not titles or old.lower() == new.lower():
        return False
    if _title_parts(old)[0] != _title_parts(new)[0]:
        return False
    if (_title_tokens(new) - _title_tokens(old)) & _LEVEL_TOKENS:
        return False
    old_role, _ = _headline_parts(old)
    new_role, side = _headline_parts(new)
    if not new_role:
        return False
    if not (_title_tokens(new_role) - _title_tokens(old_role)) <= set().union(
        *(_title_tokens(t) for t in titles)
    ):
        return False
    if _TITLE_RANK[title_match_verdict(titles, [new_role])] < _TITLE_RANK[
        title_match_verdict(titles, [old_role])
    ]:
        return False
    shown = set(_plain_words(old + " " + (evidence or "")))
    return all(_term_shown(term, shown) for term in side)


def default_importance(
    term: str,
    *,
    titles: list[str],
    hard_tools: list[str],
    mediums: list[str],
    nice: list[str],
) -> str:
    """Bucket-based importance for a JD term when Agent 1 didn't rate it
    (old cache, or an item it missed). See the spec's fallback table."""
    t = term.strip().lower()
    if t == "job title" or any(t == x.strip().lower() for x in titles):
        return "high"
    if any(t == x.strip().lower() for x in hard_tools):
        return "high"
    if any(t == x.strip().lower() for x in nice):
        return "low"
    if any(t == x.strip().lower() for x in mediums):
        return "medium"
    return "medium"


def compute_delta(jd_skills: list[str], resume: "str | dict") -> DeltaResult:
    """Compute which JD skills are present or missing in the resume.

    Args:
        jd_skills: Skills/keywords extracted from the job description.
        resume:    Either a resume_content dict (preferred — enables smarter
                   matching) or a pre-built plain-text string (legacy path,
                   still accepted for backwards compatibility with tests).

    Returns:
        DeltaResult with matched, missing, and an integer ats_score 0-100.

    Score formula:
        ats_score = round(matched / total × 100)

    All three matching passes (exact-skills, exact-fulltext, majority-token)
    use case-insensitive, no-adjacent-alphanum patterns to avoid both
    false positives (e.g. "Java" ⊄ "JavaScript") and false negatives
    on symbols (e.g. "C++" and "C#" both work correctly).
    """
    if isinstance(resume, dict):
        full_text, skills_text = build_resume_text(resume)
    else:
        # Legacy string path — treat the string as full_text, no skills list
        full_text = resume
        skills_text = ""

    matched: list[str] = []
    missing: list[str] = []

    for skill in jd_skills:
        if _skill_matches(skill, full_text, skills_text):
            matched.append(skill)
        else:
            missing.append(skill)

    total = len(jd_skills)
    score = round((len(matched) / total) * 100) if total > 0 else 0
    return DeltaResult(matched=matched, missing=missing, ats_score=score)
