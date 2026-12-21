"""The ATS checker's read of an uploaded résumé.

services/ats_check.py compares our own export with the résumé it was made
from. An upload has nothing to compare with: there is only the text the
sandbox pulled out of the file and how its pages are laid out. So this reads
that text the way a parser does (section headings it knows, an email and a
phone near the top, dates it can turn into months) and says where a parser
would lose its way, then runs the same writing checks on the points it finds.

No model and nothing stored: the check is free, and the same file always
gives the same findings. Plain text in; the file itself is opened only in
app.services.sandbox.
"""
import functools
import json
import re
from dataclasses import replace
from pathlib import Path

from app.services.ats_check import (
    GRADE, MAX_LISTED_PER_CHECK, MAX_PAGES, Finding, filler_findings, is_fresher, is_measured, listed_skills, quality_findings, shows_result,
)
from app.services.ats import _exact_pattern
from app.services.ats_report import NEEDS_POINTS
from app.services.degree_names import full_degree_name
from app.services.resume_layout import (
    DATE_RANGE, LINKS_MARK, LIST_MARK, STILL_HELD, YEAR, Layout, heading_name, is_heading, is_section_name, tidy_bullets,
)

# Fewer words than this and there is no text to speak of: a scan, or a
# résumé saved as a picture.
MIN_WORDS = 40
LETTER_SPACED_SHARE = 0.3
MIN_BODY_SIZE = 9.5  # 10 is the floor; LaTeX's 10 pt is 9.96
MAX_FILE_BYTES = 1024 * 1024
# The contact block: this many lines from the top, or before the first
# section, whichever is further.
CONTACT_LINES = 12
MAX_QUOTE = 160
# Far past any résumé: the patterns below stay quick on whatever is uploaded.
MAX_CHARS = 60_000
MAX_LINE = 400

_EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}")
_PHONE = re.compile(r"(?<![\w/])\(?\+?\d[\d\s().\-–]{7,}\d(?!\w)")
_YEAR_SPAN = re.compile(r"(?:19|20)\d{2}\s*[-–]\s*(?:19|20)\d{2}")

# What a heading's section holds, first match wins. Personal details first:
# "Personal Profile" is a date of birth, not a summary.
_SECTIONS: tuple[tuple[str, re.Pattern], ...] = tuple((name, re.compile(p, re.I)) for name, p in (
    ("other", r"\bpersonal (?:details?|info\w*|profile|data|particulars|bio)|\bbio.?data|\bcontact|\bdeclaration|\breference"),
    ("projects", r"\bprojects?\b"),
    ("experience", r"\bexperiences?\b|\bemployment\b|\bwork history|\bcareer history|\binternships?\b|\b(?:job|work) (?:details|history)"),
    ("education", r"\beducation|\bacademic|^qualifications?$"),
    ("certifications", r"\bcertif|\blicen[cs]e|\btrainings?\b|\bcourse|\bworkshop"),
    ("skills", r"\bskills?\b|\bcompetenc|\bproficienc|\bexpertise\b|\btechnolog|\btools\b|\btechnical (?:summary|knowledge|profile)"),
    ("summary", r"\bsummary\b|\bobjectives?\b|\bprofile\b|\babout me\b|\boverview\b|\bsynopsis\b"),
    ("strengths", r"\bstrengths?\b"),
    ("other", r""),
))
_WORK = ("experience", "projects")
# Inside a job these are its own labels, not the next section.
_JOB_LABEL = re.compile(r"achievement|accomplish|highlight|technolog|tools|environment|responsibilit", re.I)

