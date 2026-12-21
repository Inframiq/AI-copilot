"""Each certificate with what the page prints under it.

The model reads a certificate's name and leaves out who gave it, when, and
the topics listed below it. Those lines then read as certificates of their
own ("Nmap", "INE Security - July 2026"), one ran on into the next
certificate's name, and "MITRE", in capitals, passed for a section heading.

Here the lines printed under a certificate join it, in the form the Profile
writes one: "eJPTv2 - INE Security (Jul 2026): Nmap, Privilege Escalation".
Only what the page prints under that name: a line that may be a certificate
of its own is left for the parser's own check (_points_left_out).
"""
import re
from typing import Callable

from app.services.plain_text import plain_text
from app.services.resume_layout import (
    DATE_RANGE, LIST_MARK, ONE_DATE, Layout, carries_on, is_section_name, padded, squash, strings_of,
)

# Words of a certificate's own name: a line holding one isn't who issued the
# certificate above it. "Google Career Certificates" is an issuer.
_NAME_WORD = re.compile(
    r"\b(certified|certificate|certification|diploma|fundamentals|practitioner|bootcamp|masterclass|nanodegree|"
    r"specialization|course|training|workshop|introduction|essentials)\b", re.I)
_ISSUED_BY = re.compile(
    r"^(?:(?:issued|offered|provided|awarded|conducted|certified) by|(?:issuer|issuing (?:organi[sz]ation|authority|body)|provider)\s*[:\-–])\s*:?\s*", re.I)
_ISSUERS = re.compile(
    r"^(?:coursera|udemy|edx|nptel|swayam|udacity|pluralsight|datacamp|codecademy|freecodecamp|skillshare|simplilearn|upgrad|"
    r"great learning|internshala|geeksforgeeks|hackerrank|kaggle|forage|linkedin(?: learning)?|infosys(?: springboard)?|tcs ion|"
    r"ine(?: security)?|cyberwarfare(?: labs)?|offsec|offensive security|ec[- ]council|comptia|\(?isc\)?(?:2|²)|isaca|sans(?: institute)?|"
    r"giac|tryhackme|hack ?the ?box|fortinet|palo alto networks|juniper(?: networks)?|vmware|red hat|(?:the )?linux foundation|"
    r"cisco(?: networking academy)?|aws|amazon(?: web services)?|google(?: cloud| career certificates| digital garage)?|"
    r"microsoft(?: learn)?|ibm(?: skillsbuild)?|meta|oracle(?: university)?|hubspot(?: academy)?|salesforce(?: trailhead)?|"
    r"pmi|project management institute|scrum alliance|scrum\.org|nasscom|nielit)$", re.I)
_CREDENTIAL = re.compile(r"\bcredential\s*(?:id|no\.?|number)\s*[:#\-]?\s*[A-Za-z0-9][\w-]*", re.I)
_VALIDITY = re.compile(rf"\b(?:expir\w+|valid (?:till|until|through|upto|up to))\s*(?:on|:)?\s*{ONE_DATE.pattern}", re.I)
_LINK_TEXT = re.compile(r"^\W*(?:(?:view|show|see|verify)(?: the| my)? )?(?:certificate|credential)s?(?: link| url)?\W*$", re.I)
_TOPICS = re.compile(
    r"^(?:(?:key |main )?(?:skills|topics|modules|tools)(?: (?:covered|gained|learn(?:ed|t)|include[ds]?|used))?|covered|coverage)\s*:\s*", re.I)
_CELL = re.compile(r"\s*[|•·;]\s*|\s+[-–—]\s+|,\s+|\s{3,}")
_SEPARATED = re.compile(r"[|•·,;(]|\s[-–—]\s|\s{3,}")
_EDGES = " \t,;:|•·-–—"
_EMPTY_BRACKETS = re.compile(r"\(\s*(?:\|\s*)*\)")
_TO = re.compile(r"\s*(?:-|–|—|\b(?:to|until|till)\b)\s*", re.I)

MAX_LINE = 400          # past any certificate's line: prose, or a crafted upload
MAX_LINES = 400         # in one section
MAX_CERTIFICATES = 60   # work stays in step with the text on any upload


