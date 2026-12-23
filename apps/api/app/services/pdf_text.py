"""Text out of an untrusted PDF — the part of résumé parsing that touches
the uploaded file.

Imports nothing from the app (no settings, no secrets, no database), only
pypdf and pdfminer: the sandbox worker (app/services/sandbox_worker.py) loads this module
alone, in a separate process that holds none of the API's secrets. Nothing
in the API process should call these on an uploaded file directly — go
through app.services.sandbox.
"""
import io
import re
from typing import NamedTuple

MAX_PDF_PAGES = 50
MAX_TEXT_CHARS = 100_000
# pdfminer reads this many pages for the word check below: a résumé's, and
# few enough to stay well inside the sandbox's time limit on a long PDF.
REFERENCE_PAGES = 6


class _Link(NamedTuple):
    """A hyperlink's destination, plus what the reader saw: the clickable
    text ("GitHub", "Live") and the whole line it sat on. The URL alone
    can't say which project a link belongs to, or whether it is the repo
    or the running app."""
    url: str
    anchor: str = ""
    line: str = ""


def _page_fragments(page) -> list[tuple[float, float, str]]:
    """Every run of text on the page with where it starts, in page space."""
    fragments: list[tuple[float, float, str]] = []

    def visit(text, cm, tm, _font, _size):
        if not text or not text.strip():
            return
        x = tm[4] * cm[0] + tm[5] * cm[2] + cm[4]
        y = tm[4] * cm[1] + tm[5] * cm[3] + cm[5]
        fragments.append((x, y, text.replace("\n", " ")))

    try:
        page.extract_text(visitor_text=visit)
    except Exception:
        return []
    return fragments


# Some PDFs draw a table row (a job's "Company Name · July 2011 to November
# 2012 · Accountant · City, State") as separately placed runs, and pypdf ends
# a line after every one: thirteen lines for one row, and the model then
# lost the dates and whole jobs (the Kaggle résumé set, Qt-made, all 2,484).
# A break between two runs on the same baseline, the second starting right
# where the first ended, isn't a line break; it's taken out. Columns are
# far apart and rows sit at different heights, so they keep their breaks.
SAME_ROW_GAP = 8.0  # points from one run's end to the next one's start
SAME_BASELINE = 0.5


def _page_text(page) -> str:
    """The page's text as pypdf reads it, with the line breaks it puts
    inside a row of side-by-side runs taken out (SAME_ROW_GAP)."""
    runs: list[tuple[str, float, float]] = []

    def visit(text, cm, tm, _font, _size):
        x = tm[4] * cm[0] + tm[5] * cm[2] + cm[4]
        y = tm[4] * cm[1] + tm[5] * cm[3] + cm[5]
        runs.append((text, x, y))

    try:
        plain = page.extract_text(visitor_text=visit) or ""
    except Exception:
        return page.extract_text() or ""
    # Only where the runs are exactly pypdf's text, so nothing else moves.
    if "".join(t for t, _, _ in runs) != plain:
        return plain
    out: list[str] = []
    pending = False
    # Where the last placed run was: pypdf's empty run after each piece of
    # text marks where that text ended.
    last: tuple[float, float] | None = None
    for text, x, y in runs:
        if text == "\n":
            if pending:
                out.append("\n")
            pending = True
            continue
        if not text:
            last = (x, y)
            continue
        if pending:
            same_row = (
                last is not None
                and abs(y - last[1]) <= SAME_BASELINE
                and 0 <= x - last[0] <= SAME_ROW_GAP
            )
            if not same_row:
                out.append("\n")
            elif out and not out[-1][-1:].isspace() and not text[:1].isspace():
                out.append(" ")
            pending = False
        out.append(text)
        last = (x, y)
    if pending:
        out.append("\n")
    return "".join(out)


def _join(fragments) -> str:
    return re.sub(r"\s+", " ", " ".join(t for _, _, t in sorted(fragments))).strip()


def _extract_links(page) -> list[_Link]:
    """PDF hyperlinks (e.g. the word "GitHub" linking to a profile/repo URL)
    never show up in page.extract_text() — it only returns the visible
    anchor text, never the destination. Pulling the URIs straight from the
    page's link annotations lets the parser prompt see the real URL instead
    of just the word "GitHub"/"LinkedIn"/"Portfolio"; the text under each
    link's rectangle, and the line around it, say what it was for."""
    links: list[_Link] = []
    fragments: list[tuple[float, float, str]] | None = None
    for annot_ref in page.get("/Annots") or []:
        try:
            annot = annot_ref.get_object()
            if annot.get("/Subtype") != "/Link":
                continue
            action = annot.get("/A")
            uri = action.get("/URI") if action and action.get("/S") == "/URI" else None
            if not uri:
                continue
            if fragments is None:
                fragments = _page_fragments(page)
            x0, y0, x1, y1 = (float(v) for v in annot.get("/Rect"))
            x0, x1 = min(x0, x1), max(x0, x1)
            y0, y1 = min(y0, y1), max(y0, y1)
            # A run's origin sits on its baseline, just above the rect's
            # bottom edge; a little slack keeps a tight rect from missing it.
            anchor = _join(f for f in fragments if x0 - 2 <= f[0] < x1 - 1 and y0 - 2 <= f[1] <= y1)
            line = _join(f for f in fragments if y0 - 2 <= f[1] <= y1)
            links.append(_Link(str(uri), anchor, line))
        except Exception:
            continue
    return links