# Headings a parser may not file anywhere, and the plain one to use (the
# reference, section 5).
_UNUSUAL = {
    "about me": "Summary", "my story": "Summary", "who i am": "Summary",
    "professional journey": "Experience", "my journey": "Experience", "career journey": "Experience",
    "where i've worked": "Experience", "where i've made an impact": "Experience", "what i've done": "Experience",
    "things i've built": "Projects", "what i've built": "Projects", "stuff i've built": "Projects",
    "learning achievements": "Education", "toolbox": "Skills", "my toolbox": "Skills", "what i know": "Skills",
    "core competencies": "Skills", "badges": "Certifications", "research output": "Publications",
    "wins": "Awards", "beyond the classroom": "Activities",
}
_UNUSUAL_SECTION = {"Summary": "summary", "Experience": "experience", "Projects": "projects",
                    "Education": "education", "Skills": "skills", "Certifications": "certifications"}

_MONTH = r"(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?"
_BAD_DATES = tuple(re.compile(p, re.I) for p in (
    rf"\b{_MONTH},?\s*['‘’`]\s*\d{{2}}\b",
    r"\b(?:spring|summer|fall|autumn|winter)\s+(?:of\s+)?(?:19|20)\d{2}\b",
    r"\bq[1-4]\s*[-,/]?\s*(?:19|20)\d{2}\b",
    r"(?<![\d.])(?:0?[1-9]|1[0-2])\.(?:19|20)\d{2}\b",
    r"\b\d{1,2}[/.-]\d{1,2}[/.-](?:\d{4}|\d{2})\b",
    r"(?<![\d/])[1-9]/(?:19|20)\d{2}\b",
))
_BRACKETED_YEAR = re.compile(rf"\b{_MONTH}\s*\(\s*(?:19|20)\d{{2}}\s*\)", re.I)
_NAMED_MONTH = re.compile(rf"\b{_MONTH},?\s+(?:19|20)\d{{2}}\b", re.I)
_NUMBER_MONTH = re.compile(r"(?<![\d/.])(?:0[1-9]|1[0-2])/(?:19|20)\d{2}\b")
_NOT_PRESENT = re.compile(r"\b(till date|till now|to date|until now|current(?:ly)?|ongoing|now|today|continuing)\b", re.I)

# A character with no meaning of its own: a glyph the font never named
# (U+FFFD), a ligature, or an icon font's private-use picture.
_UNREADABLE = re.compile("[�ﬀ-ﬆ]")
_ICON = re.compile("[-]")

# "EDUCATION Master of Business Administration": the heading in capitals and
# its first line read as one.
_RUN_IN = re.compile(r"^([A-Z][A-Z&/ ]{3,30}[A-Z])\s*:?\s+(?=[A-Z]?[a-z])")

_HINT = re.compile(r'^- "(?P<anchor>[^"]*)" -> (?P<url>\S+)')
_PROFILE_SITE = re.compile(r"^https?://(?:www\.)?((?:linkedin|github|gitlab|behance|kaggle|leetcode)\.com)/([^?#\s]+)", re.I)

_GRADE = re.compile(r"\bC?GPA\b\s*[:\-–]?\s*(\d{1,2}(?:\.\d+)?)(?![\d.]*\s*(?:/|%|out\b|on\b))", re.I)
_PART = re.compile(r"\s*[|,•;]\s*|\s+[–—-]\s+|\s{3,}")

_FILE_MARKS = re.compile(r"\(\d+\)|\bcopy\b|\bfinal\b|\bnew\b|\bupdated?\b|\bv\d+\b|[^A-Za-z0-9 ._-]|\.pdf\.pdf$", re.I)


def _quoted(text: str) -> str:
    text = " ".join(text.split())
    return text if len(text) <= MAX_QUOTE else text[:MAX_QUOTE].rsplit(" ", 1)[0] + "…"


def _some(items: list[str], most: int = 3) -> str:
    items = list(dict.fromkeys(" ".join(i.split()) for i in items))
    return ", ".join(f'"{i}"' for i in items[:most])


def _section_of(heading: str) -> str:
    return next(key for key, pattern in _SECTIONS if pattern.search(heading))


def _is_title(line: str) -> bool:
    """A name on a line of its own: each word capitalised, no full stop."""
    words = re.findall(r"[^\W\d_]{4,}", line)
    return len(line) <= 80 and len(words) >= 2 and not line.endswith((".", "!", ";")) and all(w[0].isupper() for w in words)


