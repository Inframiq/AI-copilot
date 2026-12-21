"""Checks on what the model read, against the page it was read from.

Each one takes the résumé's printed layout and the read, and changes only
what the page itself settles: a role the page never says is still held isn't
"Present", a college's city isn't the person's address, a percentage keeps
its sign, a summary or a project's name the model left out comes back.
"""
import functools
import json
import re
from pathlib import Path

from app.services.plain_text import plain_text
from app.services.resume_layout import (
    DATE_RANGE, LABELLED, LIST_MARK, STILL_HELD, YEAR, Entry, Layout, bigrams, heading_name, padded,
    is_section_name, squash, strings_of,
)

_PROJECTS_SECTION = re.compile(
    r"^((academic|personal|key|major|professional|client|selected|notable|relevant|college|mini|main|other) )*"
    r"projects?( details| summary)?$", re.I)


# ── Jobs that are projects ──────────────────────────────────────────────────

def jobs_made_of_projects(layout: Layout, data: dict) -> bool:
    """A job with no dates, its points printed in the Projects section, isn't
    a job: "Role: Security Analyst" under "Project 1: Web Store…" came
    back as a job at a company named "Web Store". Its points go to the
    project they were printed under. Whether any did."""
    projects = [e for e in layout.entries if e.kind in ("project", "job_project") and e.header is not None]
    moved = False
    for entry in [e for e in layout.entries if e.kind == "job"]:
        job = entry.data
        if job.get("start") or job.get("end") or job.get("projects") or not entry.lines:
            continue
        inside = [i for i in entry.lines if _PROJECTS_SECTION.match(layout.section_at(i)[0])]
        if len(inside) < 0.8 * len(entry.lines):
            continue
        above = [p for p in projects if p.header <= entry.lines[0]]
        if not above:
            continue
        home = max(above, key=lambda p: p.header)
        text = {p.line: p.text for p in layout.points if p.entry is entry}
        layout.insert(home, [(i, plain_text(" ".join(text[i].split()))) for i in entry.lines])
        data["experience"] = [j for j in data["experience"] if j is not job]
        moved = True
    return moved


# ── Dates ───────────────────────────────────────────────────────────────────

def _entry_lines(layout: Layout, entry: Entry) -> list[str]:
    """The lines that print an entry's title, company and dates: its header,
    the line above it (a title over its company) and the few below, as far
    as its first point or the next entry."""
    if entry.header is None:
        return []
    h = entry.header
    stop = min([h + 4] + [i for i in entry.lines if i > h]
               + [e.header for e in layout.entries if e.header is not None and e.header > h])
    start = h
    if h and layout.lines[h - 1] and not layout.belongs_to_another(h - 1, entry) and not is_section_name(layout.lines[h - 1]):
        start = h - 1
    return layout.lines[start:max(stop, h + 1)]


def fix_dates(layout: Layout) -> None:
    """An end date the page doesn't print is not "Present".

    A single date ("December (2024)", a project's "| 2021") is both its start
    and its end: left open, every page shows the role as still held today.
    "Present" stays wherever the page says it, or leaves the date open
    ("Since 2022", "2022 –")."""
    for entry in layout.entries:
        item = entry.data
        start, end = item.get("start"), item.get("end")
        if not isinstance(start, str) or not (end is None or end in ("", "Present")):
            continue
        year = YEAR.search(start)
        if not year:
            continue
        of_year = re.compile(rf"{year.group()}|['‘’]\s*{year.group()[2:]}\b")
        near = _entry_lines(layout, entry)
        dated = [ln for ln in near if of_year.search(ln)]
        if not dated:
            # Its header isn't found: the model's reading stands.
            continue
        if any(STILL_HELD.search(ln) for ln in near):
            item["end"] = "Present"
        elif not any(DATE_RANGE.search(ln) for ln in near) and len(YEAR.findall(" ".join(near))) == 1:
            item["end"] = start


# ── The person's own location ───────────────────────────────────────────────