def _append_link_hints(text: str, links: list[_Link]) -> str:
    """Same hint block for both PDF and DOCX extraction — see
    _extract_links' docstring for why this exists at all."""
    if not links:
        return text
    seen: set[str] = set()
    unique = [link for link in links if not (link.url in seen or seen.add(link.url))]

    def hint(link: _Link) -> str:
        out = f'- "{link.anchor}" -> {link.url}' if link.anchor and link.anchor != link.url else f"- {link.url}"
        if link.line and link.line != link.anchor:
            out += f' (on the line: "{link.line[:160]}")'
        return out

    return (
        text
        + '\n\nHyperlinks found in this document (the real destination behind clickable '
        + 'text like "GitHub", "LinkedIn" or "Live", with the text it was shown as and the '
        + "line it sat on — match each to the right field by its domain and that line):\n"
        + "\n".join(hint(link) for link in unique)
    )


# ── Hidden text ─────────────────────────────────────────────────────────────
#
# A PDF can carry text no reader sees: drawn in "invisible" mode, fully
# transparent, a fraction of a point tall, off the page, or white on the white
# page. A text extractor reads it all the same, so hidden text is how a
# résumé stuffs in job keywords for the ATS score, or slips the model an
# instruction. It is taken out of the page's drawing instructions before the
# text is read, so nothing downstream — the reader, the left-out net, the
# model — ever sees it.
#
# White is the one that needs care: a dark sidebar with white text on it is
# ordinary design. White text counts as visible when anything was painted
# under it first (a filled shape that isn't white, an image, a shading), and
# when white text makes up more than HIDDEN_WHITE_SHARE of a page, the page
# is taken to be a dark design whose background wasn't seen, and kept.

HIDDEN_MIN_SIZE = 1.0          # points: smaller than this can't be read
HIDDEN_WHITE_SHARE = 0.4
OFF_PAGE_SLIP = 36.0           # points past the page edge still counted on it
_WHITE = 0.95
_IDENTITY = (1.0, 0.0, 0.0, 1.0, 0.0, 0.0)
_SHOW_OPS = (b"Tj", b"TJ", b"'", b'"')
_FILL_OPS = (b"f", b"F", b"f*", b"B", b"B*", b"b", b"b*")
_PATH_END_OPS = (b"S", b"s", b"n") + _FILL_OPS
_MAX_FORM_DEPTH = 4


def _mul(m, n):
    """m × n, PDF's row-vector matrices."""
    return (
        m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3],
        m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3],
        m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5],
    )


def _at(m, x, y):
    return (x * m[0] + y * m[2] + m[4], x * m[1] + y * m[3] + m[5])


def _nums(operands) -> list[float] | None:
    try:
        return [float(o) for o in operands]
    except (TypeError, ValueError):
        return None


def _is_white(colour) -> bool:
    """colour: ("gray", v) / ("rgb", r, g, b) / ("cmyk", c, m, y, k), or None
    when unknown — never counted white."""
    if not colour:
        return False
    kind, *v = colour
    if kind in ("gray", "rgb"):
        return all(x >= _WHITE for x in v)
    if kind == "cmyk":
        return all(x <= 1 - _WHITE for x in v)
    return False


def _space_kind(name, resources) -> str | None:
    """"gray"/"rgb"/"cmyk" for a colour space name, or None when it is some
    other space (Separation, Pattern…) whose white can't be told."""
    plain = {"/DeviceGray": "gray", "/G": "gray", "/DeviceRGB": "rgb", "/RGB": "rgb",
             "/DeviceCMYK": "cmyk", "/CMYK": "cmyk"}
    if str(name) in plain:
        return plain[str(name)]
    try:
        space = resources["/ColorSpace"][name].get_object()
        if isinstance(space, list) and str(space[0]) == "/ICCBased":
            return {1: "gray", 3: "rgb", 4: "cmyk"}.get(int(space[1].get_object()["/N"]))
        if isinstance(space, list) and str(space[0]) in plain:
            return plain[str(space[0])]
    except Exception:
        pass
    return None


def _shown_strings(operator, operands) -> list:
    try:
        if operator == b"TJ":
            return [o for o in operands[0] if isinstance(o, (str, bytes))]
        return [operands[-1]] if operands else []
    except Exception:
        return []