class _Certificate:
    __slots__ = ("line", "at", "name", "issuers", "details", "topics", "whole")

    def __init__(self, line: int, at: int | None, name: str, whole: bool):
        self.line, self.at, self.name, self.whole = line, at, name, whole
        self.issuers: list[str] = []
        self.details: list[str] = []
        self.topics: list[str] = []

    def add(self, line: str, tidy_date) -> None:
        issuers, details = _who_and_when(line, tidy_date)
        self.issuers += issuers
        self.details += details

    def text(self) -> str:
        """The certificate in one line, nothing its name already says added."""
        text = self.name
        issuer = ", ".join(i for i in self.issuers if padded(i) not in padded(text))
        if issuer:
            text += f" - {issuer}"
        details = [d for d in dict.fromkeys(self.details) if not _says(text, d)]
        if details:
            text += f" ({', '.join(details)})"
        have, listed = padded(text), {}
        for topic in self.topics:
            listed.setdefault(padded(topic), topic)
        topics = [topic for pad, topic in listed.items() if pad not in have]
        if topics:
            text += ": " + ("; " if any("," in t or len(t.split()) > 8 for t in topics) else ", ").join(topics)
        return text


def _says(text: str, detail: str) -> bool:
    """Whether the name already gives a date, in any wording ("July 2026")."""
    if padded(detail) in padded(text):
        return True
    years = re.findall(r"\d{4}", detail)
    return bool(ONE_DATE.search(detail)) and bool(years) and all(y in text for y in years)


def _cell(text: str) -> str:
    """One part of a line, without the marks that set it apart."""
    text = text.strip(_EDGES)
    if text.startswith("(") and text.endswith(")") and text.count("(") == 1:
        text = text[1:-1]
    if text.count("(") != text.count(")"):
        text = text.replace("(", " ").replace(")", " ")
    text = re.sub(r"^(?:issued|completed|earned)(?: on| in)?(?!\w)", "", text.strip(_EDGES), flags=re.I)
    return " ".join(text.strip(_EDGES).split())


def _who_and_when(line: str, tidy_date) -> tuple[list[str], list[str]]:
    """(who issued it, its dates and credential number), from one line."""
    text = _ISSUED_BY.sub("", LIST_MARK.sub("", line, count=1).strip(), count=1)
    details: list[str] = []

    def take(pattern: re.Pattern, tidy=lambda s: s) -> None:
        nonlocal text
        details.extend(tidy(m.group().strip(_EDGES + "()")) for m in pattern.finditer(text))
        text = pattern.sub(" | ", text)

    take(_VALIDITY)
    take(_CREDENTIAL)
    take(DATE_RANGE, lambda s: " - ".join(tidy_date(d.strip(_EDGES + "()")) for d in _TO.split(s) if d.strip()))
    take(ONE_DATE, tidy_date)
    # Dates first, however the line orders them.
    details.sort(key=lambda d: bool(re.match(r"expir|valid|credential", d, re.I)))
    cells = map(_cell, _CELL.split(_EMPTY_BRACKETS.sub(" | ", text)))
    return [plain_text(c) for c in cells if any(ch.isalnum() for ch in c)], details


def _is_issuer(line: str, name: str) -> bool:
    """Whether *line*, printed under the certificate *name*, says who issued
    it or when, rather than naming another certificate."""
    if not line or LIST_MARK.match(line) or is_section_name(line) or len(line.split()) > 14:
        return False
    issuers, details = _who_and_when(line, str)
    who = " ".join(issuers)
    if not who:
        return bool(details)
    if _ISSUED_BY.match(line) or _ISSUERS.match(who):
        return True
    if _NAME_WORD.search(who) or not details or ONE_DATE.search(name):
        return False
    return len(who.split()) <= 8 and bool(_SEPARATED.search(line))


def _mark(line: str) -> str:
    """The kind of bullet a line opens with: "" for none, "1" for a number."""
    m = LIST_MARK.match(line)
    return "" if m is None else "1" if m.group().strip()[:1].isdigit() else m.group().strip()