_ENTRY_SECTION = re.compile(
    r"educat|academic|qualif|experience|employ|work|career|project|intern|certif|award|achiev|accomplish|train", re.I)
_CONTACT_LINE = re.compile(r"@|\d{10}|\+\d|\baddress\b|\blocation\b|\bcity\b|linkedin", re.I)


def fix_location(layout: Layout, data: dict) -> None:
    """Blank when the page prints it only beside a college or a job: the
    model fills an address the résumé doesn't give from its degree's city."""
    contact = data["contact"]
    location = contact.get("location")
    if not isinstance(location, str) or not location.strip():
        return
    city = padded(re.split(r"[,|/(]", location, maxsplit=1)[0])
    if len(city) < 4:
        return
    places = [i for i, pad in enumerate(layout.padded) if city in pad]
    if not places:
        # Not printed word for word: its letters run together, or made up.
        if squash(city) not in squash(" ".join(layout.lines)):
            contact["location"] = None
        return
    owners = [k for e in layout.entries if e.kind == "job" for k in e.keys]
    for edu in data.get("education") or []:
        owners += [k for k in (padded(str(edu.get(f) or "")) for f in ("institution", "degree")) if len(k) > 4]
    top = next((i for i, ln in enumerate(layout.lines) if is_section_name(ln)), len(layout.lines))

    def beside_an_entry(i: int) -> bool:
        if i < top or _CONTACT_LINE.search(layout.lines[i]):
            return False
        return (any(k in layout.padded[i] for k in owners)
                or bool(_ENTRY_SECTION.search(layout.section_at(i)[0])))

    if all(beside_an_entry(i) for i in places):
        contact["location"] = None


# ── Grades ──────────────────────────────────────────────────────────────────

def fix_grades(layout: Layout, data: dict) -> None:
    """"Percentage: 94.0" read as "94.0" prints as a GPA of 94: it keeps its
    sign. Never a scale the page doesn't print."""
    for edu in data.get("education") or []:
        gpa = edu.get("gpa")
        if not isinstance(gpa, str) or not re.fullmatch(r"\s*\d{2,3}(\.\d+)?\s*", gpa):
            continue
        number = re.escape(gpa.strip())
        printed = re.compile(
            rf"(?:percent\w*|marks|aggregate)\W{{0,6}}{number}(?![\d.]*\d)(?!\s*/)|(?<![\d.]){number}\s*(?:%|percent)", re.I)
        if any(printed.search(ln) for ln in layout.lines):
            edu["gpa"] = f"{gpa.strip()}%"


# ── A school's stream ───────────────────────────────────────────────────────

_SCHOOL = re.compile(
    r"\b((higher|senior|upper) secondary|hsc|h\.s\.c|intermediate|xii(th)?|12 ?th|10 ?\+ ?2|(plus|\+) ?(two|2)|puc|pre.?university)\b", re.I)
_STREAM = re.compile(
    r"^(?:stream\s*[:\-–]\s*)?(?P<stream>(?:p\.?c\.?m\.?b?|p\.?c\.?b|m\.?p\.?c|bi\.?p\.?c|m\.?e\.?c|c\.?e\.?c|h\.?e\.?c|"
    r"(?:physics|commerce|science|arts|humanities))\b[A-Za-z +&/,.()]*)$", re.I)


def streams_join_their_school(layout: Layout, data: dict) -> None:
    """The stream printed on a line of its own under a school ("• PCM+CS."),
    when the model dropped it, joins the school's level as the prompt asks
    for one printed beside it: "Higher Secondary - PCM+CS"."""
    schools = [e for e in data.get("education") or [] if isinstance(e, dict)]
    keys = [[k for k in (padded(str(e.get(f) or "")) for f in ("institution", "degree")) if len(k) > 4] for e in schools]
    at: int | None = None
    for i, line in enumerate(layout.lines):
        if not line:
            continue
        if is_section_name(line):
            at = None
            continue
        here = next((n for n, own in enumerate(keys) if any(k in layout.padded[i] for k in own)), None)
        if here is not None:
            at = here
            continue
        if at is None or len(line.split()) > 6:
            continue
        found = _STREAM.match(LIST_MARK.sub("", line, count=1).strip())
        degree = str(schools[at].get("degree") or "").strip()
        if not found or not _SCHOOL.search(degree):
            continue
        stream = plain_text(found["stream"]).rstrip(". ")
        # Read already, there or in the grade or honors.
        if not any(padded(stream) in padded(s) for s in strings_of(schools[at])):
            schools[at]["degree"] = f"{degree} - {stream}"
        at = None