def _blank(operator, operands) -> bool:
    """Only spaces: nothing in it to hide, and taking it out would only run
    the words around it together (Word draws its spaces at 0.48pt)."""
    for s in _shown_strings(operator, operands):
        if isinstance(s, str) and s.strip():
            return False
        if isinstance(s, bytes) and s.strip(b" \t\r\n\x00"):
            return False
    return True


def _shown_chars(operator, operands) -> int:
    try:
        if operator == b"TJ":
            return sum(len(o) for o in operands[0] if isinstance(o, (str, bytes)))
        return len(operands[-1])
    except Exception:
        return 0


class _Scan:
    """One walk over a page's drawing instructions (and the forms it draws),
    noting each text-showing instruction that draws nothing a reader sees."""

    def __init__(self, box):
        self.box = box                     # (llx, lly, urx, ury), the visible page
        self.painted: list[tuple[float, float, float, float]] = []
        self.total = 0
        self.white = 0
        # (operations list, index, why): why is "hidden" or "white"
        self.marks: list[tuple[list, int, str]] = []
        # (the /XObject dict, the form's name in it, its operations, the form)
        self.forms: list[tuple] = []

    def _paint(self, ctm, pts) -> None:
        xs = [p[0] for p in pts]
        ys = [p[1] for p in pts]
        if xs:
            self.painted.append((min(xs), min(ys), max(xs), max(ys)))

    def _image(self, ctm) -> None:
        self._paint(ctm, [_at(ctm, x, y) for x, y in ((0, 0), (1, 0), (0, 1), (1, 1))])

    def _under_paint(self, x, y) -> bool:
        return any(a - 1 <= x <= c + 1 and b - 1 <= y <= d + 1 for a, b, c, d in self.painted)

    def walk(self, ops: list, resources, ctm=_IDENTITY, depth: int = 0) -> None:
        from pypdf.generic import ContentStream  # type: ignore

        gs = {"ctm": ctm, "fill": ("gray", 0.0), "stroke": ("gray", 0.0), "fill_space": "gray",
              "stroke_space": "gray", "ca": 1.0, "CA": 1.0, "mode": 0, "size": 0.0, "lead": 0.0}
        stack: list[dict] = []
        tm = tlm = _IDENTITY
        path: list[tuple[float, float]] = []
        for i, (operands, op) in enumerate(ops):
            if op == b"q":
                stack.append(dict(gs))
            elif op == b"Q":
                if stack:
                    gs = stack.pop()
            elif op == b"cm":
                n = _nums(operands)
                if n and len(n) == 6:
                    gs["ctm"] = _mul(tuple(n), gs["ctm"])
            elif op in (b"g", b"G", b"rg", b"RG", b"k", b"K"):
                n = _nums(operands)
                kind = {b"g": "gray", b"rg": "rgb", b"k": "cmyk"}[op.lower()]
                key = "fill" if op.islower() else "stroke"
                gs[key] = (kind, *n) if n else None
                gs[key + "_space"] = kind
            elif op in (b"cs", b"CS"):
                key = "fill" if op == b"cs" else "stroke"
                kind = _space_kind(operands[0], resources) if operands else None
                gs[key + "_space"] = kind
                gs[key] = (kind, *([0.0] if kind == "gray" else [0.0] * 3 if kind == "rgb"
                                   else [0.0, 0.0, 0.0, 1.0])) if kind else None
            elif op in (b"sc", b"scn", b"SC", b"SCN"):
                key = "fill" if op in (b"sc", b"scn") else "stroke"
                n = _nums(operands)
                kind = gs[key + "_space"]
                size = {"gray": 1, "rgb": 3, "cmyk": 4}.get(kind or "")
                gs[key] = (kind, *n) if n and kind and len(n) == size else None
            elif op == b"gs" and operands:
                try:
                    ext = resources["/ExtGState"][operands[0]].get_object()
                    if "/ca" in ext:
                        gs["ca"] = float(ext["/ca"])
                    if "/CA" in ext:
                        gs["CA"] = float(ext["/CA"])
                except Exception:
                    pass
            elif op in (b"m", b"l"):
                n = _nums(operands)
                if n and len(n) >= 2:
                    path.append(_at(gs["ctm"], n[0], n[1]))
            elif op in (b"c", b"v", b"y"):
                n = _nums(operands) or []
                path += [_at(gs["ctm"], n[j], n[j + 1]) for j in range(0, len(n) - 1, 2)]
            elif op == b"re":
                n = _nums(operands)
                if n and len(n) == 4:
                    x, y, w, h = n
                    path += [_at(gs["ctm"], px, py) for px, py in ((x, y), (x + w, y), (x, y + h), (x + w, y + h))]
            elif op in _PATH_END_OPS:
                if op in _FILL_OPS and not _is_white(gs["fill"]):
                    self._paint(gs["ctm"], path)
                path = []
            elif op == b"sh":
                self.painted.append(self.box)  # paints the whole clip: assume the page
            elif op == b"INLINE IMAGE":
                self._image(gs["ctm"])
            elif op == b"Do" and operands:
                try:
                    xobjects = resources["/XObject"]
                    xobj = xobjects[operands[0]].get_object()
                    if xobj.get("/Subtype") == "/Image":
                        self._image(gs["ctm"])
                    elif xobj.get("/Subtype") == "/Form" and depth < _MAX_FORM_DEPTH:
                        m = _nums(xobj.get("/Matrix") or []) or list(_IDENTITY)
                        form_ops = ContentStream(xobj, None, "bytes").operations
                        self.forms.append((xobjects, operands[0], form_ops, xobj))
                        self.walk(form_ops, xobj.get("/Resources") or resources,
                                  _mul(tuple(m), gs["ctm"]), depth + 1)
                except Exception:
                    pass
            elif op == b"BT":
                tm = tlm = _IDENTITY
            elif op == b"Tf" and len(operands) >= 2:
                try:
                    gs["size"] = float(operands[1])
                except (TypeError, ValueError):
                    pass
            elif op == b"Tr" and operands:
                try:
                    gs["mode"] = int(operands[0])
                except (TypeError, ValueError):
                    pass
            elif op in (b"TL",) and operands:
                gs["lead"] = (_nums(operands) or [gs["lead"]])[0]
            elif op in (b"Td", b"TD"):
                n = _nums(operands)
                if n and len(n) == 2:
                    if op == b"TD":
                        gs["lead"] = -n[1]
                    tm = tlm = _mul((1.0, 0.0, 0.0, 1.0, n[0], n[1]), tlm)
            elif op == b"Tm":
                n = _nums(operands)
                if n and len(n) == 6:
                    tm = tlm = tuple(n)
            elif op == b"T*":
                tm = tlm = _mul((1.0, 0.0, 0.0, 1.0, 0.0, -gs["lead"]), tlm)
            if op in _SHOW_OPS:
                if op in (b"'", b'"'):
                    tm = tlm = _mul((1.0, 0.0, 0.0, 1.0, 0.0, -gs["lead"]), tlm)
                if _blank(op, operands):
                    continue
                why = self._why_hidden(gs, _mul(tm, gs["ctm"]))
                chars = _shown_chars(op, operands)
                self.total += chars
                if why == "white":
                    self.white += chars
                if why:
                    self.marks.append((ops, i, why))

    def _why_hidden(self, gs, trm) -> str | None:
        mode = gs["mode"]
        x, y = trm[4], trm[5]
        if mode in (3, 7):
            # Invisible text over something painted is a text layer for what
            # the page shows another way: a scan's OCR, glyphs drawn as
            # shapes, code shown as a picture. Over nothing, it is hidden.
            return None if self._under_paint(x, y) else "hidden"
        scale = abs(trm[0] * trm[3] - trm[1] * trm[2]) ** 0.5
        if gs["size"] and gs["size"] * scale < HIDDEN_MIN_SIZE:
            return "hidden"
        llx, lly, urx, ury = self.box
        # Off the page by more than a slip: a justified line that runs a few
        # points past the edge (seen in the Kaggle set) is the résumé's own.
        slip = max(OFF_PAGE_SLIP, 3 * (gs["size"] or 0) * scale)
        if x > urx + slip or y > ury + slip or y < lly - slip or x < llx - (urx - llx) / 2:
            return "hidden"
        fills = mode in (0, 2, 4, 6)
        strokes = mode in (1, 2, 5, 6)
        unseen = [(gs["ca"] <= 0 or _is_white(gs["fill"])) if fills else True,
                  (gs["CA"] <= 0 or _is_white(gs["stroke"])) if strokes else True]
        if not all(unseen):
            return None
        transparent = (not fills or gs["ca"] <= 0) and (not strokes or gs["CA"] <= 0)
        if self._under_paint(x, y):
            return None  # a text layer (as above), or white on a dark shape
        return "hidden" if transparent else "white"


