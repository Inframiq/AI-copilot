"""A résumé's printed layout: its section headings, its points, and which job
or project each printed line belongs to.

The model reads the résumé; this reads the page it was read from, so the
clean-up in resume_parser can put back what the model left out where it was
printed, and never file one section's lines under another. Plain text in,
nothing from the model or the network.
"""
import bisect
import re
from collections import Counter

from app.services.plain_text import _BULLETS, plain_text

LINKS_MARK = "Hyperlinks found in this document"

# ── Bullets ─────────────────────────────────────────────────────────────────
#
# A PDF prints a bullet as whatever its font draws: Symbol and Wingdings
# glyphs arrive as private-use characters, ReportLab's as a DEL on a line of
# its own, Word's second-level ones as the letter "o" or "§". Read as "•",
# each is a bullet to the model and to the clean-up alike. The private-use
# ones are named one by one: the phone and envelope icons of a contact line
# are private-use characters too.
_FONT_BULLETS = "\x7f\x95"
# Bullets whose encoding broke: "â€¢", "â—", "âž¢" opening a line.
_BROKEN_BULLET = re.compile(r"^([ \t]*)â(?:€¢|—\S?|ž¢?|–ª?)[ \t]*", re.M)
_BROKEN_SPACE = re.compile(r"Â(?=\s|$)|â€‹")
_FONT_BULLET = re.compile(f"^([ \t]*)[{_FONT_BULLETS}]+[ \t]*", re.M)
_INLINE_FONT_BULLET = re.compile(f"[ \t]*[{_FONT_BULLETS}][ \t]*")
_LETTER_BULLETS = {"o": 3, "v": 3, "q": 3, "§": 2, "Ø": 2, "ü": 2}
# "– Developed…": a long dash opening a line of words is a bullet's dash.
_DASH_BULLET = re.compile(r"^([ \t]*)[–—][ \t]+(?=[A-Za-z])", re.M)
# A bullet alone on its line: its text is the next line.
_LONE_BULLET = re.compile(rf"^([ \t]*[{_BULLETS}])[ \t]*\n(?=[ \t]*[^\s{_BULLETS}])", re.M)


def tidy_bullets(text: str) -> str:
    """*text* with every printed bullet a "•" opening its own line's text."""
    body, mark, links = text.partition(LINKS_MARK)
    body = body.replace("", " ")
    body = _BROKEN_BULLET.sub(r"\1• ", body)
    body = _FONT_BULLET.sub(r"\1• ", body)
    body = _INLINE_FONT_BULLET.sub(" ", body)
    for letter, least in _LETTER_BULLETS.items():
        pattern = re.compile(rf"^([ \t]*){re.escape(letter)}[ \t]+(?=[A-Z0-9])", re.M)
        if len(pattern.findall(body)) >= least:
            body = pattern.sub(r"\1• ", body)
    body = _DASH_BULLET.sub(r"\1- ", body)
    return _LONE_BULLET.sub(r"\1 ", body) + mark + links


# A list marker opening a line: a bullet symbol (➢, •), a dash or star, or
# "1." / "1)".
LIST_MARK = re.compile(rf"^[ \t]*(?:[{_BULLETS}][ \t]*|(?:[-*]|\d{{1,2}}[.)])[ \t]+)", re.MULTILINE)


# ── Headings ────────────────────────────────────────────────────────────────