# ── Languages people speak, and the ones they code in ───────────────────────

@functools.cache
def _spoken() -> frozenset[str]:
    """The languages the app suggests as you type (a copy of the web's list,
    apps/web/lib/suggest/data/languages.json; a test keeps them equal)."""
    names = json.loads(Path(__file__).with_name("language_names.json").read_text(encoding="utf-8"))["names"]
    return frozenset(n.lower() for entry in names for n in ([entry] if isinstance(entry, str) else entry))


_WITH_LEVEL = re.compile(r"^(?P<name>[^()]+?)\s*\((?P<level>[^()]+)\)$")


def coded_languages_are_skills(data: dict, known_skills: frozenset[str]) -> list[str]:
    """Takes "Python" and "SQL" out of the languages: "Languages: Python &
    SQL" names languages the person codes in. What was taken out, for the
    skills. A language neither list knows ("Chhattisgarhi") stays."""
    kept, moved = [], []
    if not isinstance(data.get("languages"), list):
        return moved
    for entry in data["languages"]:
        name = entry.get("name") if isinstance(entry, dict) else entry
        if not isinstance(name, str) or not name.strip():
            continue
        names = [n for n in re.split(r"\s*(?:[,&()/]|\band\b)\s*", name) if n]
        if names and any(n.lower() in known_skills for n in names) and not any(n.lower() in _spoken() for n in names):
            moved += names
        else:
            kept.append(entry)
    data["languages"] = kept
    return moved


def spoken_languages_are_not_skills(data: dict) -> None:
    """Moves "English, Hindi", printed in the skills, to the languages: only
    ones the page lists, with no level it doesn't state."""
    languages = data.get("languages") if isinstance(data.get("languages"), list) else []
    have = {str(e.get("name") if isinstance(e, dict) else e).strip().lower(): e for e in languages}
    skills = []
    for skill in data["skills"]:
        m = _WITH_LEVEL.match(skill)
        name = m["name"] if m else skill
        if name.lower() not in _spoken():
            skills.append(skill)
            continue
        level = m["level"].strip() if m else None
        entry = have.get(name.lower())
        if entry is None:
            have[name.lower()] = entry = {"name": name, "level": level}
            languages.append(entry)
        elif isinstance(entry, dict) and not entry.get("level"):
            entry["level"] = level
    if len(skills) < len(data["skills"]):
        data["skills"], data["languages"] = skills, languages


# ── Text the model left out ─────────────────────────────────────────────────

_PARAGRAPH_NAMES = {
    "summary": re.compile(
        r"^((professional|career|executive|profile|personal|work|experience) )?summary$|^summary of experience$|"
        r"^((professional|career|executive) )?profile$|^about me$|^(professional|career) (overview|synopsis|snapshot)$", re.I),
    "objective": re.compile(r"^((career|professional) )?objectives?$", re.I),
}


def left_out_paragraph(layout: Layout, data: dict, key: str) -> str | None:
    """The text under the résumé's Summary (or Objective) heading, when the
    model read none of it: with both printed it keeps one and drops the
    other. None when it was read anywhere."""
    if data.get(key):
        return None
    lines = layout.lines
    start = next((i for i, ln in enumerate(lines)
                  if is_section_name(ln) and _PARAGRAPH_NAMES[key].match(heading_name(ln))), None)
    if start is None:
        return None
    end = next((i for i in range(start + 1, len(lines)) if lines[i] and layout.breaks_at(i)), len(lines))
    text = "\n".join(ln for ln in lines[start + 1:end] if ln)
    if not 8 <= len(text.split()) <= 400:
        return None
    # Read into something else (a headline, a job's points): not left out.
    # Line by line, each against one thing read: a summary says the jobs'
    # words over again, and all of them together hold most of its pairs.
    rest = [bigrams(s) for s in strings_of({k: v for k, v in data.items() if k not in ("contact", "skills")})]
    points = [p for p in layout.points if start < p.line < end and len(p.pairs) >= 3]
    was_read = sum(any(len(p.pairs & pairs) >= 0.6 * len(p.pairs) for pairs in rest) for p in points[:40])
    return text if points and was_read * 2 < len(points[:40]) else None