def _without_show(operands, op) -> list:
    """What's left of a text-showing instruction once its text is taken out:
    the line move of ' and ", nothing of Tj and TJ."""
    if op == b"'":
        return [([], b"T*")]
    if op == b'"' and len(operands) >= 3:
        return [([operands[0]], b"Tw"), ([operands[1]], b"Tc"), ([], b"T*")]
    return []


def _hidden_plan(page):
    """A function that takes the hidden text out of *page* (in memory), or
    None when it has none. Split from doing it so the page can be read
    whole first, to say what was left out."""
    from pypdf.generic import ContentStream, DecodedStreamObject, NameObject  # type: ignore

    raw = page.get("/Contents")
    if raw is None:
        return None
    try:
        # Strings kept as the PDF's bytes, as pypdf's own text extraction
        # reads them: decoded as text here, a Type0 font's codes lose the
        # font's map and the whole page reads back as noise.
        contents = ContentStream(raw.get_object(), getattr(page, "pdf", None), "bytes")
        page_ops = contents.operations
        # The text read uses this parse rather than making its own: pypdf
        # reads a page whose /Contents is already a ContentStream as is.
        # Parsing twice cost a third more time on a heavy page.
        page[NameObject("/Contents")] = contents
        box = page.cropbox
        scan = _Scan((float(box.left), float(box.bottom), float(box.right), float(box.top)))
        scan.walk(page_ops, page.get("/Resources") or {})
    except Exception:
        return None
    keep_white = scan.total and scan.white / scan.total > HIDDEN_WHITE_SHARE
    drop: dict[int, set[int]] = {}
    for ops, i, why in scan.marks:
        if why == "white" and keep_white:
            continue
        drop.setdefault(id(ops), set()).add(i)
    if not drop:
        return None

    def cleaned(ops: list) -> list:
        gone = drop.get(id(ops), set())
        out: list = []
        for i, (operands, op) in enumerate(ops):
            out += _without_show(operands, op) if i in gone else [(operands, op)]
        return out

    def apply() -> None:
        if id(page_ops) in drop:
            contents.operations = cleaned(page_ops)
            page[NameObject("/Contents")] = contents
        for xobjects, name, form_ops, xobj in scan.forms:
            if id(form_ops) not in drop:
                continue
            form = ContentStream(None, None)
            form.operations = cleaned(form_ops)
            fresh = DecodedStreamObject()
            for key, value in xobj.items():
                if key not in ("/Filter", "/DecodeParms", "/Length"):
                    fresh[NameObject(key)] = value
            fresh.set_data(form.get_data())
            xobjects[NameObject(str(name))] = fresh

    return apply