class Read:
    """The résumé's lines, each with the section a parser would file it under."""

    def __init__(self, text: str):
        self.body, _, self.links = text.partition(LINKS_MARK)
        self.body = "\n".join(line[:MAX_LINE] for line in tidy_bullets(self.body[:MAX_CHARS]).splitlines())
        self.lines = [line.strip() for line in self.body.splitlines()]
        self.headings: dict[str, int] = {}          # section → its first heading's line
        self.unusual: list[tuple[str, str]] = []    # (as printed, the plain name)
        self.run_in: list[str] = []                 # headings with text on their own line
        self.section: list[str] = []                # for each line
        self.headless_job: int | None = None        # a dated job under no heading
        self.first_heading: int | None = None
        now = "top"
        for i, line in enumerate(self.lines):
            named = self._heading(line, now)
            if named:
                now = named
                self.headings.setdefault(named, i)
                if self.first_heading is None:
                    self.first_heading = i
            elif (now not in (*_WORK, "education", "certifications") and DATE_RANGE.search(line)
                  and not LIST_MARK.match(line) and self._points_follow(i)):
                # "Supervisor, SNAY (May 2022 – March 2025)" under Skills: a
                # job whose heading never made it into the text.
                now = "experience"
                if self.headless_job is None:
                    self.headless_job = i
            self.section.append(now)

    def _points_follow(self, i: int) -> bool:
        return any(LIST_MARK.match(line) for line in self.lines[i + 1:i + 4])

    def _heading(self, line: str, now: str) -> str | None:
        run_in = _RUN_IN.match(line)
        if run_in and is_section_name(run_in.group(1)) and not (now in _WORK and _JOB_LABEL.search(run_in.group(1))):
            section = _section_of(run_in.group(1))
            if section != "other":
                self.run_in.append(run_in.group(1))
                return section
        if not line or len(line) > 45:
            return None
        name = heading_name(line)
        plain = _UNUSUAL.get(name.lower().replace("’", "'"))
        if plain and not LIST_MARK.match(line):
            self.unusual.append((name, plain))
            return _UNUSUAL_SECTION.get(plain, "other")
        if not (is_section_name(line) or is_heading(line)) or DATE_RANGE.search(line):
            return None
        if now in _WORK and _JOB_LABEL.search(line):
            return None
        section = _section_of(name)
        # Capitals alone don't make a section: a company or a name is
        # printed in them as often.
        return None if section == "other" and not is_section_name(line) else section

    def in_section(self, *names: str) -> list[str]:
        return [line for line, at in zip(self.lines, self.section) if at in names and line]

    def points(self) -> tuple[list[str], bool]:
        """(the points under jobs and projects, whether they are printed as
        points). A résumé that writes its work as paragraphs gives those."""
        mine = [p for p in Layout(self.body, {}).points if self.section[p.line] in _WORK]
        marked = [text for p in mine if p.marked and not DATE_RANGE.search(text := self._without_title(p))]
        if len(marked) >= 2:
            return marked, True
        prose = [p.text for p in mine if len(p.text.split()) >= 8 and not DATE_RANGE.search(p.text)]
        return marked + prose, bool(marked) and not prose

    def _without_title(self, point) -> str:
        """*point* without the next project's title, which a full last line
        reads as running on into: "…entry strategy modules." / "Smart
        Parking System – Embedded Automation"."""
        kept = [self.lines[point.line]]
        for line in filter(None, self.lines[point.line + 1:point.last + 1]):
            if kept[-1].endswith((".", "!", ";")) and _is_title(line):
                return LIST_MARK.sub("", " ".join(kept), count=1)
            kept.append(line)
        return point.text

    def summary(self) -> str:
        """The summary: what stands under its heading, or a paragraph printed
        at the top with none."""
        under = " ".join(line for line, at in zip(self.lines, self.section)
                         if at == "summary" and line and not is_section_name(line))
        if under:
            return under
        top = [line for line in self.in_section("top")[1:] if len(line.split()) >= 7 and not _EMAIL.search(line)]
        return " ".join(top)