# A section heading printed in title case ("Highlights", "Personal Profile",
# "Academic Overview"): the whole line one of these names. is_heading reads
# only capitals or a closing colon, and many résumés print neither. Names
# that are as often a skill or a point of their own ("Research", "Training
# Delivery", "Technologies") are left out.
_SECTION_NAMES = (
    r"(skill |career |key |professional |core |selected )?highlights|summary of (qualifications|experience|skills)|"
    r"((key|core|career|notable|major|professional|academic|personal) )?(accomplishments?|achievements?)|"
    r"(accomplishments?|achievements?|awards?|hono(u)?rs?|recognitions?|accolades)"
    r"(,? ?(and|&|/) ?(accomplishments?|achievements?|awards?|hono(u)?rs?|recognitions?|certifications?|activities))?|"
    r"(professional )?certifications?(( and| &|,) (licen[cs]es|courses?|trainings?|awards?|achievements?|workshops?))?|"
    r"(courses?|trainings?|workshops?)( and| &) certifications?|certificates?|certification courses?|"
    r"licen[cs]es(( and| &) certifications)?|"
    r"interests|(personal )?interests(( and| &) hobbies)?|hobbies(( and| &) interests)?|areas? of interests?|"
    r"(core |key |technical |professional |computer |software |it |soft |personal |interpersonal |functional |other |additional |relevant )*"
    r"(skills?( ?sets?| summary| profile| matrix)?|competenc(y|ies)|proficienc(y|ies)|expertise)|"
    r"skills (and|&) (abilities|expertise|competencies|tools|technologies|certifications)|"
    r"areas? of expertise|tools (and|&) technologies|technologies (and|&) tools|technical (summary|knowledge|profile)|"
    r"core qualifications|"
    r"volunteer(ing)?( experience| work| activities)?|leadership( experience| roles?)?|positions? of responsibility|"
    r"((extra|co).?curricular )?activities|languages?( known| skills?| proficiency| spoken)?|training|trainings|"
    r"trainings? (attended|undertaken|programs?|programmes?)|workshops? attended|courses|"
    r"(relevant )?coursework|education(al)?(( and| &) training)?|"
    r"(academic|educational|education) (overview|profile|details?|background|qualifications?|credentials?|records?|history|summary|information|credential)|"
    r"academics?|qualifications?|"
    r"(professional |work |relevant |industry |it |industrial |job |corporate |total |employment |research |teaching )?experiences?|"
    r"(professional|work|job) (experience )?(details|history)|experience (details|summary)|"
    r"work history|employment( history| details| record)?|career history|internships?( experience| details)?|"
    r"(professional |career |executive |profile |personal |work )?summary|(career |professional )?objectives?|"
    r"(professional |career |executive )profile|profile|about me|professional (overview|synopsis|background)|career (overview|synopsis|snapshot)|"
    r"((academic|personal|key|major|professional|client|work|selected|notable|relevant|college|mini|main|other) )*projects?"
    r"( details| experience| work| undertaken| handled| summary| profile)?|"
    r"((professional|academic) )?(affiliations?|memberships?)(( and| &) (affiliations?|memberships?))?|"
    r"publications?(( and| &) patents?)?|patents?|additional information|"
    r"personal (details?|information|info|profile|data|particulars|bio)|bio.?data|"
    r"declaration|self.?declaration|disclaimer|references?|(key |personal |my )?strengths?|"
    r"contact( me| details| info| information| us)?"
)
SECTION_NAME = re.compile(rf"^({_SECTION_NAMES})$", re.I)
_LETTER_SPACED = re.compile(r"^(?:\S(?: |$)){4,}$")


def heading_name(line: str) -> str:
    """The line as a heading reads: spaces single, no closing colon or rule,
    "E D U C A T I O N" as one word."""
    name = line.strip(" \t:.-–—_|*•·#=")
    if _LETTER_SPACED.match(name.replace("  ", " ") + " "):
        name = " ".join(w.replace(" ", "") for w in re.split(r" {2,}", name))
    return " ".join(name.split())


def is_section_name(line: str) -> bool:
    return (len(line) <= 60 and not (LIST_MARK.match(line) and not line.isupper())
            and bool(SECTION_NAME.match(heading_name(line))))


# A personal detail's label alone on its line, its value on the next: it ends
# the section above. Not a section's name: the ATS check reads those.
_DETAIL = re.compile(r"^(date of birth|d\.?o\.?b\.?|gender|nationality|marital status|(father|mother)['’]?s name)$", re.I)

# Headings a résumé may bullet like the points below them.
_DUTIES = re.compile(r"responsibilit|dut(y|ies)", re.I)


def is_heading(line: str) -> bool:
    """A heading line: short, and in capitals or ending with a colon
    ("KEY RESPONSIBILITIES.", "Roles & Responsibilities:")."""
    letters = [c for c in line if c.isalpha()]
    # Two letters at least: a stray glyph a PDF prints alone on a line ("�")
    # isn't a heading, and read as one it hid the section it sat in.
    if len(letters) < 2 or len(line) > 60 or len(line.split()) > 6:
        return False
    upper = sum(c.isupper() for c in letters) / len(letters)
    return upper > 0.8 or line.endswith(":")


# ── Dates ───────────────────────────────────────────────────────────────────

