"""When two skills on a résumé are the same skill (the user, 2026-12-08:
skills held repeats and the same skill in other wording).

The same skill: case ("jQuery" / "JQuery"), spacing and punctuation
("Problem-Solving" / "Problem Solving", "Node.js" / "NodeJS", "CI/CD" /
"CI CD"), "&" for "and", a trailing "Skills" ("Communication Skills"), "MS"
for "Microsoft", and the aliases in skill_names.json ("JS" / "JavaScript").

Not the same: one skill named inside another ("SQL" / "Spark SQL", "Azure" /
"Azure DevOps", "Malware Analysis" / "Static Malware Analysis") - those are
distinct claims, and nothing here guesses at them.

Applied on save and on render, so a résumé saved before this prints clean
without its stored copy being touched.
"""
from __future__ import annotations

import functools
import json
import re
import unicodedata
from pathlib import Path

# "& Outlook": a fragment of "Word, Excel & Outlook" split at the comma.
_LEADING_JOINER = re.compile(r"^[\s&/+,|·\-–—]+")
# Aliases in skill_names.json that are autocomplete hints, not the same
# skill: a broader or narrower one ("Lean Six Sigma" is not "Six Sigma",
# "Unix" not "Linux"), or one of two ("Algorithms" in "Data Structures and
# Algorithms"). Merging on these would drop a real claim.
_NOT_THE_SAME = {
    "shell", "shell scripting", "redux toolkit", "next", "asp.net core", ".net core", "firestore",
    "unix", "data structures", "algorithms", "pyspark", "tableau desktop", "oracle fusion",
    "reconciliation", "reconciliations", "reconciling", "lean six sigma", "hiring", "infosec",
    "networking", "cisco", "app development",
}
# "Site Reliability Engineering (SRE)": the bracket holds the name's own
# short form, read as another name for it.
_SHORT_FORM = re.compile(r"^[A-Za-z][A-Za-z0-9/&+.\-]{1,7}$")
_TRAILING_BRACKET = re.compile(r"\s*\(([^()]*)\)\s*$")
_MS_PRODUCTS = {"excel", "word", "powerpoint", "outlook", "office", "teams", "access", "visio", "project", "azure", "sharepoint"}


def _words(name: str) -> list[str]:
    text = unicodedata.normalize("NFKD", name.lower())
    text = "".join(c for c in text if not unicodedata.combining(c))
    text = text.replace("&", " and ")
    # Letters, digits, + and # make a name (C++, C#); the rest only separate.
    return re.findall(r"[a-z0-9+#]+", text)


def _raw_key(name: str) -> str:
    # "Python (Basic)" and "Python" are one skill, as the parser has them.
    base = _TRAILING_BRACKET.sub("", name)
    words = _words(base) or _words(name)
    if len(words) > 1 and words[-1] in {"skill", "skills"}:
        words = words[:-1]
    if words and words[0] == "ms":
        words[0] = "microsoft"
    # "Microsoft Excel" is Excel; "Microsoft SQL Server" stays itself.
    if len(words) == 2 and words[0] == "microsoft" and words[1] in _MS_PRODUCTS:
        words = words[1:]
    return "".join(words)


@functools.cache
def _aliases() -> dict[str, str]:
    """Key of an alias → key of its name ("js" → "javascript")."""
    data = json.loads(Path(__file__).with_name("skill_names.json").read_text(encoding="utf-8"))
    out: dict[str, str] = {}
    for entry in data["names"]:
        if isinstance(entry, list):
            name = _raw_key(entry[0])
            for alias in entry[1:]:
                if alias in _NOT_THE_SAME:
                    continue
                out.setdefault(_raw_key(alias), name)
    return out


@functools.cache
def _canonical_names() -> dict[str, str]:
    """Key → the name's own spelling, for the names skill_names.json holds."""
    data = json.loads(Path(__file__).with_name("skill_names.json").read_text(encoding="utf-8"))
    out: dict[str, str] = {}
    for entry in data["names"]:
        name = entry if isinstance(entry, str) else entry[0]
        out.setdefault(_raw_key(name), name)
    return out


def skill_key(name: str) -> str:
    """What two names of the same skill share."""
    key = _raw_key(name)
    return _aliases().get(key, key)


def _pieces(item: str) -> list[str]:
    """An entry as the skills it holds: a whole list saved as one entry
    ("Microsoft Sentinel, Microsoft Defender, KQL, SIEM, ...") is split at its
    commas; a stray leading "&" is dropped."""
    item = " ".join(item.split())
    parts = [p for p in item.split(",")] if item.count(",") >= 2 else [item]
    out = []
    for p in parts:
        p = _LEADING_JOINER.sub("", p).strip().rstrip(".").strip()
        if p:
            out.append(p)
    return out


def unique_skills(skills: list) -> list:
    """*skills* with each skill once, in first-seen order. Of two spellings,
    the known name's own wins over a case or punctuation slip ("jQuery" over
    "JQuery"); otherwise the first."""
    names = [n for item in skills if isinstance(item, str) for n in _pieces(item)]
    # This list's own short forms: "SRE" when it also has "Site Reliability
    # Engineering (SRE)".
    local: dict[str, str] = {}
    for n in names:
        m = _TRAILING_BRACKET.search(n)
        if m and _SHORT_FORM.match(m[1].strip()) and any(c.isupper() for c in m[1]):
            local.setdefault(skill_key(m[1]), skill_key(n))
    out: list = []
    at: dict[str, int] = {}
    for item in skills:
        if not isinstance(item, str):
            out.append(item)
            continue
        for name in _pieces(item):
            key = skill_key(name)
            key = local.get(key, key)
            if not key:
                continue
            if key in at:
                # Only over a case or punctuation slip ("JQuery"), never over
                # other words: "Python (Basic)" keeps its "(Basic)".
                if name == _canonical_names().get(key) and _words(out[at[key]]) == _words(name):
                    out[at[key]] = name
                continue
            at[key] = len(out)
            out.append(name)
    return out


def tidy_skills(content: dict) -> dict:
    """*content* with its skills once each, and its skill groups naming them
    as the list now spells them. The same dict when nothing changes."""
    if not isinstance(content, dict) or not isinstance(content.get("skills"), list):
        return content
    skills = unique_skills(content["skills"])
    groups = content.get("skill_groups")
    new_groups = groups
    if isinstance(groups, list):
        spelled = {skill_key(s): s for s in skills if isinstance(s, str)}
        new_groups = []
        for g in groups:
            if not isinstance(g, dict) or not isinstance(g.get("skills"), list):
                new_groups.append(g)
                continue
            members = []
            for s in unique_skills(g["skills"]):
                members.append(spelled.get(skill_key(s), s) if isinstance(s, str) else s)
            new_groups.append({**g, "skills": members})
    if skills == content["skills"] and new_groups == groups:
        return content
    out = {**content, "skills": skills}
    if isinstance(groups, list):
        out["skill_groups"] = new_groups
    return out