def _contact(read: Read) -> list[Finding]:
    out: list[Finding] = []
    lines = [line for line in read.lines if line]
    first = lines[0] if lines else ""
    if re.fullmatch(r"(?:my\s+)?(?:resume|résumé|cv|curriculum vitae|bio.?data)\W*", first, re.I):
        out.append(Finding("name-has-resume", "warning", "The first line is a title, not the name. Start with the name alone.", quote=first))
    elif (_EMAIL.search(first) or YEAR.search(first) or len(first.split()) > 7 or is_section_name(first)
          or not re.search(r"[^\W\d_]{2}", first)):
        out.append(Finding("name-not-first", "warning", "The first line read out of the file isn't the name. Put the name alone at the top of the page.",
                           quote=_quoted(first)))

    top = max(CONTACT_LINES, read.first_heading or 0)
    for key, label, at in (
        ("email", "email", next((i for i, line in enumerate(read.lines) if _EMAIL.search(line)), None)),
        ("phone", "phone number", next((i for i, line in enumerate(read.lines) if _has_phone(line)), None)),
    ):
        if at is None:
            out.append(Finding(f"{key}-missing", "error",
                               f"No {label} came out of the file. Add it as plain text under the name, not in a header, footer or picture."))
        elif at > top:
            out.append(Finding("contact-not-at-top", "error",
                               f"The {label} comes out far below the name. Keep contact details in the lines right under it."))
    return out


def _has_phone(line: str) -> bool:
    for m in _PHONE.finditer(line):
        if 10 <= len(re.sub(r"\D", "", m.group())) <= 14 and not _YEAR_SPAN.search(m.group()):
            return True
    return False


def _headings(read: Read) -> list[Finding]:
    out = [
        Finding("heading-nonstandard", "warning", f"Rename this heading to {plain}: parsers look for the plain names.", quote=name)
        for name, plain in dict.fromkeys(read.unusual)
    ]
    if read.run_in:
        out.append(Finding("heading-unreadable", "warning",
                           "The heading came out joined to the text after it. Put each heading on a line of its own.", quote=read.run_in[0]))
    if read.headless_job is not None and "experience" not in read.headings:
        out.append(Finding(
            "heading-missing", "error",
            "Jobs came out with no Experience heading above them, so a parser files them under the section before. "
            "Add Experience on a line of its own.",
            quote=_quoted(read.lines[read.headless_job]),
        ))
    return out


def _dates(read: Read) -> list[Finding]:
    """Dates on the header lines of jobs and projects, where they count
    towards total experience. A date inside a point is prose, unless it is
    the job's own span ("• Engineer at Acme from July 2021 to till now")."""
    out: list[Finding] = []
    headers = [line for line in read.in_section(*_WORK) if not LIST_MARK.match(line) or DATE_RANGE.search(line)]
    bad = [m.group() for line in headers for pattern in _BAD_DATES for m in pattern.finditer(line)]
    if bad:
        out.append(Finding("date-unreadable", "error",
                           f"Dates a parser may not read: {_some(bad)}. Use a month and year, like Jun 2025."))
    held = [m.group(1) for line in headers for span in DATE_RANGE.finditer(line) if (m := _NOT_PRESENT.search(span.group()))]
    if held:
        out.append(Finding("date-wording", "warning", f'Write "Present" for a role still held, not {_some(held)}.'))
    bracketed = [m.group() for line in headers for m in _BRACKETED_YEAR.finditer(line)]
    if bracketed:
        out.append(Finding("date-wording", "warning", f"Take the brackets out of {_some(bracketed)}: write Jun 2025."))
    if any(_NAMED_MONTH.search(line) for line in headers) and any(_NUMBER_MONTH.search(line) for line in headers):
        out.append(Finding("dates-mixed", "warning", "Dates mix two styles (Jun 2025 and 06/2025). Use one throughout."))
    jobs = read.in_section("experience")
    if jobs and not any(DATE_RANGE.search(line) or STILL_HELD.search(line) or YEAR.search(line) for line in jobs):
        out.append(Finding("date-missing", "error", "No dates came out under Experience. A job without them is left out of total experience."))
    return out