_PROJECT_LINE = re.compile(r"^Project(?:\s+(?:Name|Title))?\s*(?:#?\s*\d{1,2})?\s*[:\-–]\s*(?P<name>\S.*)$", re.I)


def left_out_project_names(layout: Layout, data: dict) -> None:
    """A job's one "Project: Store Sales Analysis" line the model dropped: the
    points printed under it become that project's, under its name."""
    read = "\n".join(padded(s) for s in strings_of(data.get("experience")) + strings_of(data.get("projects")))
    for entry in layout.entries:
        job = entry.data
        if entry.kind != "job" or entry.header is None or not entry.lines or job.get("projects"):
            continue
        # From its header to its first point: anything above the points.
        found = [m for i in range(entry.header, min(entry.lines)) if (m := _PROJECT_LINE.match(layout.lines[i]))]
        within = [1 for i in range(min(entry.lines), max(entry.lines) + 1) if _PROJECT_LINE.match(layout.lines[i])]
        if len(found) != 1 or within:
            continue
        name = " ".join(DATE_RANGE.sub("", plain_text(found[0]["name"])).split()).strip(" -|,:")
        if not name or len(name.split()) > 14 or padded(name) in read:
            continue
        job["projects"] = [{"name": name, "bullets": list(job.get("bullets") or [])}]
        job["bullets"] = []


def left_out_project_subtitles(layout: Layout, data: dict) -> None:
    """The one line printed between a project's name and its points, when
    the model dropped it: it says what the project is, so it joins the name."""
    read = "\n".join(padded(s) for s in strings_of({k: v for k, v in data.items() if k != "contact"}))
    for entry in layout.entries:
        name = entry.data.get("name")
        if entry.kind != "project" or entry.header is None or not entry.lines or not isinstance(name, str):
            continue
        if padded(name) != padded(LIST_MARK.sub("", layout.lines[entry.header])):
            continue
        between = [ln for ln in layout.lines[entry.header + 1:min(entry.lines)] if ln]
        if len(between) != 1:
            continue
        line = plain_text(between[0]).strip()
        words = line.split()
        if (not 2 <= len(words) <= 10 or LIST_MARK.match(line) or LABELLED.match(line) or YEAR.search(line)
                or line.endswith((".", ":", ",")) or line.count(",") > 1 or re.search(r"[|@]|https?:|www\.", line)
                or sum(w[:1].isupper() or not w[:1].isalpha() for w in words) * 2 < len(words)
                or padded(line) in read or len(name) + len(line) > 120):
            continue
        entry.data["name"] = f"{name} - {line}"


# ── A project's technologies ─────────────────────────────────────────────────

_TECH_LABEL = re.compile(
    r"^(?:(?:technical |project |development |working )?environments?(?: (?:used|details))?|"
    r"(?:tools?|technolog(?:y|ies)|tech|technical|software)(?: ?(?:&|and|,|/) ?(?:tools?|technolog(?:y|ies)|software))?"
    r"(?: (?:stack|used|environment|skills))?|platforms?|skills? used)\s*[:\-–]\s*(?P<rest>.*)$", re.I)
_DOMAIN_LABEL = re.compile(r"\b(?:domain|industry|sector|vertical|client|customer)\b[^:]{0,20}:\s*(?P<rest>.+)$", re.I)
_CELLS = re.compile(r"\s*[|•·;]\s*|\s+[-–—]\s+|\s{3,}|\t")