def _hidden_words(before: str, after: str) -> list[str]:
    """The words *before* has that *after* lost, in reading order, a run of
    them per line. Counted word by word: taking text out can move where
    pypdf breaks the lines around it, and a line-by-line comparison then
    blames words that are still there."""
    from collections import Counter

    lost = Counter(before.split()) - Counter(after.split())
    out: list[str] = []
    run: list[str] = []
    for word in before.split():
        if lost[word] > 0:
            lost[word] -= 1
            run.append(word)
        elif run:
            out.append(" ".join(run)[:160])
            run = []
    if run:
        out.append(" ".join(run)[:160])
    return out


def extract_text_from_pdf(file_bytes: bytes) -> str:
    """The résumé's text, with its hyperlinks' real destinations appended.

    Raises PdfRejected for a PDF that's too long or carries active content.
    """
    return read_pdf(file_bytes)[0]


def read_pdf(file_bytes: bytes) -> tuple[str, list[str]]:
    """(the résumé's text with its hyperlinks' destinations, the hidden text
    left out of it). Raises PdfRejected for a PDF that's too long or carries
    active content.
    """
    import pypdf  # type: ignore

    reader = pypdf.PdfReader(io.BytesIO(file_bytes))
    if reader.is_encrypted:
        raise PdfRejected("This PDF is password-protected. Save a copy without a password and upload that.")
    if len(reader.pages) > MAX_PDF_PAGES:
        raise PdfRejected(f"PDF exceeds maximum page count ({MAX_PDF_PAGES} pages).")
    risky = find_active_content(reader)
    if risky:
        raise PdfRejected(
            "This PDF contains " + ", ".join(risky) + ", which a résumé doesn't need. "
            "Export it again as a plain PDF (Save as PDF or Print to PDF) and upload that."
        )
    pages = []
    hidden: list[str] = []
    links: list[_Link] = []
    for page in reader.pages:
        plan = _hidden_plan(page)
        before = None
        if plan is not None:
            # Read once with everything, so what was taken out can be named.
            before = _page_text(page)
            plan()
        text = _page_text(page)
        if before is not None:
            hidden += _hidden_words(before, text)
        pages.append(text)
        links.extend(_extract_links(page))
    text = "\n".join(pages).strip()
    reference = _reference_words(file_bytes)
    if reference is not None:
        # Apart first: "•Winner-T echSprint" joins only once the bullet is off.
        text = rejoin_split_words(split_glued_words(text, *reference), *reference)
    return _append_link_hints(text, links)[:MAX_TEXT_CHARS], [h for h in hidden if h.strip()][:20]