def _links(read: Read) -> list[Finding]:
    printed = re.sub(r"\s+", "", read.body).lower()
    out: dict[str, Finding] = {}
    for line in read.links.splitlines():
        hint = _HINT.match(line.strip())
        site = _PROFILE_SITE.match(hint["url"]) if hint else None
        if not site or site.group(1).lower() in printed:
            continue
        host = site.group(1).lower()
        out.setdefault(host, Finding(
            "link-hidden", "warning",
            f"This links to {host}, but the address isn't printed. Most parsers keep only the visible text: write the address out.",
            quote=_quoted(hint["anchor"]) or host,
        ))
    return list(out.values())


def _education(read: Read) -> list[Finding]:
    out: list[Finding] = []
    for line in read.in_section("education"):
        line = LIST_MARK.sub("", line, count=1)
        if not re.search(r"\b(?:bachelor|master|doctor|diploma|graduate program)", line, re.I):
            full = next((name for part in _PART.split(line) if (name := full_degree_name(part))), None)
            if full:
                # "Bachelor of Technology (B.Tech) in CSE, GITAM…": the degree is enough.
                full = full[:full.index(")") + 1] if ")" in full else full
                out.append(Finding("degree-short-form", "warning", f"Write the degree in full: {full}.", quote=_quoted(line)))
        grade = _GRADE.search(line)
        if grade:
            scale = f", like {grade.group(1)}/10" if float(grade.group(1)) > 4 else ""
            out.append(Finding("gpa-scale", "warning", f"Give the grade with its scale{scale}.", quote=_quoted(line)))
    return [f for id_ in ("degree-short-form", "gpa-scale") for f in [f for f in out if f.id == id_][:MAX_LISTED_PER_CHECK]]


def _characters(read: Read) -> list[Finding]:
    out: list[Finding] = []
    broken = [line for line in read.lines if _UNREADABLE.search(line)]
    if broken:
        out.append(Finding("broken-characters", "error",
                           "Some letters came out broken, so a search for those words won't find them. Export the PDF again from Word or Google Docs.",
                           quote=_quoted(broken[0])))
    if any(_ICON.search(line) for line in read.lines):
        out.append(Finding("icon-characters", "warning", "Icons came out as characters with no meaning. Use words: Phone, Email, LinkedIn."))
    return out


def _writing(read: Read) -> tuple[list[Finding], bool]:
    """(the writing checks' findings, whether there were points to judge)."""
    points, as_points = read.points()
    content: dict = {"experience": [{"title": "-", "bullets": points}] if points else []}
    if summary := read.summary():
        content["summary"] = summary
    if "skills" in read.headings:
        # The heading with nothing under it is judged as one skill, not none.
        content["skills"] = [line for line in read.in_section("skills") if not is_section_name(line)] or ["-"]
    if "education" in read.headings:
        content["education"] = [{"degree": "-"}]
    found = quality_findings(content, None, None)
    if not points and any(s in read.headings for s in _WORK):
        # The section is there; what is missing is anything written under it.
        found = [f for f in found if f.id != "work-missing"]
        found.append(Finding("no-points", "warning", "No points were found under the jobs or projects. List what was done in each, one point a line.", absent=True))
    elif points and not as_points:
        found.append(Finding("no-points", "warning", "Work is written as paragraphs. Split it into points of one or two lines."))
    filler = filler_findings(content)
    if len(filler) > MAX_LISTED_PER_CHECK:
        filler = [Finding("filler", "warning", f'{len(filler)} points lean on "responsible for" and the like. Lead each with what was done.',
                          loss=sum(f.loss or 0 for f in filler))]
    found += filler

    def about(f: Finding) -> Finding:
        at = re.fullmatch(r"experience\.0\.bullets\.(\d+)", f.field or "")
        return replace(f, field=None, quote=_quoted(points[int(at.group(1))]) if at else None)

    return [about(f) for f in found], bool(points)