_MONTH = r"(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?,?"
# "July 2011", "06/2019", "2021", "May ‘24", "September(2022)".
_WHEN = rf"(?:(?:{_MONTH}\s*\(?\s*|\d{{1,2}}\s*[/.-]\s*)?(?:19|20)\d{{2}}\)?|{_MONTH}\s*['‘’]\s*\d{{2}})"
_STILL = r"(?:till\s+|up\s*to\s+)?(?:present|current(?:ly)?|now|date|today|ongoing|continuing)"
# "July 2011 to November 2012", "Jan 2020 – Present", "July 2024 to till date".
DATE_RANGE = re.compile(rf"\b{_WHEN}\s*(?:-|–|—|to|until|till)\s*(?:{_WHEN}|{_STILL})(?![a-z])", re.I)
# A role still held, as printed: "Present", "till date", or a date left open
# ("Since 2022", "2022 onwards", "Jan 2022 –").
STILL_HELD = re.compile(
    r"\b(?:present|current|currently|now|ongoing|till\s+date|to\s+date|today|continuing|onwards?)\b"
    rf"|\b(?:since|from)\s*:?\s*{_WHEN}(?!\s*(?:-|–|—|to\b|until|till))"
    rf"|{_WHEN}\s*(?:-|–|—|to)\s*[).,|]?\s*$", re.I)
ONE_DATE = re.compile(rf"\b{_WHEN}(?![\w])", re.I)
YEAR = re.compile(r"\b(?:19|20)\d{2}\b")


# ── Points ──────────────────────────────────────────────────────────────────

# "Tools: Burp Suite, …", "Date of Birth: 01 Jan 2003": a label and what it
# holds. One opening a line starts something new; it never carries on the
# line above. The colon of a time or a web address isn't a label's.
LABELLED = re.compile(r"^[A-Z][A-Za-z'’&/+-]*(?: [A-Za-z&/+'’()-]+){0,5}\s*:(?!//)(?=\s*\S)")
_JOINS_ON = re.compile(r"(?:[,&/+(-]|\b(?:and|or|of|the|a|an|in|on|for|to|with|by|from|as|at|using|including|via))$", re.I)


def carries_on(previous: str, line: str, marked: bool, widest: int) -> bool:
    """Whether *line* is the rest of the point whose last line is *previous*.

    A wrapped line opens in lower case, or the line before it stopped in the
    middle: on a comma or a joining word, or at the column's edge. A line
    that is a label, or one after a short finished line, is something else —
    everything after a section's last bullet used to be read as part of it
    (a date of birth and a father's name became a certification).
    *widest* is the longest line printed around here."""
    previous = previous.rstrip()
    if line[:1].islower() and not re.match(r"^[a-z]+[a-z.]*\s*:", line):
        # An unbulleted line's next one in lower case after a full stop.
        return marked or not previous.endswith((".", "!", "?", ";"))
    if _JOINS_ON.search(previous) and (marked or not previous.endswith(",") or len(previous) >= min(0.6 * widest, 60)):
        return True
    if LABELLED.match(line):
        return False
    if previous.endswith((".", "!", "?", ";")):
        # A second sentence of the same bullet, its first line full.
        return marked and len(previous) >= 0.8 * widest and len(previous) >= 60
    return len(previous) >= 0.75 * widest if marked else len(previous) > 80


def _words(text: str) -> list[str]:
    return re.findall(r"[a-z0-9]+", plain_text(text).lower())


def bigrams(text: str) -> set[tuple[str, str]]:
    words = _words(text)
    return set(zip(words, words[1:])) or {(w, "") for w in words}


def padded(text: str) -> str:
    """Its words, single-spaced and lower-case, a space at each end: one
    text holds another as whole words when its padded form does."""
    return f" {' '.join(_words(text))} "


def squash(text: str) -> str:
    """Letters and digits only: "S k e t c h i n g" reads as "Sketchify"."""
    return re.sub(r"[^a-z0-9]+", "", plain_text(text).lower())


def strings_of(value) -> list[str]:
    if isinstance(value, str):
        return [value]
    if isinstance(value, dict):
        return [s for v in value.values() for s in strings_of(v)]
    if isinstance(value, list):
        return [s for v in value for s in strings_of(v)]
    return []