# ── Spaces pypdf gets wrong ─────────────────────────────────────────────────
#
# pypdf puts a space wherever a run of text starts more than half a space
# past the end of the previous run. In a font with a narrow space, a small
# gap inside a word is enough: "Indi a", "T echnical", "new -hire",
# "35 -40%". (pypdf 6 also left the PDF's extra letter and word spacing out
# of that end, and split many more; 7 counts it.) And where a PDF moves to
# the next word without drawing a space (LaTeX and Typst do, around bold
# text, links and a date set at the right margin) and the line is set tight,
# it sees none: "pipelinefor", "usingPython", "Ltd.July". pdfminer places every character where it is drawn and gets
# both right — but reads columns and lines in a worse order, so pypdf stays
# the reader and pdfminer is asked only which words the file holds.

# In a PDF that spaces out its letters pdfminer reads "E x p e r i e n c e":
# then most of its words are one letter, and it says nothing about words.
# A résumé it reads well has 1-2% of them.
LETTER_BY_LETTER = 0.25


def _reference_words(file_bytes: bytes) -> tuple[set[str], set[tuple[str, str]]] | None:
    """Every word pdfminer reads in the file, and every pair of words it
    reads side by side; None when it can't read the file, or reads it letter
    by letter (the text is then left as pypdf read it)."""
    try:
        import logging

        from pdfminer.high_level import extract_text
        from pdfminer.layout import LAParams

        logging.getLogger("pdfminer").setLevel(logging.ERROR)
        words = extract_text(io.BytesIO(file_bytes), laparams=LAParams(), maxpages=REFERENCE_PAGES).split()
    except Exception:
        return None
    if not words or sum(1 for w in words if len(w) == 1 and w.isalpha()) / len(words) > LETTER_BY_LETTER:
        return None
    return set(words), set(zip(words, words[1:]))


_WORDLIKE = re.compile(r"\w")
# "Fundam entals" is two pieces; three covers a word split twice.
MAX_PIECES = 3


def rejoin_split_words(text: str, words: set[str], pairs: set[tuple[str, str]]) -> str:
    """text with "a b" made "ab" wherever "ab" is one word in the reference
    and "a b" is never two words side by side in it — so two real words
    stay apart even where they also occur joined. Both pieces must hold a
    letter or digit: a separator glyph neither reader could name ("71.63% ?
    2023") is no piece of a word."""
    def known(pieces: list[str]) -> bool:
        if "".join(pieces) in words:
            return True
        # Two words hyphenated, the second split: "Winner-T echSprint," where
        # pdfminer reads "Winner - TechSprint,".
        head, dash, tail = pieces[0].rpartition("-")
        return bool(dash) and head in words and tail + "".join(pieces[1:]) in words

    def joined(pieces: list[str]) -> bool:
        return (all(_WORDLIKE.search(p) for p in pieces) and known(pieces)
                and not any(pair in pairs for pair in zip(pieces, pieces[1:])))

    def line_of(line: str) -> str:
        parts = line.split(" ")
        out: list[str] = []
        i = 0
        while i < len(parts):
            # The longest run of up to MAX_PIECES pieces that is one word.
            take = next((n for n in range(min(MAX_PIECES, len(parts) - i), 1, -1)
                         if joined(parts[i:i + n])), 1)
            out.append("".join(parts[i:i + take]))
            i += take
        return " ".join(out)

    return "\n".join(line_of(line) for line in text.split("\n"))


# Where one word ends and the next begins, with no space between them: a
# small letter then a capital or digit ("SystemJan", "Engineering2024"), a
# digit then a letter, or a stop, colon or bracket then the next word
# ("Ltd.July", "CS:Data"). Not a hyphen: "e-commerce" is one word.
_BOUNDARY = re.compile(r"[a-z][A-Z0-9]|[A-Za-z][0-9]|[0-9][A-Za-z]|[.:;,)\]][A-Za-z0-9(]")
# Never apart, even where pdfminer reads them so: two digits ("070"), two
# capitals or a capital and a small letter ("THPi", "PLt2" — a formula, an
# acronym), or either side of a dash or slash ("STATISTICS-3", "2–3",
# "doi:10.1145/2347736").
_NO_CUT = re.compile(r"[0-9][0-9]|[A-Z][A-Za-z]|[-–—/].|.[-–—/]")
_ACRONYM_THEN_WORD = re.compile(r"[A-Z]{2}[a-z]{3}")
# A run of words with no space between them at all: "usingEfficientNet-B2across6,000+".
MAX_GLUED_WORDS = 6
_ONE_LETTER_WORDS = {"a", "A", "I"}
_NUMBER = re.compile(r"[(\[]?[0-9][0-9.,%+/\-–]*[)\]]?")
_LETTER = re.compile(r"[^\W\d_]")


def _whole(piece: str) -> bool:
    """A piece that can be a word of its own: two letters or more ("for",
    "(MPC)", "4-agent"), "a" or "I", or a number ("2024", "300+", "2-3", "1.")."""
    return (len(_LETTER.findall(piece)) > 1 or piece in _ONE_LETTER_WORDS
            or bool(_NUMBER.fullmatch(piece)))