def _items(lines: list[str]) -> list[str]:
    """*lines* as printed, a wrapped one joined to the point it belongs to."""
    out: list[str] = []
    marked = any(LIST_MARK.match(line) for line in lines)
    for line in lines:
        if marked and out and not LIST_MARK.match(line):
            out[-1] += " " + line
        else:
            out.append(LIST_MARK.sub("", line, count=1))
    return out


def _claims(read: Read) -> list[Finding]:
    """A Strengths section that only says so: "Effective communicator and
    team player". One that gives a number or a result is left alone."""
    said = _items([line for line in read.in_section("strengths") if not is_section_name(line)])
    empty = [s for s in said if not is_measured(s) and not shows_result(s)]
    if not empty or len(empty) * 2 <= len(said):
        return []
    return [Finding("claims-listed", "warning",
                    "The Strengths section only makes claims. Show each one in a point about the work, or leave the section out.",
                    quote=_quoted(empty[0]))]


# Fewer listed skills than this left unshown is ordinary.
MIN_UNSHOWN = 3
# Known skills that a point shows without naming them.
_UNNAMED = frozenset({
    "Communication", "Leadership", "Teamwork", "Problem Solving", "Critical Thinking", "Time Management", "Public Speaking",
    "Presentation Skills", "Mentoring", "Coaching", "Team Leadership", "Cross-functional Collaboration", "Decision Making",
    "Attention to Detail", "Adaptability", "Analytical Skills", "Research", "Documentation", "Negotiation",
})
# Listed for the Profile's suggestions (2026-12-21), not asked about here: a
# résumé's score doesn't move because the app learned a tool's name.
_SUGGESTED_ONLY = frozenset({
    "Nmap", "Nessus", "Splunk", "Snort", "Suricata", "Wazuh", "Hashcat", "Hydra", "John the Ripper", "SQLMap", "OWASP ZAP",
    "Microsoft Sentinel", "MITRE ATT&CK", "Red Teaming", "Threat Hunting", "Threat Intelligence", "Malware Analysis",
    "Reverse Engineering", "Digital Forensics", "OSINT",
})


@functools.cache
def _tools() -> tuple[tuple[str, ...], ...]:
    """The app's known skills, each with the other names it goes by."""
    names = json.loads(Path(__file__).with_name("skill_names.json").read_text(encoding="utf-8"))["names"]
    groups = [(n,) if isinstance(n, str) else tuple(n) for n in names]
    return tuple(g for g in groups if g[0] not in _UNNAMED | _SUGGESTED_ONLY)


def _not_shown(read: Read) -> list[Finding]:
    """Listed skills nothing else on the résumé mentions. Only ones the app
    knows by name: anything else may be there in other words."""
    listed = {re.split(r"\s+[–—-]\s+|\(", s)[0].strip(" .)")
              for s in listed_skills({"skills": read.in_section("skills")})}
    used = " | ".join([*read.in_section(*_WORK), read.summary()])
    if not read.in_section(*_WORK):
        return []
    missing = [names[0] for names in _tools()
               if any(n.lower() in listed for n in names) and not any(_exact_pattern(n).search(used) for n in names)]
    if len(missing) < MIN_UNSHOWN:
        return []
    more = f" and {len(missing) - 5} more" if len(missing) > 5 else ""
    return [Finding("skills-not-shown", "warning",
                    f"Listed under Skills, but not mentioned in any job or project: {', '.join(missing[:5])}{more}. "
                    "Where one was used, name it there.")]


