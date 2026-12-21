"""A job's reading, sorted: skills, keywords and certifications each in their
own list, and nothing in them that isn't a requirement.

Applied to every reading before it is scored or shown (with_requirements), so
a job read before the parse was asked for this comes out sorted too. Free:
fixed rules, no model.
"""
from __future__ import annotations

import re

from app.services.certification_names import is_certification, is_known_skill

TERM_LISTS = ("exact_technical_tools", "methodologies_and_frameworks", "ats_filter_phrases", "nice_to_have_skills")

# Wording of a posting that names nothing a person can have done. Short on
# purpose, and only what is empty in any trade: "supply chain visibility",
# "centralized procurement", "practical nursing" and "usability" are subjects.
_EMPTY = re.compile(
    r"^(?:existing|suitable|overall|relevant|various|measurable)\s+\w+$|"
    r"^(?:practical usability|centrali[sz]ed visibility|ease of (?:use|adoption))$|"
    r"^(?:improved?|strengthen(?:ed)?)\s|"
    r"^operational (?:gaps|issues|challenges)$|^suspicious activit(?:y|ies)$|^security (?:posture|findings)$|"
    r"^(?:security |technical )?(?:checklists?|reports?|processes|utilities|solutions|improvements?)$|"
    r"^(?:assessment utilities|automation tools|technical controls|revalidation)$", re.I)
_STANDARD = re.compile(r"^(?:iso|iec|nist|soc ?[123]|pci|hipaa|gdpr|cis|nabh|gaap|ifrs)\b", re.I)
_EITHER = re.compile(
    r"\b(?:or|such as|like|e\.?g|for example|equivalent|similar|any|one of|at least one|preferred|a plus|desirable|etc)\b|/", re.I)
_SENTENCE = re.compile(r"[\n;•]|\.\s")


# The posting's wording around a subject, only where taking it off can't cut
# into a name: "Basic Life Support", "SOLID principles", "good clinical
# practice", "product knowledge" and "user experience" stay whole.
_BEFORE = re.compile(
    r"^(?:(?:basic|strong|solid|good|sound|working)\s+)?(?:knowledge|understanding) of\s+(?=\w)|"
    r"^(?:familiarity|experience) (?:with|in)\s+(?=\w)", re.I)
# "CERT-In requirements", "ISO 27001 requirements"; not "business requirements".
_NAMED_REQUIREMENTS = re.compile(r"^(?=\S*[A-Z]\S*[A-Z])(.+?)\s+requirements$")
# Two words or more must be left: "product design experience".
_AFTER = re.compile(
    r"^(\S+\s.*?)(?<!user)(?<!customer)(?<!client)(?<!employee)(?<!candidate)(?<!developer)(?<!guest)(?<!patient)"
    r"(?<!digital)(?<!brand)(?<!shopping)(?<!learning)\s+(?:experience|concepts)$", re.I)


def _plain(term: str) -> str:
    term = _BEFORE.sub("", term.strip())
    for around in (_NAMED_REQUIREMENTS, _AFTER):
        term = around.sub(r"\1", term)
    return term


def plain_names(reading: dict) -> dict:
    """A fresh reading with each term named as the subject alone: "CERT-In",
    not "CERT-In requirements". Only as it is first read: the verdicts and
    ratings kept with a stored one are keyed by its names."""
    out = {**reading, "importance": dict(reading.get("importance") or {})}
    for name in TERM_LISTS:
        terms = []
        for term in reading.get(name) or []:
            plain = _plain(str(term)) or term
            if plain != term and (level := out["importance"].get(str(term).strip().lower())):
                out["importance"].setdefault(plain.lower(), level)
            terms.append(plain)
        out[name] = terms
    return out


def _any_one(certifications: list[str], post: str) -> bool:
    """Whether holding one of them meets the ask: the post names them as
    alternatives ("Security+, CEH or equivalent"), not one by one or joined
    by "and" ("BLS and ACLS mandatory")."""
    if len(certifications) < 2:
        return True
    # The post may write SC200 where the reading says SC-200.
    keys = [k for c in certifications if (k := _flat(c))]
    together = False
    before = ""
    for sentence in filter(None, (s.strip() for s in _SENTENCE.split(post))):
        named = sum(1 for k in keys if k in _flat(sentence))
        if named and _EITHER.search(sentence):
            return True
        if named >= 2:
            together = True
            if not re.search(r"\band\b|&", sentence, re.I):
                return True
        # One to a line, under "Certifications such as:".
        if named and before and _EITHER.search(before) and re.search(r"certif", before, re.I):
            return True
        if not named:
            before = sentence
    return not together and not post.strip()


def _flat(text: str) -> str:
    return re.sub(r"[^a-z0-9+]", "", text.lower())


def sorted_terms(reading: dict, post: str) -> dict:
    """The fields of *reading* (Agent 1's lists) that sorting changes, for
    the job whose text is *post*. Doing it again changes nothing."""
    out: dict[str, list[str]] = {name: [] for name in TERM_LISTS}
    certifications: list[str] = []

    def certify(term: str) -> None:
        if term.strip().lower() not in {c.strip().lower() for c in certifications}:
            certifications.append(term)

    for name in TERM_LISTS:
        for term in reading.get(name) or []:
            if is_certification(term, post):
                certify(term)
            elif name == "exact_technical_tools" or not _EMPTY.search(" ".join(str(term).split())):
                out[name].append(term)
    for term in reading.get("certifications") or []:
        if not is_certification(term, post) and _STANDARD.search(term):
            out["methodologies_and_frameworks"].append(term)
        elif not is_certification(term, post) and is_known_skill(term):
            out["nice_to_have_skills"].append(term)
        elif term.strip():
            certify(term)
    return {**out, "certifications": certifications, "any_certification": _any_one(certifications, post)}