def _bullet_glyph(piece: str) -> bool:
    """A bullet neither reader could name ("?Built"): one non-ASCII mark."""
    return len(piece) == 1 and not piece.isascii() and not piece.isalnum()


def _split_point(token: str, words: set[str], pairs: set[tuple[str, str]],
                 followers: dict[str, set[str]]) -> int | None:
    """Where *token* is two words pdfminer read apart, or None."""
    cuts = [k for k in range(1, len(token)) if not _NO_CUT.fullmatch(token[k - 1:k + 1])]
    # Read side by side: "pipelinefor" where pdfminer has "pipeline for"
    # (and "teamsusingPython" where it has "teams using Python").
    for k in range(1, len(token)):
        a, b = token[:k], token[k:]
        if not (_whole(b) and (_whole(a) or _bullet_glyph(a)) and len(a) + len(b) > 2):
            continue
        if k in cuts and ((a, b) in pairs or any(b.startswith(n) for n in followers.get(a, ()))):
            return k
        # An acronym, then a word: "Grad-CAMexplainability" where pdfminer
        # reads exactly "Grad-CAM explainability".
        if (a, b) in pairs and _ACRONYM_THEN_WORD.fullmatch(token[max(0, k - 2):k + 3]):
            return k
    # Read in different places (a date at the margin, a column apart), so
    # only at a plain word boundary: "Engineering2024", "Ltd.July".
    for k in cuts:
        a, b = token[:k], token[k:]
        if (a in words and b in words and _whole(a) and _whole(b) and min(len(a), len(b)) > 1
                and _BOUNDARY.fullmatch(token[k - 1:k + 1])):
            return k
    return None


def split_glued_words(text: str, words: set[str], pairs: set[tuple[str, str]]) -> str:
    """text with "ab" made "a b" wherever pdfminer never reads "ab" as one
    word but reads "a" and "b" as two: a space the PDF shows by position,
    with no space character, which pypdf misses. A word pdfminer also reads
    whole anywhere in the file is left as it is."""
    # The words pdfminer reads right after each word: "teams" -> "using".
    followers: dict[str, set[str]] = {}
    for a, b in pairs:
        if _whole(b):
            followers.setdefault(a, set()).add(b)

    def token_of(token: str) -> str:
        out: list[str] = []
        rest = token
        while rest and rest not in words and len(out) < MAX_GLUED_WORDS - 1:
            k = _split_point(rest, words, pairs, followers)
            if k is None:
                break
            out.append(rest[:k])
            rest = rest[k:]
        return " ".join([*out, rest])

    return "\n".join(" ".join(token_of(t) for t in line.split(" ")) for line in text.split("\n"))


# ── How the page is laid out (the ATS checker) ──────────────────────────────

# A picture smaller than this share of the page is an icon or a rule; one
# larger than the upper share is a background or a scan.
PICTURE_SHARE = (0.012, 0.6)
# Two columns: this much of the page's text stands wholly on each side of one
# vertical line, and no more than MAX_CROSSING runs across it. A date set at
# the right margin is a few characters on its side; a column is far more.
MIN_COLUMN_SHARE = 0.18
MAX_CROSSING = 0.3


def _has_columns(lines: list[tuple[float, float, int]], width: float) -> bool:
    """lines: (left edge, right edge, characters) of every line on a page."""
    total = sum(n for _, _, n in lines)
    if total < 200 or width <= 0:
        return False
    for step in range(22, 76, 2):
        x = width * step / 100
        left = [n for a, b, n in lines if b <= x + 1]
        right = [n for a, b, n in lines if a >= x - 1]
        crossing = total - sum(left) - sum(right)
        if (min(sum(left), sum(right)) >= MIN_COLUMN_SHARE * total and crossing <= MAX_CROSSING * total
                and min(len(left), len(right)) >= 5):
            return True
    return False