def _tech_line(layout: Layout, block: range) -> str | None:
    """The technologies a project's lines print, joined where they wrap."""
    for i in block:
        label = _TECH_LABEL.match(LIST_MARK.sub("", layout.lines[i]))
        if not label:
            continue
        first = i if label["rest"].strip() else next((k for k in range(i + 1, min(i + 4, block.stop)) if layout.lines[k]), None)
        point = layout.point_at.get(first) if first is not None else None
        if point is None:
            return label["rest"].strip() or None
        text, last = point.text, point.last
        while text.endswith(",") and last + 1 < block.stop and (below := layout.point_at.get(last + 1)):
            if below.marked or LABELLED.match(below.text):
                break
            text, last = f"{text} {below.text}", below.last
        whole = _TECH_LABEL.match(text) if first == i else None
        return (whole["rest"] if whole else text).strip() or None
    return None


def technologies_stay_together(layout: Layout) -> None:
    """The first name on a project's "Environment:" line isn't its domain or
    client: "Environment: Chrome Web Store, SAST, DAST" came back as work in
    the domain "Chrome Web Store", and printed as such. The technologies read
    as the line prints them. A domain the page prints as one stays."""
    for entry in layout.entries:
        project = entry.data
        if entry.kind != "job_project" or entry.header is None:
            continue
        lifted = [k for k in ("domain", "client") if isinstance(project.get(k), str) and project[k].strip()]
        if not lifted:
            continue
        # Its lines: to the next entry's header, or the next section.
        stop = min([h for h in layout.headers if h > entry.header] + [len(layout.lines)])
        section = layout.section_at(entry.header)[1]
        stop = next((i for i in range(entry.header, stop) if layout.section_at(i)[1] > max(section, entry.header)), stop)
        tech = _tech_line(layout, range(entry.header, stop))
        if not tech:
            continue
        items = {padded(t) for t in re.split(r"[,;|/]", tech)}
        for key in lifted:
            value = padded(project[key])
            if value not in items or _printed_as_its_own(layout, value, entry.header, stop):
                continue
            lifted_value, project[key] = project[key].strip(), None
            read = project.get("tech_stack")
            read = read.strip() if isinstance(read, str) else ""
            if padded(read) in padded(tech):
                project["tech_stack"] = plain_text(tech).strip(" .,;")
            elif value not in padded(read):
                # Read with more than the line found: never less than both.
                project["tech_stack"] = f"{lifted_value}, {read}"


def _printed_as_its_own(layout: Layout, value: str, header: int, stop: int) -> bool:
    """Whether the page prints *value* as a domain or a client: labelled so,
    or alone in a cell of the project's heading ("Barclays | Banking")."""
    for i, line in enumerate(layout.lines):
        if value not in layout.padded[i]:
            continue
        label = _DOMAIN_LABEL.search(line)
        if label and value in padded(label["rest"]):
            return True
        if max(0, header - 2) <= i < stop and len(line) <= 300 and not _TECH_LABEL.match(LIST_MARK.sub("", line)):
            if any(padded(cell) == value for cell in _CELLS.split(LIST_MARK.sub("", line))):
                return True
    return False


# ── How the skills are grouped ───────────────────────────────────────────────

_GROUP_LINE = re.compile(r"^(?P<name>[^\W\d_][^:,;]{0,48}?)\s*:\s*(?P<rest>\S.*)$")


