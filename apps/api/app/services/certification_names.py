"""Which of a job post's terms are certifications, not skills.

A post's "certifications such as Security+, CEH, SC-200" reaches the app in
the same lists as its tools, so each was shown as a skill and, when the
résumé lacked it, offered as one to add: a click from claiming a credential
the person never earned. A certification is shown apart, still counts in the
match, and is never offered or written into a point.

Read in code, from the term and the post's own text: free, and the same post
always reads the same. A name that is also a skill or a standard people work
with (ITIL, PRINCE2, Six Sigma, ISO 27001, Google Analytics) stays a skill.
"""
from __future__ import annotations

import functools
import json
import re
from collections.abc import Iterable
from pathlib import Path

# Short names that mean only the certification.
_NAMES = frozenset("""
    a+ network+ security+ cysa+ pentest+ casp+ linux+ server+ cloud+ data+ project+ itf+ securityx
    ceh cehpractical chfi cpent ecsa cissp cism crisc cgeit ccsp sscp csslp ccsk ccak
    oscp oscp+ osce oswe osep oswp osed osda osth oswa ejpt ejptv2 ecppt ecpptv2 ewpt ewptx ecir ecthp pnpt btl1 btl2 cpts crtp crte crto
    gsec gcih gcia gpen gwapt gcfa gcfe grem gmon gcti gicsp
    ccna ccnp ccie ccda ccdp jncia jncis jncip rhcsa rhce rhca lpic lpic1 lpic2 lpic3 cka ckad cks kcna
    cipp cippe cippus cipm cipt
    pmp capm pmiacp pmipba pgmp cbap ecba ccba cspo pspo ocpjp ocajp mcsa mcse mcsd
    acca cima shrmcp shrmscp sphr gphr aphr cpim cisi
""".split())
# Short names that also mean something else (CPA: cost per acquisition; CSM:
# customer success manager; CISA: the US agency): the post has to say so.
_AMBIGUOUS = frozenset("cpa csm cma psm phr cisa cfa frm cscp cdl aca ca cia cfe cams".split())

_VENDOR = re.compile(
    r"^(?:comptia|microsoft(?: certified:?)?|azure|aws|cisco|ec[- ]council|offsec|offensive security|isaca|\(?isc\)?(?:2|²)|"
    r"pmi|ine|elearnsecurity|giac|sans|red hat|juniper|oracle|google(?: cloud)?)\s+", re.I)
_EXAM_CODE = re.compile(
    r"^(?:(?:sc|az|dp|ai|pl|ms|mb|md|mo|ab|gh)-?\d{3}|(?:sy0|cs0|n10|pt0|cv0|xk0|sk0)-?\d{3}|"
    r"(?:clf|saa|sap|dva|soa|dop|scs|mls|mla|dea|ans|aif)-c\d{2}|1z0-?\d{3,4}|(?:200|300|350)-\d{3})$", re.I)
_BRACKET = re.compile(r"^(.*?)\s*\(([^()]+)\)\s*$")
_CERTIFIED = re.compile(r"\bcertified\b", re.I)
_CERTIFICATION = re.compile(r"\b(?:certifications?|certificates?|nanodegree)$", re.I)
# What is certified here is a thing, a system or a connection, not a person:
# "SSL certificates", "ISO 9001 certified", "product certification".
_NOT_A_PERSONS = re.compile(
    r"\b(?:ssl|tls|digital|x\.?509|pki|client|server|root|wildcard|iso|iec|soc|ce|ul|fda|hipaa|pci|product|device|hardware|"
    r"equipment|aircraft|vendor|supplier|organic|building|halal|export)(?:[ /-]?[\w.-]*\d[\w.-]*)?\s+certifi(?:ed|cat\w+)\b", re.I)
_TITLES = re.compile(
    r"\b(?:green|black|yellow) belt\b|\blead (?:auditor|implementer)\b|^(?:itil|prince2)\b.*\b(?:foundation|practitioner|expert)\b|"
    r"^chartered (?:accountant|financial analyst|engineer|marketer)\b|\bprofessional scrum (?:master|product owner)\b|\bsafe agilist\b|"
    r"\bmicrosoft office specialist\b|^(?:ielts|toefl|jlpt|delf|dalf|goethe[- ]zertifikat)\b", re.I)