def _rest_of(line: str, name: str) -> str | None:
    """What follows *name* on the line that opens with it; None when the line
    doesn't open with it."""
    words = re.findall(r"\w+", name)
    m = re.match(r"\W*" + r"\W*".join(map(re.escape, words)) + r"(?!\w)[)\]]*", line, re.I) if words else None
    return line[m.end():] if m else None


def _sections(layout: Layout, is_certificates: Callable[[str], bool]) -> list[list[int]]:
    """The printed lines of each certificates section."""
    out: list[list[int]] = []
    current: list[int] | None = None
    for i, line in enumerate(layout.lines):
        if is_section_name(line):
            current = None
            if is_certificates(line):
                out.append(current := [])
        elif len(line) > MAX_LINE:
            current = None
        elif line and current is not None:
            current.append(i)
    return [section for section in out if len(section) <= MAX_LINES]


def _names(layout: Layout, lines: list[int], certificates: list[str], used: set[int]) -> dict[int, tuple[int, bool]]:
    """Which line prints which of the certificates read: line → (its place in
    the list, whether the name is all the line says). A line that prints a
    name alone comes first, then one that opens with it, then a name read
    from two lines."""
    found: dict[int, tuple[int, bool]] = {}
    # Each line and name made ready once: this is names × lines.
    texts = [LIST_MARK.sub("", layout.lines[i], count=1) for i in lines]
    pads = [padded(t) for t in texts]
    squashed = [squash(t) for t in texts]

    by_word: dict[str, list[int]] = {}
    for k, pad in enumerate(pads):
        if pad.strip():
            by_word.setdefault(pad.split()[0], []).append(k)

    def look(says: Callable[[int, str, str], bool | None]) -> None:
        for n, name in enumerate(certificates):
            if n in used:
                continue
            pad = padded(name)
            # Only the lines that open with its first word.
            for k in by_word.get(pad.split()[0] if pad.strip() else "", ()):
                i = lines[k]
                if i not in found and (whole := says(k, name, pad)) is not None:
                    found[i] = (n, whole)
                    used.add(n)
                    break

    def two_lines(k: int, name: str, pad: str) -> bool | None:
        if not pads[k].strip() or len(pads[k]) >= len(pad) or not pad.startswith(pads[k]) or k + 1 >= len(lines):
            return None
        below = " ".join(pads[k + 1:k + 3]).split()
        # Its date may have been tidied: "July" read as "Jul".
        return True if all(any(b.startswith(w) for b in below) for w in pad[len(pads[k]):].split()) else None

    by_text: dict[str, list[int]] = {}
    for k, text in enumerate(squashed):
        by_text.setdefault(text, []).append(k)
    for n, name in enumerate(certificates):
        text = squash(name)
        if n not in used and text and (at := next((k for k in by_text.get(text, ()) if lines[k] not in found), None)) is not None:
            found[lines[at]] = (n, True)
            used.add(n)
    look(lambda k, name, pad: False if pads[k].startswith(pad) and _rest_of(texts[k], name) else None)
    look(two_lines)
    return found