# ── Which entry a line belongs to ───────────────────────────────────────────

_MAX_ENTRIES = 250          # work stays in step with the text on any upload
_COMMON_PAIR = 40           # a word pair in more entries than this says nothing


class Entry:
    """A job, a project inside one, or a standalone project."""
    __slots__ = ("kind", "data", "keys", "pairs", "body", "header", "job", "lines")

    def __init__(self, kind: str, data: dict, keys: list[str], job: "Entry | None" = None):
        self.kind, self.data, self.job = kind, data, job
        self.keys = [k for k in (padded(k) for k in keys if isinstance(k, str)) if len(k) > 4]
        own = {k: v for k, v in data.items() if k != "projects" or kind != "job"}
        self.pairs = set().union(*(bigrams(s) for s in strings_of(own)), set())
        self.body = set().union(*(bigrams(s) for s in strings_of(data.get("bullets"))))
        self.header: int | None = None   # the line its title or name is printed on
        self.lines: list[int] = []       # where its points are printed


def entries_of(data: dict) -> list[Entry]:
    out: list[Entry] = []
    for job in data.get("experience") or []:
        if not isinstance(job, dict):
            continue
        entry = Entry("job", job, [job.get("title"), job.get("company")])
        out.append(entry)
        for p in job.get("projects") or []:
            if isinstance(p, dict):
                out.append(Entry("job_project", p, [p.get("name"), p.get("client")], entry))
    for p in data.get("projects") or []:
        if isinstance(p, dict):
            out.append(Entry("project", p, [p.get("name")]))
    return out[:_MAX_ENTRIES]


class Point:
    """A printed point or line: where it starts, its text joined up, whether
    it had a bullet, and the entry its words were read into."""
    __slots__ = ("line", "last", "text", "marked", "pairs", "entry")

    def __init__(self, line: int, text: str, marked: bool):
        self.line = self.last = line
        self.text, self.marked = text, marked
        self.pairs: set = set()
        self.entry: Entry | None = None