_LEVEL = re.compile(r"\s+(?:i{1,3}|[1-3]|associate|professional|exam)$", re.I)
_QUALIFIED = r"(?:certif\w+|qualified|qualification|designation|credential\w*|charter\w*|licen[cs]\w+)"

# "certifications such as X, Y or Z", "Certifications: X, Y", "certified in"
# is not one: what follows it is a subject.
_LIST_OPENS = re.compile(
    r"\bcertifi(?:cations?|cates?)\b(?:[^.\n;:()]{0,40}?(?:\bsuch as\b|\blike\b|\bincluding\b|\bfor example\b|\be\.?g\.?,?)|"
    r"[^.\n;:()]{0,25}?[:(])\s*[:(]?\s*", re.I)
_LIST_ENDS = re.compile(r"[\n;)]|\.(?:\s|$)")
_BETWEEN = re.compile(r"\s*(?:,|/|\||•)\s*(?:(?:and|or)\s+)?|\s+(?:and/or|and|or)\s+", re.I)
_MAX_LISTS = 10     # a post has one or two; the text is a stranger's


def _key(name: str) -> str:
    """SC-200, SC200 and sc 200 are one name; the + is part of it."""
    return re.sub(r"[^a-z0-9+]", "", name.lower())


@functools.cache
def _known_skills() -> frozenset[str]:
    names = json.loads(Path(__file__).with_name("skill_names.json").read_text(encoding="utf-8"))["names"]
    return frozenset(_key(n) for entry in names for n in ([entry] if isinstance(entry, str) else entry))


def is_known_skill(name: str) -> bool:
    """Whether the app's skill list has *name*, in any spelling."""
    return _key(name) in _known_skills()


@functools.lru_cache(maxsize=256)
def _listed(post: str) -> frozenset[str]:
    """The names the post lists as certifications. A skill the app knows is
    left out: "certifications such as AWS" is about AWS."""
    out: set[str] = set()
    for n, opens in enumerate(_LIST_OPENS.finditer(post)):
        if n == _MAX_LISTS:
            break
        rest = post[opens.end():opens.end() + 400]
        end = _LIST_ENDS.search(rest)
        for item in _BETWEEN.split(rest[:end.start()] if end else rest):
            if 0 < len(item.split()) <= 6:
                out.add(_key(item))
    return frozenset(out - _known_skills() - {""})


def _by_name(name: str) -> bool:
    name = " ".join(name.split()).strip(" .,;:")
    if not name:
        return False
    if _CERTIFIED.search(name) or _CERTIFICATION.search(name):
        return not _NOT_A_PERSONS.search(name)
    if _TITLES.search(name):
        return True
    bare = _LEVEL.sub("", _VENDOR.sub("", name))
    if _key(bare) in _NAMES or _EXAM_CODE.match(bare.replace(" ", "-")):
        return True
    bracket = _BRACKET.match(name)  # "Ethical Hacker (CEH)"
    return bool(bracket) and _by_name(bracket.group(2))


def is_certification(term: str, post: str = "", named: "Iterable[str]" = ()) -> bool:
    """Whether *term* of a job post is a certification. With the *post*'s
    text, one it lists as such is recognised without being known here; so
    is one the job's reading *named*."""
    if not isinstance(term, str) or not term.strip():
        return False
    if _by_name(term) or _key(term) in {_key(n) for n in named}:
        return True
    if not post:
        return False
    key = _key(term)
    if key in _AMBIGUOUS:
        word = rf"(?<![A-Za-z0-9]){re.escape(term.strip())}(?![A-Za-z0-9])"
        return key in _listed(post) or bool(re.search(
            rf"{word}[^.\n]{{0,40}}\b{_QUALIFIED}|\b{_QUALIFIED}[^.\n]{{0,40}}{word}|{word} (?:is )?(?:required|preferred)\b",
            post, re.I))
    return key in _listed(post)


def certifications_among(terms, post: str = "", named: "Iterable[str]" = ()) -> list[str]:
    """Those of *terms* that are certifications, in order."""
    return [t for t in terms or [] if is_certification(t, post, named)]


def without_certifications(terms, post: str = "", named: "Iterable[str]" = ()) -> list[str]:
    """*terms* with the certifications left out, in order."""
    return [t for t in terms or [] if not is_certification(t, post, named)]