def read_layout(file_bytes: bytes) -> dict:
    """{"pages", "columns", "pictures", "body_size"}: what the text alone
    can't say about a PDF. body_size is the size most characters are set in,
    in points (None when it can't be told). Never raises: a page pdfminer
    can't read says nothing."""
    import pypdf  # type: ignore

    out: dict = {"pages": 0, "columns": False, "pictures": 0, "body_size": None}
    try:
        out["pages"] = len(pypdf.PdfReader(io.BytesIO(file_bytes)).pages)
        import logging

        from pdfminer.high_level import extract_pages
        from pdfminer.layout import LAParams, LTChar, LTContainer, LTImage, LTTextLine

        logging.getLogger("pdfminer").setLevel(logging.ERROR)
        sizes: dict[float, int] = {}

        def walk(item, page, lines) -> None:
            if isinstance(item, LTImage):
                share = (item.width * item.height) / max(1.0, page.width * page.height)
                out["pictures"] += PICTURE_SHARE[0] <= share <= PICTURE_SHARE[1]
            elif isinstance(item, LTTextLine):
                text = item.get_text().strip()
                if text:
                    lines.append((item.x0, item.x1, len(text)))
                for ch in item:
                    if isinstance(ch, LTChar) and ch.get_text().strip():
                        size = round(ch.size * 2) / 2
                        sizes[size] = sizes.get(size, 0) + 1
            elif isinstance(item, LTContainer):
                for child in item:
                    walk(child, page, lines)

        for page in extract_pages(io.BytesIO(file_bytes), laparams=LAParams(), maxpages=REFERENCE_PAGES):
            lines: list[tuple[float, float, int]] = []
            walk(page, page, lines)
            out["columns"] = out["columns"] or _has_columns(lines, page.width)
        if sizes:
            out["body_size"] = max(sizes, key=lambda s: sizes[s])
    except Exception:
        pass
    return out


# Things a PDF can carry that run, launch, submit or embed something. A
# résumé needs none of them, and each is how PDF malware usually works, so a
# PDF with any of them is refused rather than parsed, stored and later opened.
_RISKY_ACTIONS = {
    "/JavaScript": "a script",
    "/Launch": "an action that launches a program",
    "/ImportData": "a data-import action",
    "/SubmitForm": "a form-submit action",
    "/Rendition": "a media action",
    "/GoToE": "a jump into an embedded file",
    "/GoToR": "a jump to another file",
}
_RISKY_ANNOTATIONS = {
    "/FileAttachment": "an attached file",
    "/RichMedia": "embedded media",
    "/Movie": "embedded media",
    "/Sound": "embedded media",
    "/Screen": "embedded media",
    "/3D": "embedded 3D content",
}


def _resolve(obj):
    try:
        return obj.get_object() if obj is not None and hasattr(obj, "get_object") else obj
    except Exception:
        return None


def _action_risks(action, found: set[str], depth: int = 0) -> None:
    """Risky action types in *action* and the chain it continues into (/Next)."""
    action = _resolve(action)
    if depth > 20 or action is None:
        return
    if isinstance(action, list):
        for a in action:
            _action_risks(a, found, depth + 1)
        return
    if not hasattr(action, "get"):
        return
    kind = action.get("/S")
    if kind in _RISKY_ACTIONS:
        found.add(_RISKY_ACTIONS[kind])
    if kind == "/URI":
        uri = str(_resolve(action.get("/URI")) or "").strip().lower()
        if uri and not uri.startswith(("http://", "https://", "mailto:", "tel:")):
            found.add("a link that isn't a web address")
    if action.get("/JS") is not None:
        found.add(_RISKY_ACTIONS["/JavaScript"])
    _action_risks(action.get("/Next"), found, depth + 1)


def find_active_content(reader) -> list[str]:
    """What in this PDF could run or launch something, in words; [] if none.

    Walks the parsed objects rather than grepping the bytes: names can be
    escaped (/J#61vaScript) and objects compressed into object streams,
    which a byte search misses and pypdf has already decoded.
    """
    found: set[str] = set()
    root = _resolve(reader.trailer.get("/Root"))
    if root is None:
        return []
    open_action = _resolve(root.get("/OpenAction"))
    # An open action that is just "open at this page" is a list (a
    # destination) or a plain GoTo; anything else runs on open.
    if hasattr(open_action, "get"):
        if open_action.get("/S") not in (None, "/GoTo"):
            found.add("an action that runs when the file opens")
        _action_risks(open_action, found)
    if root.get("/AA") is not None:
        found.add("an action that runs when the file opens")
    names = _resolve(root.get("/Names"))
    if hasattr(names, "get"):
        if names.get("/JavaScript") is not None:
            found.add(_RISKY_ACTIONS["/JavaScript"])
        if names.get("/EmbeddedFiles") is not None:
            found.add("an embedded file")
    form = _resolve(root.get("/AcroForm"))
    if hasattr(form, "get") and form.get("/XFA") is not None:
        found.add("an XFA form")
    for page in reader.pages:
        if page.get("/AA") is not None:
            found.add("an action that runs when a page opens")
        for ref in page.get("/Annots") or []:
            annot = _resolve(ref)
            if not hasattr(annot, "get"):
                continue
            subtype = annot.get("/Subtype")
            if subtype in _RISKY_ANNOTATIONS:
                found.add(_RISKY_ANNOTATIONS[subtype])
            _action_risks(annot.get("/A"), found)
            additional = _resolve(annot.get("/AA"))
            if hasattr(additional, "values"):
                for a in additional.values():
                    _action_risks(a, found)
    return sorted(found)


class PdfRejected(ValueError):
    """The PDF is refused, with a reason fit to show the person who uploaded it."""