class Layout:
    """The printed lines, their points, and each entry's place among them."""

    def __init__(self, raw_text: str, data: dict, settled: frozenset[int] = frozenset()):
        # Lines already read into place: no heading, and no point of any
        # section's (resume_certificates).
        self.settled = settled
        # "Description: Â": a no-break space whose encoding broke, which kept
        # the label from reading as one.
        self.lines = [_BROKEN_SPACE.sub(" ", ln).strip() for ln in raw_text.split(LINKS_MARK)[0].splitlines()]
        self.padded = [padded(ln) for ln in self.lines]
        self._heading_above: list[int] = []
        above = -1
        for i, line in enumerate(self.lines):
            # "Key Achievements" inside a project doesn't end the Projects.
            if is_section_name(line) and not re.search(r"achievement|accomplish|highlight", line, re.I):
                above = i
            self._heading_above.append(above)
        self.capital_points = self._points_in_capitals()
        self.entries = entries_of(data)
        self.points = self._read_points()
        self.point_at = {p.line: p for p in self.points}
        self._anchor()
        self._find_headers()
        self.headers = {e.header: e for e in reversed(self.entries) if e.header is not None}
        self._drop_strays()
        events = [(e.header, e) for e in self.entries if e.header is not None]
        events += [(p.line, p.entry) for p in self.points if p.entry is not None]
        self.events = sorted(events, key=lambda ev: ev[0])
        self._event_lines = [line for line, _ in self.events]

    def widest_near(self, i: int) -> int:
        return max((len(ln) for ln in self.lines[max(0, i - 8):i + 9]), default=0)

    def breaks(self, line: str) -> bool:
        return not line or is_heading(line) or is_section_name(line) or bool(_DETAIL.match(heading_name(line)))

    def breaks_at(self, i: int) -> bool:
        return i not in self.carried and not self._no_heading(i) and self.breaks(self.lines[i])

    def _no_heading(self, i: int) -> bool:
        return i in self.settled or i in self.capital_points

    def _points_in_capitals(self) -> set[int]:
        """Bulleted lines in capitals that are points of a list, not
        headings: "• MITRE" between "• Red Teaming" and "• Penetration
        Testing". The line beside each opens with the same bullet. A
        section's own name, a "KEY RESPONSIBILITIES" and a line ending in a
        colon are headings with a bullet or without."""
        printed = [i for i, line in enumerate(self.lines) if line]
        marks = [(m.group().strip() if (m := LIST_MARK.match(self.lines[i])) else "") for i in printed]
        out: set[int] = set()
        for k, i in enumerate(printed):
            line = self.lines[i]
            if (not marks[k] or marks[k][:1].isdigit() or line.endswith(":") or not is_heading(line)
                    or is_section_name(line) or _DUTIES.search(line)):
                continue
            if marks[k] in (marks[k - 1] if k else "", marks[k + 1] if k + 1 < len(marks) else ""):
                out.add(i)
        return out

    def _read_points(self) -> list[Point]:
        points: list[Point] = []
        current: Point | None = None
        self.carried: set[int] = set()   # capitals that only finish the line above
        previous = ""
        for i, line in enumerate(self.lines):
            if i in self.settled:
                current, previous = None, line
                continue
            if not line:
                # A blank line inside a bullet's text is a page break's; it
                # carries on only in lower case.
                continue
            if (current is not None and current.marked and self.breaks(line) and not self._no_heading(i)
                    and not is_section_name(line)
                    and not line.endswith(":") and _JOINS_ON.search(previous)):
                # "…up to and including Server 2012," / "SCO UNIX"
                current.text += " " + line
                current.last = i
                self.carried.add(i)
            elif self.breaks(line) and not self._no_heading(i):
                current = None
            elif LIST_MARK.match(line):
                current = Point(i, LIST_MARK.sub("", line, count=1), True)
                points.append(current)
            elif current is not None and carries_on(previous, line, current.marked, self.widest_near(i)):
                current.text += " " + line
                current.last = i
            else:
                current = Point(i, line, False)
                points.append(current)
            previous = line
        for p in points:
            p.pairs = bigrams(p.text)
        return points

    def _anchor(self) -> None:
        """Each point's entry: the one most of its word pairs were read into."""
        index: dict[tuple[str, str], list[int]] = {}
        for n, entry in enumerate(self.entries):
            for pair in entry.pairs:
                index.setdefault(pair, []).append(n)
        last: int | None = None
        for p in self.points:
            if len(p.pairs) < 3:
                continue
            hits: Counter[int] = Counter()
            for pair in p.pairs:
                owners = index.get(pair, ())
                if len(owners) <= _COMMON_PAIR:
                    hits.update(owners)
            if not hits:
                continue
            best = max(hits.values())
            if best / len(p.pairs) < 0.5:
                continue
            # A point two entries share ("Worked with the team…") is the one
            # being read through here.
            tied = [n for n, c in hits.items() if c == best]
            n = last if last in tied else min((t for t in tied if last is None or t >= last), default=min(tied))
            p.entry = self.entries[n]
            # Its points, not its header, dates or tech line.
            if len(p.pairs & p.entry.body) * 2 >= len(p.pairs):
                p.entry.lines.append(p.line)
            last = n

    def _find_headers(self) -> None:
        """The line each entry's title or name is printed on: just above its
        first point, or — with no points — the first line that prints it."""
        owner_at = {p.line: p.entry for p in self.points if p.entry is not None}
        # A project's header first: a job with only projects starts above them.
        for entry in sorted(self.entries, key=lambda e: e.kind == "job"):
            inner = [e for e in self.entries if e.job is entry]
            own = {id(entry), *map(id, inner)}
            firsts = sorted(entry.lines[:10] + [e.header for e in inner if e.header is not None])
            if not entry.keys:
                continue
            # From its first point up — or, when a line elsewhere only reads
            # like its point (a summary's), from the next.
            entry.header = next((h for first in firsts[:10] if (h := self._header_above(first, entry, own, owner_at)) is not None), None)
            if entry.header is not None:
                entry.lines = [i for i in entry.lines if i > entry.header]
                for p in self.points:
                    if p.entry is entry and p.line < entry.header:
                        p.entry = None
        taken = {e.header for e in self.entries if e.header is not None}
        for entry in self.entries:
            if entry.header is not None or entry.lines or not entry.keys:
                continue
            # All of its keys on one line or the next; else its first key.
            hit = None
            for i, pad in enumerate(self.padded):
                if i in taken or not any(k in pad for k in entry.keys) or not self.prints_header(i, entry):
                    continue
                near = pad + (self.padded[i + 1] if i + 1 < len(self.padded) else "")
                if all(k in near for k in entry.keys):
                    hit = i
                    break
            entry.header = hit
            if hit is not None:
                taken.add(hit)

    def section_at(self, i: int) -> tuple[str, int]:
        """The section heading the line *i* stands under, and its line."""
        k = self._heading_above[i]
        return (heading_name(self.lines[k]), k) if k >= 0 else ("", 0)

    def belongs_to_another(self, i: int, entry: Entry) -> bool:
        point = self.point_at.get(i)
        if point is not None and (point.marked or (point.entry is not None and point.entry is not entry)):
            return True
        header = self.headers.get(i)
        return header is not None and header is not entry

    def _drop_strays(self) -> None:
        """A point that only reads like an entry's, standing under another
        entry's header, isn't that entry's: two jobs with like duties."""
        at = sorted(self.headers)
        for p in self.points:
            if p.entry is None or p.entry.header is None:
                continue
            k = bisect.bisect_right(at, p.line)
            above = self.headers[at[k - 1]] if k else None
            if above is None or above is p.entry or above.job is p.entry or above.header == p.entry.header:
                continue
            if p.line in p.entry.lines:
                p.entry.lines.remove(p.line)
            p.entry = None

    def prints_header(self, i: int, entry: Entry) -> bool:
        """Whether the line prints the entry's title or name as its header —
        all of them, or one with its dates, or little else. A highlight that
        opens with a job's title ("Detective assigned to Health…") doesn't."""
        line, pad = self.lines[i], self.padded[i]
        held = [k for k in entry.keys if k in pad]
        words = len(pad.split())
        if not held or not words or len(line.split()) > 20:
            return False
        if len(held) == len(entry.keys) > 1 or (YEAR.search(line) and not LIST_MARK.match(line)):
            return True
        covered = sum(len(k.split()) for k in held) / words
        return covered >= (0.6 if LIST_MARK.match(line) else 0.4)

    def _header_above(self, first: int, entry: Entry, own: set[int], owner_at: dict) -> int | None:
        found = None
        # A few lines up: a tech line or a date may sit between. Blank lines
        # aren't counted: a PDF can print one after every line ("Project 1:"
        # stood fourteen above its points), up to a limit of their own.
        printed = 0
        for i in range(first, max(-1, first - 30), -1):
            printed += bool(self.lines[i])
            if printed > 12:
                break
            other = owner_at.get(i)
            if other is not None and id(other) not in own:
                break
            if found is not None and found - i > 3:
                break
            if self.prints_header(i, entry):
                found = i
            elif is_section_name(self.lines[i]):
                break
        return found

    def next_event(self, i: int) -> Entry | None:
        """The entry the next header or point below the line *i* belongs to."""
        k = bisect.bisect_right(self._event_lines, i)
        return self.events[k][1] if k < len(self.events) else None

    def owner(self, i: int, since: int) -> Entry | None:
        """The entry the line *i* was printed under: the last one whose
        header or point stands above it, at or after line *since* (its
        section's heading)."""
        k = bisect.bisect_right(self._event_lines, i)
        if k == 0:
            return None
        line, entry = self.events[k - 1]
        return entry if line >= since else None

    def insert(self, entry: Entry, new: list[tuple[int, str]]) -> None:
        """Puts left-out points among the entry's own, in printed order."""
        bullets = entry.data.get("bullets")
        bullets = list(bullets) if isinstance(bullets, list) else []
        placed: list[tuple[float, str]] = []
        own = [p for p in self.points if p.entry is entry][:300]
        last = float(entry.header if entry.header is not None else -1)
        for b in bullets:
            pairs = bigrams(b)
            best = max(own, key=lambda p: len(p.pairs & pairs), default=None) if len(bullets) <= 300 else None
            if best is not None and len(best.pairs & pairs) * 2 >= len(pairs):
                last = max(last, float(best.line))
            placed.append((last, b))
        # Stable: printed order for the new ones, the entry's own order kept.
        have = {squash(b) for b in bullets}
        for line, text in sorted(new):
            if squash(text) in have:
                continue
            have.add(squash(text))
            at = next((k for k, (where, _) in enumerate(placed) if where > line), len(placed))
            placed.insert(at, (float(line), text))
        entry.data["bullets"] = [b for _, b in placed]
