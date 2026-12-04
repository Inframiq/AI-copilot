"""How a skill offered in the tailoring review is written (the user,
2026-12-05): four words at most, and each word capitalised — "Data
Analysis", not "data analysis" — with acronyms and product names in their
own spelling (SQL, AWS, JavaScript, iOS, Power BI).

The offers come from the JD's own phrasing (missing skills, often lowercase
or shouted) and from the mapper's plausible list, so this is applied in code
to both, not left to a prompt. Casing never changes a match: the ATS check
compares case-insensitively.
"""
from __future__ import annotations

import functools
import json
import re
from pathlib import Path

MAX_SKILL_WORDS = 4

# Symbols between two names ("CI & CD", "UI / UX") aren't words; "and" is.
_SYMBOL_ONLY = re.compile(r"^[&/+|\-–—·,]+$")
# Kept lowercase inside a name ("Data Analysis and Reporting").
_MINOR = {"and", "or", "of", "for", "in", "on", "with", "to", "the", "a", "an", "as", "at", "by", "via"}
# Spellings skill_names.json doesn't carry, that JD phrasing often writes
# lowercase. Only words whose spelling isn't plain capitalisation.
_EXTRA = (
    "AI ML NLP LLM LLMs AWS GCP API APIs UI UX KPI KPIs OKR OKRs CRM ERP SEO SEM SaaS B2B B2C QA "
    "IT HR BI MIS SDLC UAT GST TDS PMP BFSI HRMS RPA SLA SLAs ITIL SOX IFRS GAAP CI CD MS iOS"
).split()


@functools.cache
def _spellings() -> dict[str, str]:
    """Lowercase word → its own spelling, for words written another way than
    plain capitalisation: from the app's skill names, then _EXTRA."""
    names = json.loads(Path(__file__).with_name("skill_names.json").read_text(encoding="utf-8"))["names"]
    out: dict[str, str] = {}
    for entry in names:
        name = entry if isinstance(entry, str) else entry[0]
        for word in name.split():
            word = word.strip("()")
            # Only a word with a capital past its first letter: "SQL",
            # "jQuery", "PL/SQL". Not "as" or "back-end", which plain rules
            # already write the same way.
            if any(c.isupper() for c in word[1:]) or (word[:1].islower() and any(c.isupper() for c in word)):
                out.setdefault(word.lower(), word)
    for word in _EXTRA:
        out[word.lower()] = word
    return out


def _word_count(name: str) -> int:
    return sum(1 for w in name.split() if not _SYMBOL_ONLY.match(w))


def _tidy_word(word: str, first: bool, shouted: bool) -> str:
    lead = re.match(r"^\W*", word).group()
    tail = re.search(r"\W*$", word[len(lead):]).group()
    core = word[len(lead):len(word) - len(tail)] if tail else word[len(lead):]
    if not core:
        return word
    known = _spellings().get(core.lower())
    if known:
        return lead + known + tail
    # A capital past the first letter is a name's own spelling (JavaScript,
    # SQL) — unless the whole phrase is shouted ("PROJECT MANAGEMENT").
    if not shouted and any(c.isupper() for c in core[1:]):
        return word
    if not first and core.lower() in _MINOR:
        return lead + core.lower() + tail
    return lead + core[:1].upper() + core[1:].lower() + tail


def tidy_skill_name(name: str) -> str:
    """*name* with each word capitalised and known spellings restored."""
    words = name.split()
    letters = [c for c in name if c.isalpha()]
    # Shouted: all capitals, and a word too long to be an acronym.
    shouted = bool(letters) and all(c.isupper() for c in letters) and any(
        len(w) > 4 and w.lower() not in _spellings() for w in words
    )
    out = []
    for i, word in enumerate(words):
        first = not any(not _SYMBOL_ONLY.match(w) for w in words[:i])
        # Hyphenated: "e-commerce" → "E-commerce", "back-end" → "Back-end".
        out.append(_tidy_word(word, first, shouted))
    return " ".join(out)


def suggested_skill(name: str) -> str | None:
    """The skill as the review offers it, or None when it runs past
    MAX_SKILL_WORDS — a phrase that long reads as a sentence, not a skill."""
    name = " ".join(str(name).split())
    if not name or _word_count(name) > MAX_SKILL_WORDS:
        return None
    return tidy_skill_name(name)