def certificates_with_their_details(
    layout: Layout, data: dict, is_certificates: Callable[[str], bool],
    known_skills: frozenset[str], tidy_date: Callable[[str], str],
) -> frozenset[int]:
    """Puts each certificate's issuer, date and topics beside its name in
    data["certifications"], and adds one the model left out whose issuer is
    printed under it. The lines used: nothing else is to read them."""
    read = [c for c in data.get("certifications") or [] if isinstance(c, str) and c.strip()]
    if len(read) > MAX_CERTIFICATES:
        return frozenset()
    lines, used, settled = layout.lines, set(), set()
    everything = "\n".join(padded(s) for s in strings_of(data))
    drop: set[int] = set()
    texts = dict(enumerate(read))
    added: list[tuple[int | None, str]] = []   # (the one it follows, its text)
    previous: int | None = None

    for section in _sections(layout, is_certificates):
        named = _names(layout, section, read, used)

        def names_its_own(k: int) -> bool:
            """A line the model didn't read, its issuer on the next: a
            certificate all the same."""
            i = section[k]
            line = lines[i]
            return (k + 1 < len(section) and section[k + 1] not in named and not LIST_MARK.match(line)
                    and any(c.isupper() for c in line.split()[0]) and len(line.split()) <= 14 and not line.endswith((".", ":", ","))
                    and not _is_issuer(line, "") and _is_issuer(lines[section[k + 1]], line)
                    and padded(line) not in everything)

        current: _Certificate | None = None
        found: list[_Certificate] = []
        last = ""          # the topic's last line, while one may carry on
        group: tuple[int, str] | None = None
        # "Cisco" over "• CCNA" and "• CCNP": who issued the ones below it.
        grouped = bool(section) and _heads_a_group(lines, section, 0) and section[0] not in named
        for k, i in enumerate(section):
            line = lines[i]
            if grouped and i not in named and _heads_a_group(lines, section, k):
                group, current = (i, plain_text(line).strip(_EDGES)), None
                continue
            text = LIST_MARK.sub("", line, count=1).strip()
            at, whole = named.get(i, (None, False))
            # "Nmap", listed under a certificate that has its issuer, is a
            # topic even when it was read as a certificate too.
            if (at is not None and whole and current is not None and current.issuers and _mark(line)
                    and _mark(line) != _mark(lines[current.line]) and text.rstrip(".").lower() in known_skills):
                drop.add(at)
                at = None
            if at is not None or names_its_own(k):
                current = _Certificate(i, at, read[at] if at is not None else plain_text(text), whole or at is None)
                found.append(current)
                last = ""
                if group is not None and _mark(line):
                    current.issuers.append(group[1])
                    settled.add(group[0])
                if at is not None and not whole:
                    rest = (_rest_of(text, read[at]) or "").strip(_EDGES)
                    if _is_issuer(rest, read[at]):
                        current.add(rest, tidy_date)
                        current.whole = True
                if current.whole:
                    settled.add(i)
                continue
            if current is None or not current.whole:
                continue
            marked = bool(_mark(line))
            if _LINK_TEXT.match(line) or not any(c.isalnum() for c in text):
                pass
            elif not marked and not current.topics and padded(text) in padded(current.name):
                pass                                      # its name, wrapped
            elif not marked and not current.topics and _is_issuer(line, current.name):
                current.add(line, tidy_date)
            elif marked and _mark(line) != _mark(lines[current.line]) and not _own_certificate(text):
                current.topics.append(plain_text(text).rstrip(". "))
                last = line
                settled.add(i)
                continue
            elif not marked and last and carries_on(last, line, True, layout.widest_near(i)):
                current.topics[-1] += " " + plain_text(text).rstrip(". ")
                last = line
                settled.add(i)
                continue
            elif not marked and _TOPICS.match(text):
                current.topics.append(plain_text(_TOPICS.sub("", text)).rstrip(". "))
            elif not marked and current.issuers and text.endswith(".") and len(text.split()) >= 5 and not _own_certificate(text):
                current.topics.append(plain_text(text).rstrip(". "))
            else:
                current = None
                continue
            last = ""
            settled.add(i)
        for cert in found:
            if cert.at is None:
                added.append((previous, cert.text()))
            else:
                texts[cert.at], previous = cert.text(), cert.at

    out = [text for after, text in added if after is None]
    for n in range(len(read)):
        if n not in drop:
            out.append(texts[n])
        out += [text for after, text in added if after == n]
    data["certifications"] = out
    return frozenset(settled)


def _heads_a_group(lines: list[str], section: list[int], k: int) -> bool:
    """Whether the line is an issuer's name alone, over a bulleted list."""
    line = lines[section[k]]
    return (not _mark(line) and bool(_ISSUERS.match(line.strip(_EDGES)))
            and k + 1 < len(section) and bool(_mark(lines[section[k + 1]])))


def _own_certificate(text: str) -> bool:
    """Whether a bulleted line reads as a certificate, not a topic of one."""
    return bool(_NAME_WORD.search(text)) or (len(text.split()) <= 10 and bool(ONE_DATE.search(text)))