def skill_groups(layout: Layout, data: dict, is_skills, clean) -> list[dict]:
    """The groups the page prints its skills in ("Tools: Power BI, SQL"), as
    [{name, skills}], each skill one of data["skills"]. Empty unless the page
    groups nearly all of them, in two groups or more. Only how the list is
    laid out: `skills` itself stays the list of what is claimed.

    *is_skills* tells a skills section by its heading; *clean* reads a line's
    skills."""
    printed: list[tuple[str, list[str]]] = []
    current: list[str] | None = None
    for i, line in enumerate(layout.lines):
        heading, at = layout.section_at(i)
        if not heading or i == at or not is_skills(heading):
            current = None
            continue
        text = LIST_MARK.sub("", line).strip()
        label = _GROUP_LINE.match(text)
        if label and len(label["name"].split()) <= 6:
            current = [label["rest"]]
            printed.append((label["name"].strip(), current))
        elif not text:
            continue
        elif LIST_MARK.match(line):
            current = None
        elif current is not None:
            current.append(text)
    left = {s.lower(): s for s in data.get("skills") or []}
    groups: list[dict] = []
    for name, lines in printed:
        own = [left.pop(s.lower()) for s in clean([" ".join(lines)]) if s.lower() in left]
        if own:
            groups.append({"name": plain_text(name), "skills": own})
    total = len(data.get("skills") or [])
    # The groups' own names, read as skills, are printed as labels.
    stray = len(set(left) - {g["name"].lower() for g in groups})
    return groups if len(groups) >= 2 and stray <= 0.25 * total else []


# ── Personal details ────────────────────────────────────────────────────────

_PERSONAL = re.compile(
    r"\b(date of birth|d\.?o\.?b\.?|father'?s?'? name|mother'?s?'? name|husband'?s? name|spouse name|marital status|"
    r"nationality|religion|caste|passport (no|number|details)|aadhaa?r|pan (no|number|card)|permanent address|"
    r"gender|sex|blood group)\s*[:\-–]", re.I)
_DECLARATION = re.compile(
    r"\bi (do )?(hereby|here by|solemnly) (declare|confirm|affirm|certify|state)\b|"
    r"\babove (mentioned |furnished |given )?(information|details|particulars)[^.]{0,40}\b(true|correct)\b", re.I)


def is_personal(text: str) -> bool:
    """A line of personal details or a declaration: nothing a résumé section
    holds, and nothing to file under one."""
    return bool(_PERSONAL.search(plain_text(text)) or _DECLARATION.search(text))


def drop_personal(data: dict, keys: tuple[str, ...]) -> None:
    for key in keys:
        if isinstance(data.get(key), list):
            data[key] = [v for v in data[key] if not (isinstance(v, str) and is_personal(v))]
    for group in data["unplaced"]:
        group["points"] = [p for p in group["points"] if not is_personal(p)]
    data["unplaced"] = [g for g in data["unplaced"] if g["points"]]


# ── A job's role, as printed ────────────────────────────────────────────────

# A heading line this long is a sentence: a point, not a job's heading.
_HEADING_WORDS = 20


def _prints_role(line: str, pad: str, role: str, texts: list[str]) -> bool:
    """Whether *line* prints *role* as a job's heading: the role alone, or
    with its company or dates — never a point, and never a line of a point's
    text (one that wrapped, or had no bullet)."""
    if role not in pad or LIST_MARK.match(line) or len(line.split()) > _HEADING_WORDS:
        return False
    return pad == role or not any(pad in text for text in texts)


def mark_roles_to_check(layout: Layout, data: dict) -> None:
    """A job whose role ("title") is printed on no heading line — found only
    inside its points, or nowhere — gets "title_check": the role was taken
    from the description, and the person checks it before it prints. A role
    printed in the job's heading is taken as it is; a job with none gets no
    mark (the Studio and the ATS check ask for one)."""
    entries = [e for key in ("experience", "projects") for e in data.get(key) or [] if isinstance(e, dict)]
    entries += [p for e in entries for p in e.get("projects") or [] if isinstance(p, dict)]
    texts = [padded(s) for e in entries for s in strings_of(e.get("bullets"))]
    texts += [padded(data[key]) for key in ("summary", "objective") if isinstance(data.get(key), str)]
    for job in data.get("experience") or []:
        if not isinstance(job, dict):
            continue
        job.pop("title_check", None)
        role = padded(job.get("title") or "") if isinstance(job.get("title"), str) else " "
        if not role.strip():
            continue
        if not any(_prints_role(line, pad, role, texts) for line, pad in zip(layout.lines, layout.padded)):
            job["title_check"] = True