def _said_twice(read: Read) -> list[Finding]:
    """The same grade in two sections: "90% in board exams" under Education
    and again under Achievements. Grades only: any other figure can rightly
    be on two lines ("Carnival 6.0", two things each cut by 40%)."""
    where: dict[str, set[str]] = {}
    for line, section in zip(read.lines, read.section):
        for grade in GRADE.finditer(line):
            number = re.search(r"\d+(?:\.\d+)?", grade.group()).group()
            where.setdefault(number + ("%" if "%" in grade.group() else ""), set()).add(section)
    twice = [grade for grade, sections in where.items() if len(sections) > 1]
    if not twice:
        return []
    return [Finding("said-twice", "warning",
                    f"The same grade is in two sections: {', '.join(twice[:3])}. Once is enough, and the space can show more work.")]


def check_file(file_name: str | None, size: int) -> list[Finding]:
    out: list[Finding] = []
    if file_name and _FILE_MARKS.search(re.sub(r"\.pdf$", "", file_name, flags=re.I)):
        out.append(Finding("file-name", "warning", "Name the file Firstname-Lastname-Resume.pdf. Recruiters see it, and some portals reject special characters.",
                           quote=_quoted(file_name)))
    if size > MAX_FILE_BYTES:
        out.append(Finding("file-large", "warning", f"The file is {size / 1024 / 1024:.1f} MB. Keep it under 1 MB."))
    return out


def check_upload(
    text: str, hidden: list[str], layout: dict, file_name: str | None = None, size: int = 0,
) -> tuple[list[Finding], frozenset[str]]:
    """(findings, the keys of the ats_report checks that weren't made).
    *text*, *hidden*, *layout*: what sandbox.read_pdf_with_layout gave."""
    read = Read(text)
    words = re.findall(r"[^\W\d_]+", read.body)
    if len(words) < MIN_WORDS:
        from app.services.ats_report import CHECKS
        return [Finding(
            "no-text", "error",
            "Almost no text could be read: the résumé is a scan or a picture. An ATS gets an empty page. "
            "Export it as a PDF from Word, Google Docs or a résumé builder.",
        )], frozenset(c.key for c in CHECKS if c.key != "text")

    findings: list[Finding] = []
    if sum(1 for w in words if len(w) == 1) / len(words) > LETTER_SPACED_SHARE:
        findings.append(Finding("letter-spaced", "error", "Words came out with a space between every letter, so no search will match them. Remove the letter spacing."))
    findings += _characters(read)
    findings += _contact(read)
    findings += _headings(read)
    findings += _dates(read)
    findings += _links(read)
    if layout.get("columns"):
        findings.append(Finding("two-columns", "error", "The page is set in two columns. Many parsers read straight across and mix the two. Use one column."))
    if layout.get("pictures"):
        findings.append(Finding("picture", "warning", "There is a photo or picture on the page. A parser skips it, and many job portals advise against a photo."))
    if hidden:
        findings.append(Finding("hidden-text", "error", "Text on the page is invisible to a reader (white, tiny or off the page). A recruiter sees it in the parsed view.",
                                quote=_quoted(hidden[0])))
    body = layout.get("body_size")
    if body and body < MIN_BODY_SIZE:
        findings.append(Finding("small-text", "warning", f"Most of the text is {body:g} pt. Keep it between 10 and 12."))
    findings += check_file(file_name, size)
    written, judged = _writing(read)
    findings += written + _education(read)
    findings += _claims(read) + _not_shown(read) + _said_twice(read)
    pages = layout.get("pages") or 0
    has_jobs = "experience" in read.headings or read.headless_job is not None
    if is_fresher(has_jobs, f"{' '.join(read.in_section('top'))} {read.summary()}"):
        if pages > MAX_PAGES["student"]:
            findings.append(Finding("too-long", "warning", f"{pages} pages. One page is the norm for a student or fresher."))
    elif pages > MAX_PAGES["professional"]:
        findings.append(Finding("too-long", "warning", f"{pages} pages. Keep it to two, or one for a student or fresher."))
    # Whether a job's title, company and dates read as one entry needs to know
    # which is which: a person or a model, not a rule.
    return findings, frozenset({"jobs"}) | (frozenset() if judged else NEEDS_POINTS)
