"""PDF generation service using WeasyPrint and Jinja2 templates."""

import re
import threading
from pathlib import Path
from urllib.parse import unquote, urlparse

from jinja2 import Environment, FileSystemLoader
from markupsafe import Markup, escape

from app.services.phone import tidy_phone
from app.services.resume_dates import tidy_resume_dates
from app.services.rich_text import sanitize_inline
from app.services.plain_text import plain_deep, plain_text
from app.services.skill_identity import tidy_skills
from app.services import sandbox

from app.core.config import settings

TEMPLATES_DIR = Path(__file__).parent.parent.parent / "templates"
# Every template, by the set its gallery tab shows it in. "professional":
# Summary first, Experience (with projects and clients) leading. "student":
# the Student / fresher set — Education right after the Objective, then
# internships, projects, skills, coursework, leadership and awards.
#
# A student template is a design plus the student order: it renders from
# the same file as its professional twin (TEMPLATE_FILES), because the
# sections come from templates/_blocks.html and only their order differs.
# Must stay in step with apps/web/lib/resume-templates.ts (the API test
# test_the_web_gallery_lists_exactly_the_templates_the_api_renders).
TEMPLATE_SETS = {
    "ats_clean": "professional", "ats_modern": "professional", "ats_sidebar": "professional",
    "ats_professional": "professional", "ats_minimal": "professional",
    "ats_executive": "professional", "ats_compact": "professional", "ats_banner": "professional",
    "ats_portrait": "professional", "ats_technical": "professional",
    "student_clean": "student", "student_modern": "student", "student_minimal": "student",
    "student_technical": "student",
    # Designs of their own (2026-11-01 research round; see
    # docs/resume-templates.md for why each, and how to add the next).
    "student_collegiate": "student", "student_placement": "student",
    "ats_corporate": "professional", "ats_impact": "professional",
    "ats_standard": "professional",
}
# The font a template is drawn for, for a résumé an upload makes. (The Builder
# sends its own: startingFontFor in apps/web/lib/resume-templates.ts.)
UPLOAD_FONT = {"ats_standard": "serif"}

TEMPLATE_FILES = {
    "student_clean": "ats_clean", "student_modern": "ats_modern",
    "student_minimal": "ats_minimal", "student_technical": "ats_technical",
}
ALLOWED_TEMPLATES = set(TEMPLATE_SETS)

# Mirrors apps/web/lib/resume-templates.ts's templateRequiresPhoto — these
# two templates' whole layout (banner/sidebar photo block) only shows up
# when a photo is present; without one they degrade to a plain single-column
# resume that looks nothing like what the user picked.
TEMPLATES_REQUIRING_PHOTO = {"ats_sidebar", "ats_professional", "ats_portrait"}

# What became of contact.photo_url on its way into the template.
#
# The distinction is the whole point: "you never gave us a photo" is a
# question only the user can answer, so it stops the render and raises the
# prompt. "You gave us one and we could not use it" is our problem, not
# theirs — a deleted avatar or a timeout must not make a template the user
# picked refuse to render at all.
PHOTO_NONE = "none"                # nothing on the resume to work with
PHOTO_EMBEDDED = "embedded"        # fetched from the trusted host and inlined
PHOTO_UNAVAILABLE = "unavailable"  # supplied, but untrusted host or fetch failed

# Stands in for a photo we were handed but could not use, so a photo template
# still lays out the way it was chosen. Deliberately a flat grey silhouette
# rather than anything that could pass for a real portrait: the Studio warns
# whenever it is on screen, and it has to read as "photo missing" at a glance
# on the chance it ever reaches an exported PDF.
_PLACEHOLDER_AVATAR = (
    "data:image/svg+xml;base64,"
    "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA5"
    "NiA5NiI+PHJlY3Qgd2lkdGg9Ijk2IiBoZWlnaHQ9Ijk2IiBmaWxsPSIjZGZlM2U4Ii8+PGNp"
    "cmNsZSBjeD0iNDgiIGN5PSIzNyIgcj0iMTYiIGZpbGw9IiNhYWIzYmYiLz48cGF0aCBkPSJN"
    "MTcgODljMC0xNy4xIDEzLjktMzEgMzEtMzFzMzEgMTMuOSAzMSAzMXoiIGZpbGw9IiNhYWIz"
    "YmYiLz48L3N2Zz4="
)


class PhotoRequiredError(ValueError):
    """Raised when a photo-required template is given no photo at all.

    Only for PHOTO_NONE. A photo that was supplied but could not be fetched
    renders with _PLACEHOLDER_AVATAR instead of failing the whole document —
    the user did their part, and the export should not die on our fetch.
    """


_LINK_SCHEMES = {"http", "https"}
_SCHEME_PATTERN = re.compile(r"^[a-zA-Z][a-zA-Z0-9+.\-]*:")


def _tel_href(phone: str) -> str:
    """Digits and a single leading + only — a tel: URI must carry the
    dialable number, not the display formatting (parens, dashes, spaces)."""
    return re.sub(r"[^0-9+]", "", phone)


def _as_http_url(value: str) -> str | None:
    """Best-effort normalize a bare domain ("linkedin.com/in/x") or a full
    URL into an https:// URL for use in an href. Returns None when the
    result isn't a safe http(s) URL — e.g. a "javascript:..." value someone
    pasted into a resume field — so the caller falls back to plain text
    instead of ever emitting an unsafe scheme into the rendered HTML."""
    if not value:
        return None
    # "://" alone isn't enough to detect an existing scheme — a value like
    # "javascript:alert(1)" has no "//" and would otherwise get "https://"
    # blindly prepended (producing "https://javascript:alert(1)", which
    # passes a scheme check it shouldn't). Match any "word:" prefix instead,
    # then let the scheme check below reject anything that isn't http(s).
    candidate = value if _SCHEME_PATTERN.match(value) else f"https://{value}"
    parsed = urlparse(candidate)
    if parsed.scheme not in _LINK_SCHEMES or not parsed.netloc:
        return None
    return candidate


def _email_link(email: str) -> Markup:
    """mailto: link — resume content is user-controlled, so the address is
    HTML-escaped before going into both the href and the visible text."""
    if not email:
        return Markup("")
    safe = escape(email)
    return Markup(f'<a href="mailto:{safe}">{safe}</a>')


def _phone_link(phone: str) -> Markup:
    """tel: link — dials the normalized digits, displays the number in its
    standard form (services/phone.py), so a résumé saved before that prints
    "+91 99660 09727", not "(+91)-9966009727". Falls back to plain (escaped)
    text if nothing dialable survives normalization, e.g. a phone field
    that's actually free text."""
    if not phone:
        return Markup("")
    phone = tidy_phone(phone)
    digits = _tel_href(phone)
    if not digits:
        return Markup(escape(phone))
    return Markup(f'<a href="tel:{escape(digits)}">{escape(phone)}</a>')


def display_url(value: str) -> str:
    """A link as printed: "linkedin.com/in/name", without the scheme, a
    leading "www." or a trailing slash — the form the ATS reference shows."""
    shown = re.sub(r"^https?://", "", (value or "").strip(), flags=re.I)
    shown = re.sub(r"^www\.", "", shown, flags=re.I)
    return shown.rstrip("/")


def _url_link(value: str, label: str | None = None, path: str | None = None) -> Markup:
    """https:// link for LinkedIn/GitHub/website/project-link fields —
    accepts a bare domain or a full URL. Falls back to plain (escaped) text
    when the value isn't a safe http(s) URL, so a malformed field degrades
    to unlinked text, not a broken link or an unsafe href.

    The address itself is always what prints, never a label: most parsers
    keep the visible text and drop the link underneath, so a link shown as
    "LinkedIn" reached the ATS as the word "LinkedIn". *label* (the field's
    "<path>_label" sibling, from before) is accepted and ignored.

    *path* is the field's dot path. With it the element carries data-link,
    which is how the Studio finds a link to offer its URL editor; without it
    the output is exactly the plain link it always was."""
    if not value:
        return Markup("")
    shown = display_url(value) or value
    href = _as_http_url(value)
    marker = f' data-link="{escape(path)}" data-link-url="{escape(value)}"' if path else ""
    if not href:
        # Still marked, so a value that is not yet a valid URL can be fixed.
        return Markup(f"<span{marker}>{escape(shown)}</span>") if path else Markup(escape(shown))
    return Markup(f'<a href="{escape(href)}"{marker}>{escape(shown)}</a>')


_jinja_env = Environment(loader=FileSystemLoader(str(TEMPLATES_DIR)), autoescape=True)
# Prose the Studio can format (summary, bullets) renders through the
# rich_text allowlist. No word in it is bolded on the person's behalf: the
# skills used to be, and read as stray bold words mid-line.
_jinja_env.filters["rich"] = sanitize_inline
_jinja_env.filters["email_link"] = _email_link
_jinja_env.filters["phone_link"] = _phone_link
_jinja_env.filters["url_link"] = _url_link


_NAME_START = re.compile(r"(^|[\s\-'\u2019.])([^\W\d_])")


def name_case(value: object) -> str:
    """The person's name with each word's first letter a capital, as every
    template prints it (the user, 2026-12-10); templates that set the name
    in capitals still do, by their own CSS.

    Only first letters are raised, so "McDonald", "DeSouza" and "O'Brien"
    keep their own capitals. A name typed all in lower case or all in
    capitals reads as a name: "bharath kundrapu" and "BHARATH KUNDRAPU" are
    "Bharath Kundrapu"; a short all-capital word ("BK", "K") is kept, as
    initials. A template that wants the name in capitals sets them with its
    own CSS, whatever this returns."""
    text = " ".join(str(value or "").split())
    letters = [c for c in text if c.isalpha()]
    if letters and all(c.isupper() for c in letters):
        text = " ".join(w.lower() if sum(c.isalpha() for c in w) >= 3 else w for w in text.split(" "))
    return _NAME_START.sub(lambda m: m.group(1) + m.group(2).upper(), text)


_jinja_env.filters["name_case"] = name_case


def _contact_sep(sep: str, index: int) -> Markup:
    """The separator before contact item *index*, as its own span.

    *sep* is the template's own constant (" | ", " &nbsp;·&nbsp; "…), never
    user text. Its leading space becomes non-breaking, so a contact line
    that wraps can only break AFTER a separator — never leave one at the
    start of the next line. A separator left at the end of a line is then
    hidden: by _render_document for the PDF, and by the Studio canvas
    (apps/web/lib/contact-separators.ts) on screen.
    """
    text = sep.replace("&nbsp;", "\u00a0")
    body = text.lstrip(" ")
    if len(body) != len(text):
        body = "\u00a0" + body
    return Markup(f'<span class="contact-sep" data-contact-sep="{int(index)}">{escape(body)}</span>')


_BLANK = re.compile(r"<[^>]*>|[\s\u200b\ufeff]")


def printed_items(items: list | None) -> list[tuple[int, object]]:
    """A list's items that print, each with its place in the list: a point
    left empty prints no bullet and takes no space. The place is kept because
    the Studio edits points by it (data-field)."""
    return [(i, v) for i, v in enumerate(items or []) if v is not None and _BLANK.sub("", str(v))]


def complete_order(saved: list | None, usual: list[str]) -> list[str]:
    """A résumé's saved section order with the sections it leaves out put in.

    The order is worked out when a résumé is tailored and leaves out whatever
    was empty then (resume_spec.resolve_section_order), so a section filled
    since was never printed. Each goes after the nearest section that comes
    before it in the template's usual order, or first when there is none.
    Sections with nothing in them print nothing.
    """
    order = [str(key) for key in saved or []]
    if not order:
        return list(usual)
    for n, key in enumerate(usual):
        # Awards and achievements are one section: either places both.
        if key in order or (key in _AWARDS and any(k in order for k in _AWARDS)):
            continue
        before = [k for k in usual[:n] if k in order]
        order.insert(order.index(before[-1]) + 1 if before else 0, key)
    return order


_AWARDS = ("awards", "achievements")


# More characters than a line of any template holds at its largest text.
_CONTACT_WHOLE = 80


def _contact_wrap(value: object) -> Markup:
    """The style that lets one contact item wrap. Contact items are kept whole
    (a link on two lines reaches a parser as two broken pieces), but one longer
    than a line has nowhere to go but past the margin."""
    text = re.sub(r"<[^>]*>", "", str(value or ""))
    return Markup(' style="white-space: normal"' if len(text) > _CONTACT_WHOLE else "")


_jinja_env.filters["complete_order"] = complete_order
_jinja_env.filters["contact_wrap"] = _contact_wrap
_jinja_env.filters["text"] = lambda value: value if printed_items([value]) else ""
_jinja_env.filters["printed"] = printed_items
_jinja_env.filters["list_sep"] = lambda items: _list_sep(items)
_jinja_env.filters["contact_sep"] = _contact_sep


def _gpa_label(value: str | None) -> str:
    """The label before a bare grade, so it reads as one: "CGPA" for a grade
    out of 10 (how India writes it, and the ATS reference's "CGPA: 8.5/10"),
    "GPA" otherwise ("8.6", "3.9/4.0"); nothing when the value already says
    what it is ("CGPA 8.6", "85%", "First Class"). Printed outside the
    editable value, which stays the grade as written.

    Joined to the grade by a non-breaking space: a line that wrapped between
    them left "GPA" at one line's end and the grade on the next, read apart.
    """
    text = (value or "").strip()
    if not text or "%" in text or re.search(r"[A-Za-z]", text):
        return ""
    return ("CGPA" if re.search(r"/\s*10(\.0+)?$", text) else "GPA") + "\u00a0"


_jinja_env.filters["gpa_label"] = _gpa_label


_MAX_PHOTO_BYTES = 5 * 1024 * 1024  # 5 MB — a portrait photo has no business being bigger


# The object key a photo URL names inside the "avatars" bucket. Public and
# signed URL shapes both count: rows saved while the bucket was public carry
# /object/public/ URLs, and they still name the same object.
_AVATAR_PATH = re.compile(r"^/storage/v1/object/(?:public|sign|authenticated)/avatars/(.+)$")

# What an image's first bytes say it is. Checked instead of trusting a
# content-type: the bucket stores what the browser claimed on upload.
_IMAGE_SIGNATURES = (
    (bytes.fromhex("89504e470d0a1a0a"), "image/png"),
    (bytes.fromhex("ffd8ff"), "image/jpeg"),
    (b"GIF87a", "image/gif"),
    (b"GIF89a", "image/gif"),
)


def avatar_path(photo_url: str | None) -> str | None:
    """The "avatars" object key photo_url points at, or None when it is not
    a URL on our own Supabase host naming an object in that bucket."""
    if not isinstance(photo_url, str) or not photo_url:
        return None
    allowed_host = urlparse(settings.supabase_url).hostname
    parsed = urlparse(photo_url)
    if parsed.scheme != "https" or not allowed_host or parsed.hostname != allowed_host:
        return None
    match = _AVATAR_PATH.match(parsed.path)
    if not match:
        return None
    path = unquote(match.group(1))
    if any(part in ("", ".", "..") for part in path.split("/")):
        return None
    return path


def photo_owned_by(resume_content: dict, user_id: str) -> dict:
    """resume_content with contact.photo_url removed unless it is one of
    user_id's own photos (their folder in the bucket is their user id).

    The render fetches photos with the service key, which can read any
    object in the private bucket. Without this, a résumé pointing at someone
    else's photo would have the server fetch it and hand it back.
    """
    contact = resume_content.get("contact") if isinstance(resume_content, dict) else None
    photo_url = contact.get("photo_url") if isinstance(contact, dict) else None
    if not photo_url:
        return resume_content
    path = avatar_path(photo_url)
    if path and path.split("/", 1)[0] == str(user_id):
        return resume_content
    return {**resume_content, "contact": {**contact, "photo_url": None}}


def _sanitize_resume_content(resume_content: dict) -> tuple[dict, str]:
    """Strip contact.photo_url unless it names an object in our own "avatars"
    bucket, and inline whatever survives as a data: URI.

    Returns the cleaned content and one of PHOTO_NONE / PHOTO_EMBEDDED /
    PHOTO_UNAVAILABLE. The caller needs that verdict because a blanked
    photo_url cannot by itself say whether the user never added a photo or
    whether we failed to fetch the one they did add — and those two want
    opposite outcomes.

    Some templates render photo_url into an <img src="..."> tag, which WeasyPrint
    fetches server-side via _blocked_url_fetcher — a default-deny fetcher that only
    ever allows data: URIs (never http/https, even to our own trusted host, since a
    render-time network fetch is itself part of the SSRF surface this function
    guards against). So the photo is downloaded and inlined here instead. Whose
    photo it is gets checked by the caller (photo_owned_by), which knows the user.
    """
    contact = resume_content.get("contact")
    photo_url = contact.get("photo_url") if isinstance(contact, dict) else None
    if not photo_url:
        return resume_content, PHOTO_NONE

    path = avatar_path(photo_url)
    data_uri = _as_data_uri(_download_avatar(path)) if path else None
    if not data_uri:
        return {**resume_content, "contact": {**contact, "photo_url": None}}, PHOTO_UNAVAILABLE
    return (
        {**resume_content, "contact": {**contact, "photo_url": data_uri}},
        PHOTO_EMBEDDED,
    )


def _download_avatar(path: str) -> bytes | None:
    """The object's bytes from the private "avatars" bucket, or None on any
    failure. A missing photo should degrade to the placeholder, not fail the
    whole resume download.

    Runs synchronously — callers (generate_pdf/count_pdf_pages) are always
    invoked via asyncio.to_thread, same as the WeasyPrint render itself, so
    this blocking call doesn't tie up the event loop.
    """
    from app.core.supabase_admin import get_supabase_admin

    try:
        return get_supabase_admin().storage.from_("avatars").download(path)
    except Exception:
        return None


def _as_data_uri(image: bytes | None) -> str | None:
    """image as a data: URI, or None when it is too big or not an image."""
    import base64

    if not image or len(image) > _MAX_PHOTO_BYTES:
        return None
    if image[:4] == b"RIFF" and image[8:12] == b"WEBP":
        content_type = "image/webp"
    else:
        content_type = next((t for sig, t in _IMAGE_SIGNATURES if image.startswith(sig)), None)
    if not content_type:
        return None
    # The photo came straight from the user's browser into storage, so its
    # bytes are untrusted, and WeasyPrint would decode them right here in
    # the API with Pillow's C decoders. Decoded in the sandbox instead
    # (app/services/sandbox.py), only a freshly encoded copy reaches the
    # render — and its EXIF/GPS metadata doesn't.
    cleaned = sandbox.clean_image(image)
    if cleaned is None:
        return None
    clean_bytes, clean_type = cleaned
    return f"data:{clean_type};base64,{base64.b64encode(clean_bytes).decode('ascii')}"


# Each choice leads with a font bundled in apps/api/fonts (see build.py
# there). The render host installs no font packages, so before these were
# bundled "Arial"/"Georgia" never resolved and the PDF embedded whatever
# fallback fontconfig had: the text an ATS pulls out of a PDF depends on
# the font actually embedded, so that has to be known. The bundled faces are
# metric-compatible with the names after them (Liberation Sans ~ Arial,
# Liberation Serif ~ Times New Roman, Gelasio ~ Georgia), so layouts and page
# counts stay as they were; Lato is the one the ATS reference recommends.
# The trailing generic catches a character outside the bundled Latin subset.
#
# apps/web/lib/resume-fonts.ts registers the same faces under the same
# family names for the Studio; test_resume_fonts.py keeps the two in step.
#
# The Studio names each choice after the font it stands in for (Arial,
# Calibri, Cambria…): those are licensed and can't be embedded or served,
# and these are the free faces made to their widths — Carlito for Calibri,
# Caladea for Cambria, TeX Gyre Heros for Helvetica — or, for Garamond, a
# Garamond (EB Garamond). Liberation Sans and Serif, Caladea and TeX Gyre
# Heros have no ₹: their stacks fall back to a bundled face of the same kind
# that has one (Lato, Gelasio), never to whatever the host has, or a box.
FONT_STACKS = {
    "sans": '"Resume Sans", "Resume Lato", Arial, Helvetica, sans-serif',
    "modern_sans": '"Resume Lato", Lato, Arial, sans-serif',
    "serif": '"Resume Georgia", Georgia, "Times New Roman", serif',
    "classic_serif": '"Resume Times", "Resume Georgia", "Times New Roman", Times, serif',
    "helvetica": '"Resume Helvetica", "Resume Lato", Helvetica, Arial, sans-serif',
    "calibri": '"Resume Calibri", Calibri, Carlito, sans-serif',
    "cambria": '"Resume Cambria", "Resume Georgia", Cambria, serif',
    "garamond": '"Resume Garamond", Garamond, "EB Garamond", serif',
    # Aptos has no free equivalent: "Aptos-style" is Inter, and says so.
    "aptos": '"Resume Aptos", Inter, sans-serif',
}

FONTS_DIR = Path(__file__).parent.parent.parent / "fonts"

# family → file prefix in FONTS_DIR. Each has Regular, Bold, Italic and
# BoldItalic: the Studio's rich text can put any of the four on the page.
BUNDLED_FONTS = {
    "Resume Sans": "LiberationSans",
    "Resume Lato": "Lato",
    "Resume Georgia": "Gelasio",
    "Resume Times": "LiberationSerif",
    "Resume Helvetica": "TeXGyreHeros",
    "Resume Calibri": "Carlito",
    "Resume Cambria": "Caladea",
    "Resume Garamond": "EBGaramond",
    "Resume Aptos": "Inter",
}
_FONT_FACES = (("Regular", 400, "normal"), ("Bold", 700, "normal"),
               ("Italic", 400, "italic"), ("BoldItalic", 700, "italic"))

_font_face_css_cache: dict[str, str] = {}


def _font_face_css(font_choice: str) -> str:
    """@font-face rules for *font_choice*'s bundled family, fonts inlined as
    data: URIs — the PDF fetcher allows nothing else, and that stays so.

    Ligatures are switched off here as well as removed from the font files:
    a character outside the bundled subset falls through to a system font,
    and that one may still have them. A ligature glyph is how "financial"
    becomes "nancial" in some parsers.
    """
    if font_choice in _font_face_css_cache:
        return _font_face_css_cache[font_choice]
    import base64

    stack = FONT_STACKS.get(font_choice, FONT_STACKS["sans"])
    # Every bundled family the stack names: the lead, and a fallback that
    # carries what the lead lacks (₹ for Caladea and TeX Gyre Heros).
    families = [f for f in re.findall(r'"([^"]+)"', stack) if f in BUNDLED_FONTS]
    rules = []
    for family in families:
        for suffix, weight, style in _FONT_FACES:
            data = (FONTS_DIR / f"{BUNDLED_FONTS[family]}-{suffix}.ttf").read_bytes()
            rules.append(
                f'@font-face {{ font-family: "{family}"; font-weight: {weight}; font-style: {style}; '
                f"src: url(data:font/ttf;base64,{base64.b64encode(data).decode('ascii')}); }}"
            )
    rules.append(
        "* { font-variant-ligatures: none; "
        'font-feature-settings: "liga" 0, "clig" 0, "dlig" 0; }'
    )
    css = "\n".join(rules)
    _font_face_css_cache[font_choice] = css
    return css


_print_fonts_local = threading.local()


def _print_fonts(font_choice: str):
    """(FontConfiguration, CSS) declaring *font_choice*'s bundled faces, for
    WeasyPrint only.

    Kept out of the template so the Studio's HTML stays small: it is fetched
    on every edit, and the browser loads these same files from the web app.

    Built once per worker thread and reused. Declaring the faces makes
    WeasyPrint write each font out and register it with fontconfig, which
    cost 0.3-0.7s on every render when it was redone per document; a
    FontConfiguration is not shared across threads, since renders run
    concurrently on the to_thread pool.
    """
    from weasyprint import CSS
    from weasyprint.text.fonts import FontConfiguration

    cache = getattr(_print_fonts_local, "fonts", None)
    if cache is None:
        cache = _print_fonts_local.fonts = {}
    key = font_choice if font_choice in FONT_STACKS else "sans"
    if key not in cache:
        font_config = FontConfiguration()
        css = CSS(
            string=_font_face_css(key), font_config=font_config,
            url_fetcher=_blocked_url_fetcher(),
        )
        cache[key] = (font_config, css)
    return cache[key]

# Each template's current hardcoded accent hex, preserved as the default so
# an unset accent_color (None) renders identically to before this existed.
TEMPLATE_DEFAULT_ACCENT = {
    "ats_clean": "#111111",
    "ats_modern": "#5c6bc0",
    "ats_sidebar": "#4c6178",
    "ats_professional": "#1f5fbf",
    "ats_minimal": "#1a1a1a",
    "ats_executive": "#2f4858",
    "ats_compact": "#37474f",
    "ats_banner": "#1f3b73",
    "ats_portrait": "#6d4c41",
    "ats_technical": "#00695c",
    "student_collegiate": "#1f2a44",
    "student_placement": "#0b5c8a",
    "ats_corporate": "#1d3a5f",
    "ats_standard": "#111111",
    "ats_impact": "#8a2a3b",
}
# A student template keeps its twin's colour.
TEMPLATE_DEFAULT_ACCENT.update({tid: TEMPLATE_DEFAULT_ACCENT[f] for tid, f in TEMPLATE_FILES.items()})

# A role counts as an internship when its title or company says so — the
# same reading as the web's experienceTypeFor (lib/career-profile-client.ts).
_INTERNSHIP = re.compile(r"\bintern(ship)?\b", re.I)


def _all_internships(experience) -> bool:
    """True when every role is an internship: the student set then heads the
    section "Internships", which the ATS reference lists as a standard name."""
    roles = [e for e in experience or [] if isinstance(e, dict)]
    return bool(roles) and all(
        _INTERNSHIP.search(f"{e.get('title') or ''} {e.get('company') or ''}") for e in roles
    )


# Résumé page sizes → the CSS @page size each one renders at. A4 is the
# default (India, Europe); Letter is for US applications.
PAGE_SIZES = {"A4": "A4", "Letter": "letter"}

# 4.5:1 against the white page is the WCAG body-text bar, and every template
# default clears it. A lighter accent is the user's to choose: it renders, and
# the picker and the ATS check warn (the user's decision, 2026-12-04).
READABLE_ACCENT_CONTRAST = 4.5
# Headings must never vanish: near-white text is hidden text to a recruiter's
# parsed view, and the ATS reference has the builder block it. Below this the
# template's own colour is used, whatever was chosen.
MIN_ACCENT_CONTRAST = 1.5


def _luminance(hex_color: str) -> float:
    def channel(c: int) -> float:
        v = c / 255
        return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4

    r, g, b = (int(hex_color[i:i + 2], 16) for i in (1, 3, 5))
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)


def contrast_on_white(hex_color: str) -> float:
    return 1.05 / (_luminance(hex_color) + 0.05)


def resolve_accent(accent_color: str | None, template_id: str) -> str:
    """The accent the template renders with: the user's, when it is a
    #RRGGBB colour that can be seen on white, else the template's own."""
    if (
        accent_color
        and re.fullmatch(r"#[0-9a-fA-F]{6}", accent_color)
        and contrast_on_white(accent_color) >= MIN_ACCENT_CONTRAST
    ):
        return accent_color
    return TEMPLATE_DEFAULT_ACCENT[template_id]


def _derived_spacing(line_spacing: float, paragraph_spacing: int) -> dict:
    """Values the templates need beyond the two raw user-facing settings.

    line_spacing/paragraph_spacing only ever mapped to `body { line-height }`
    and the bottom margin of a bullet list — nothing tied the gap *between*
    individual bullets, between distinct experience/education entries, or
    above section headers to either setting, so those stayed fixed no matter
    what the sliders were set to. Per real resume-formatting guidance
    (Teal, WashU Career Engagement, Hireflow — see docs/ai-pipeline.md-style
    reasoning in the commit message): bullet-to-bullet gaps belong in a
    narrow 3-6px band scaled off line_spacing (line spacing governing "space
    within a unit of text" naturally extends to the gap between sibling
    bullets); section-to-section separation should run 1.5-2x a single
    paragraph gap, scaled off paragraph_spacing.

    bullet_gap: 3px at line_spacing's floor (1.0) up to 6px at its ceiling
    (1.6) — see the line-spacing <input type=range> bounds in
    PreviewPanel.tsx.
    section_gap: 1.5x paragraph_spacing, rounded to a whole px.
    """
    bullet_gap = round(3 + (line_spacing - 1.0) * 5, 1)
    section_gap = round(paragraph_spacing * 1.5)
    return {"bullet_gap": bullet_gap, "section_gap": section_gap}


def _experience_entries(experience: list) -> list[dict]:
    """Each role as its own entry, carrying its position in the list.

    Every role prints its full title, company, location and dates line,
    including a second role at the same company. Until 2026-11-01 adjacent
    roles at one employer were grouped under a single company header; the
    ATS reference wants each job as one line of text with its title,
    company and dates within two lines of each other, and the grouped form
    left a promotion's earlier role several lines away from its company in
    the extracted text (ats_check.py's entry-split finding).

    _index is copied on rather than stamped in place: these are
    resume_content's own dicts, and a render detail must not leak into
    stored résumé data. The Studio addresses bullets by that index.
    """
    out = []
    for index, entry in enumerate(experience or []):
        if not entry_prints(entry):
            continue
        projects = [{**p, "_index": n} for n, p in enumerate(entry.get("projects") or []) if entry_prints(p)]
        points, groups = _point_groups(index, entry, projects)
        out.append({**entry, "projects": projects, "_index": index, "_points": points, "_project_groups": groups})
    return out


# What a project inside a job prints on its own line (_job_projects.html).
_PROJECT_HEAD = ("client", "name", "domain", "role", "start")


def _point_groups(index: int, entry: dict, projects: list[dict]):
    """A job's points as the page lists them: (its own points, [(project,
    that project's points)]), each point a (data-field path, text) pair.

    A project with nothing to head it — no client, name, domain, role or
    dates — continues the list above it: its points join the job's own, or
    the project before it. Printed as a block of its own, it opened a gap
    of about a line in the middle of the job's points with nothing to say
    why (the user, 2026-12-05): the parser keeps a second run of points
    under a job as a project. The paths stay the project's, so the Studio
    edits each point where it is stored.
    """
    base = f"experience.{index}"
    own = [(f"{base}.bullets.{i}", b) for i, b in printed_items(entry.get("bullets"))]
    groups: list[tuple[dict, list]] = []
    for p in projects:
        rows = [(f"{base}.projects.{p['_index']}.bullets.{i}", b) for i, b in printed_items(p.get("bullets"))]
        if any(printed_items([p.get(k)]) for k in _PROJECT_HEAD):
            groups.append((p, rows))
        else:
            (groups[-1][1] if groups else own).extend(rows)
    return own, groups


# What makes an entry worth printing. Not its dates: a job left with dates alone
# is one that was emptied.
_ENTRY_TEXT = {
    "title", "company", "location", "bullets", "projects",  # a job
    "name", "client", "domain", "role", "tech_stack", "link", "live_link",  # a project
    "degree", "institution", "year", "gpa", "honors",  # a degree
}


def entry_prints(entry: object) -> bool:
    """Whether a job, a project or a degree has any text to print. One left
    empty printed the mark between its parts: a comma on a line of its own."""
    if not isinstance(entry, dict):
        return False
    for key in _ENTRY_TEXT:
        value = entry.get(key)
        if key == "projects":
            if any(entry_prints(p) for p in value or [] if isinstance(value, list)):
                return True
        elif isinstance(value, list):
            if printed_items(value):
                return True
        elif printed_items([value]):
            return True
    return False


def _entries(entries: list | None) -> list[dict]:
    """The entries that print, each with its place in the résumé's own list,
    which is what the Studio edits by."""
    return [{**e, "_index": n} for n, e in enumerate(entries or []) if entry_prints(e)]


def _list_sep(items: list) -> str:
    """What parts a list printed on one line: a comma, unless an item holds
    one of its own ("AWS Solutions Architect, Associate")."""
    return " | " if any("," in re.sub(r"\([^()]*\)", "", str(i)) for i in items) else ", "


def _skill_lines(content: dict) -> list[dict] | None:
    """The skills as the résumé groups them ("Tools: Power BI, SQL"), one
    line per group; None without groups, and the skills print as one line.

    `skills` stays the list of what is claimed and `skill_groups` only says
    how it is laid out: a skill removed is gone from its group, and one added
    since (a tailoring run's) prints on a last line of its own."""
    skills, groups = content.get("skills"), content.get("skill_groups")
    if not isinstance(skills, list) or not isinstance(groups, list):
        return None
    left = {s.lower(): s for s in skills if isinstance(s, str)}
    lines = []
    for i, group in enumerate(groups):
        if not isinstance(group, dict) or not isinstance(group.get("skills"), list):
            continue
        own = [left.pop(s.lower()) for s in group["skills"] if isinstance(s, str) and s.lower() in left]
        name = str(group.get("name") or "").strip()
        if own and name:
            lines.append({"name": name, "skills": own, "path": f"skill_groups.{i}.skills"})
        else:
            left.update({s.lower(): s for s in own})
    if not lines:
        return None
    # A group's own name read as a skill is already printed, as its label.
    left = {k: v for k, v in left.items() if k not in {line["name"].lower() for line in lines}}
    if left:
        lines.append({"name": "Other", "skills": list(left.values()), "path": "skill_groups.other.skills"})
    return lines


# One point either side of each template's own sizes. Those sizes already sit
# in the 10–12pt band résumé guidance asks for, so "standard" is zero and the
# steps stay inside what is still comfortably readable and parseable.
MAX_SIZE_DELTA = 1


# Ten is the floor nothing may cross. Résumé guidance is consistent that body
# text belongs in 10–12pt and that below 10 it stops being comfortably
# readable; parser studies also report slightly better text extraction at 11pt
# than at 10. The templates now sit at 11pt body, so the small step lands
# exactly on 10 and the large step on 12 — the three steps span the
# recommended band rather than straddling its bottom edge.
MIN_FONT_PT = 10


def _size_stepper(delta: int | None):
    """One of the template's own sizes, moved by *delta* and floored.

    Returned as a callable the template applies per rule, so the arithmetic
    and the floor live here rather than being repeated across fifty CSS
    declarations — where a missed one is invisible until someone measures.
    """
    step = _clamp_size_delta(delta)

    def size(base: float, floor: float = MIN_FONT_PT) -> str:
        # :g drops a trailing .0, so 10 renders as "10" and 9.5 as "9.5".
        # *floor* lets one rule hold a higher minimum: the name keeps the
        # ATS reference's 18pt whatever the heading step.
        return f"{max(MIN_FONT_PT, floor, base + step):g}"

    return size


def _clamp_size_delta(delta: int | None) -> int:
    try:
        return max(-MAX_SIZE_DELTA, min(MAX_SIZE_DELTA, int(delta or 0)))
    except (TypeError, ValueError):
        return 0


def _render_html_meta(
    resume_content: dict,
    template_id: str,
    line_spacing: float = 1.25,
    paragraph_spacing: int = 12,
    font_choice: str = "sans",
    accent_color: str | None = None,
    heading_size_delta: int = 0,
    body_size_delta: int = 0,
    page_size: str = "A4",
) -> tuple[str, dict]:
    """Validate template_id and render resume_content to an HTML string.

    Returns the HTML and {"photo_placeholder": bool} — true when the resume
    carried a photo we could not fetch and the silhouette stood in for it, so
    the Studio can say so rather than let it slip into an export unnoticed.

    Shared by generate_pdf (→ bytes) and count_pdf_pages (→ int), so both
    always render from the exact same template + sanitization path.
    count_pdf_pages always uses the defaults — it measures the from-scratch
    generator's page-overflow compression loop, which doesn't know about a
    user's per-resume spacing/font/color preference.
    """
    if template_id not in ALLOWED_TEMPLATES:
        raise ValueError(
            f"Unknown template: {template_id!r}. Use one of {sorted(ALLOWED_TEMPLATES)}"
        )
    # Keyboard text only, whatever was saved before services/plain_text.py
    # existed: every preview, export and page count renders from this.
    resume_content = plain_deep(resume_content)
    # Each skill once (skill_identity), a résumé saved with repeats included.
    resume_content = tidy_skills(resume_content)
    resume_content, photo_status = _sanitize_resume_content(resume_content)
    used_placeholder = False
    if template_id in TEMPLATES_REQUIRING_PHOTO:
        if photo_status == PHOTO_NONE:
            # The one case the user can actually act on, so the only one
            # worth refusing over: the Studio turns this into the "use your
            # profile photo or upload one" prompt.
            raise PhotoRequiredError(
                f"Template {template_id!r} requires a profile photo, but none was provided."
            )
        if photo_status == PHOTO_UNAVAILABLE:
            contact = resume_content.get("contact") or {}
            resume_content = {
                **resume_content,
                "contact": {**contact, "photo_url": _PLACEHOLDER_AVATAR},
            }
            used_placeholder = True
    # One date style everywhere, "Present" for a role still held: an ATS
    # sums the spans to get total experience (services/resume_dates.py).
    resume_content = tidy_resume_dates(resume_content)
    template = _jinja_env.get_template(f"{TEMPLATE_FILES.get(template_id, template_id)}.html")
    resolved_accent = resolve_accent(accent_color, template_id)
    contact = resume_content.get("contact") if isinstance(resume_content.get("contact"), dict) else {}
    html = template.render(
        **resume_content,
        # The PDF's Title: "Firstname Lastname - Resume", as the ATS
        # reference asks. WeasyPrint takes it from <title>.
        document_title=f"{name_case(contact.get('name'))} - Resume".lstrip(" -") or "Resume",
        page_size=Markup(PAGE_SIZES.get(page_size, PAGE_SIZES["A4"])),
        line_spacing=line_spacing,
        paragraph_spacing=paragraph_spacing,
        # Markup: these two are fixed, server-controlled CSS fragments (a
        # lookup into FONT_STACKS / a regex-checked hex color), never user
        # content — autoescape would otherwise HTML-entity-encode the font
        # stack's quotes inside the <style> block and corrupt the CSS.
        font_family=Markup(FONT_STACKS.get(font_choice, FONT_STACKS["sans"])),
        accent_color=Markup(resolved_accent),
        experience_entries=_experience_entries(resume_content.get("experience") or []),
        project_entries=_entries(resume_content.get("projects")),
        education_entries=_entries(resume_content.get("education")),
        language_entries=[
            {**l, "_index": n} for n, l in enumerate(resume_content.get("languages") or [])
            if isinstance(l, dict) and printed_items([l.get("name")])
        ],
        skill_lines=_skill_lines(resume_content),
        template_set=TEMPLATE_SETS[template_id],
        all_internships=_all_internships(_entries(resume_content.get("experience"))),
        # Applied per declaration by the templates, so the step and its floor
        # are decided in one place. Clamped rather than trusted.
        heading_size=_size_stepper(heading_size_delta),
        body_size=_size_stepper(body_size_delta),
        **_derived_spacing(line_spacing, paragraph_spacing),
    )
    return html, {"photo_placeholder": used_placeholder}


def _render_html(
    resume_content: dict,
    template_id: str,
    line_spacing: float = 1.25,
    paragraph_spacing: int = 12,
    font_choice: str = "sans",
    accent_color: str | None = None,
    heading_size_delta: int = 0,
    body_size_delta: int = 0,
    page_size: str = "A4",
) -> str:
    """_render_html_meta for the callers that only want the document."""
    return _render_html_meta(
        resume_content, template_id, line_spacing, paragraph_spacing, font_choice,
        accent_color, heading_size_delta, body_size_delta, page_size,
    )[0]


# Below this fraction of the page's content area filled, a single-page resume
# reads as "too short" — the advisory banner in Studio / tailoring / generation
# nudges the user to add more content. 0.9 = anything leaving a visible empty
# band roughly a tenth of the page or taller.
UNDERFILL_PAGE_FILL_THRESHOLD = 0.9



def render_resume_html(
    resume_content: dict,
    template_id: str,
    line_spacing: float = 1.25,
    paragraph_spacing: int = 12,
    font_choice: str = "sans",
    accent_color: str | None = None,
    heading_size_delta: int = 0,
    body_size_delta: int = 0,
    page_size: str = "A4",
) -> str:
    """The exact HTML generate_pdf hands to WeasyPrint.

    Public wrapper over _render_html so the Studio can edit the same document
    that will be exported — there is no second copy of the templates to drift.
    Kept as a wrapper rather than renaming the private one so generate_pdf and
    count_pdf_pages are untouched.
    """
    return _render_html(
        resume_content,
        template_id,
        line_spacing,
        paragraph_spacing,
        font_choice,
        accent_color,
        heading_size_delta,
        body_size_delta,
        page_size,
    )


def render_resume_html_with_meta(
    resume_content: dict,
    template_id: str,
    line_spacing: float = 1.25,
    paragraph_spacing: int = 12,
    font_choice: str = "sans",
    accent_color: str | None = None,
    heading_size_delta: int = 0,
    body_size_delta: int = 0,
    page_size: str = "A4",
) -> tuple[str, dict]:
    """render_resume_html plus {"photo_placeholder": bool} for the Studio,
    which has to tell the user when the portrait on screen is a stand-in."""
    return _render_html_meta(
        resume_content,
        template_id,
        line_spacing,
        paragraph_spacing,
        font_choice,
        accent_color,
        heading_size_delta,
        body_size_delta,
        page_size,
    )


def _render_document(
    resume_content: dict,
    template_id: str,
    line_spacing: float = 1.25,
    paragraph_spacing: int = 12,
    font_choice: str = "sans",
    accent_color: str | None = None,
    heading_size_delta: int = 0,
    body_size_delta: int = 0,
    page_size: str = "A4",
):
    """Lay out resume_content with the named template and return a WeasyPrint
    Document. Shared by generate_pdf (→ .write_pdf()), count_pdf_pages, and
    measure_pdf so every path lays out through the exact same renderer.
    """
    import weasyprint  # deferred so import errors surface as ImportError, not module-level

    html = _render_html(
        resume_content, template_id, line_spacing, paragraph_spacing, font_choice, accent_color,
        heading_size_delta, body_size_delta, page_size,
    )
    font_config, font_css = _print_fonts(font_choice)
    source = weasyprint.HTML(string=html, url_fetcher=_blocked_url_fetcher())
    document = source.render(stylesheets=[font_css], font_config=font_config)
    # A contact line that wrapped left a separator at the end of a line
    # ("Hyderabad, India |"). Hidden, not removed: it keeps its width, so the
    # second layout breaks exactly where the first did, and a hidden glyph is
    # not drawn — so it is not in the PDF's text either.
    line_end = _line_end_separators(document)
    if line_end:
        hide = weasyprint.CSS(string="".join(
            f'[data-contact-sep="{i}"]{{visibility:hidden}}' for i in sorted(line_end)
        ))
        document = source.render(stylesheets=[font_css, hide], font_config=font_config)
    return document


def _line_end_separators(document) -> set[int]:
    """Indexes of contact separators that ended a line: the contact item
    after them starts lower on the page. Reaches into WeasyPrint's box tree;
    anything unexpected reads as "none" (the separator simply stays)."""
    found: set[int] = set()
    try:
        for page in document.pages[:1]:
            pending: "tuple[int, float] | None" = None
            for box in page._page_box.descendants():
                element = getattr(box, "element", None)
                if element is None or getattr(box, "position_y", None) is None:
                    continue
                if type(box).__name__ != "InlineBox":
                    continue
                sep = element.get("data-contact-sep")
                if sep is not None:
                    pending = (int(sep), float(box.position_y))
                elif pending and "contact-item" in (element.get("class") or "").split():
                    if float(box.position_y) > pending[1] + 1:
                        found.add(pending[0])
                    pending = None
    except Exception:  # pragma: no cover - defensive against layout-internals drift
        return set()
    return found


def _last_page_fill_fraction(page) -> float:
    """Fraction (0.0–1.0) of *page*'s content area that laid-out content
    actually occupies vertically.

    Walks the page box tree for the lowest content edge and compares it to
    the page's available content height. Reaches into WeasyPrint layout
    internals, so any structural surprise falls back to 1.0 ("full" — the
    caller then never raises a false "too short" alarm).
    """
    try:
        page_box = page._page_box
        available = float(page_box.height)
        if available <= 0:
            return 1.0
        top = page_box.content_box_y()
        max_bottom = top
        for child in page_box.descendants():
            if child is page_box:
                continue
            pos_y = getattr(child, "position_y", None)
            if pos_y is None:
                continue
            try:
                bottom = float(pos_y) + float(child.margin_height())
            except (TypeError, ValueError, AttributeError):
                continue
            if bottom > max_bottom:
                max_bottom = bottom
        fraction = (max_bottom - top) / available
        return min(max(fraction, 0.0), 1.0)
    except Exception:  # pragma: no cover - defensive against layout-internals drift
        return 1.0


def _page_meta(document) -> dict:
    """Page-fit summary for a rendered Document: page count, how full the last
    page is, and whether a single-page resume is short enough to warn about.
    """
    pages = document.pages
    page_count = len(pages)
    page_fill = _last_page_fill_fraction(pages[-1]) if pages else 1.0
    return {
        "page_count": page_count,
        "page_fill": round(page_fill, 4),
        "underfilled": page_count == 1 and page_fill < UNDERFILL_PAGE_FILL_THRESHOLD,
    }


def generate_pdf(
    resume_content: dict,
    template_id: str,
    line_spacing: float = 1.25,
    paragraph_spacing: int = 12,
    font_choice: str = "sans",
    accent_color: str | None = None,
    heading_size_delta: int = 0,
    body_size_delta: int = 0,
    page_size: str = "A4",
) -> bytes:
    """Render resume_content with the named template and return PDF bytes.

    Args:
        resume_content: Dict with keys: contact, experience, education, skills.
        template_id: One of ALLOWED_TEMPLATES.
        line_spacing: CSS line-height multiplier (matches Resume.line_spacing).
        paragraph_spacing: Space in px after each bullet list / summary /
            plain list (matches Resume.paragraph_spacing) — the "how much
            air is between sections" knob, distinct from line_spacing's
            "how tight are lines within a paragraph".
        font_choice: Key into FONT_STACKS (matches Resume.font_choice).
        accent_color: "#RRGGBB" or None for the template's own default
            (matches Resume.accent_color).

    Returns:
        Raw PDF bytes (starts with b"%PDF").

    Raises:
        ValueError: If template_id is not in ALLOWED_TEMPLATES.
    """
    document = _render_document(
        resume_content, template_id, line_spacing, paragraph_spacing, font_choice, accent_color,
        heading_size_delta, body_size_delta, page_size,
    )
    return document.write_pdf()


def generate_pdf_with_meta(
    resume_content: dict,
    template_id: str,
    line_spacing: float = 1.25,
    paragraph_spacing: int = 12,
    font_choice: str = "sans",
    accent_color: str | None = None,
    heading_size_delta: int = 0,
    body_size_delta: int = 0,
    page_size: str = "A4",
) -> tuple[bytes, dict]:
    """Like generate_pdf but renders once and also returns _page_meta() —
    used by the preview endpoint so the "resume is shorter than a page"
    advisory needs no second WeasyPrint pass.
    """
    document = _render_document(
        resume_content, template_id, line_spacing, paragraph_spacing, font_choice, accent_color,
        heading_size_delta, body_size_delta, page_size,
    )
    return document.write_pdf(), _page_meta(document)


def count_pdf_pages(resume_content: dict, template_id: str) -> int:
    """Render resume_content and return the actual number of PDF pages.

    Uses WeasyPrint's render() (not write_pdf()) so we get a Document with
    a real .pages list instead of guessing page count from word/line counts —
    the only way to know if content fits the page-count budget is to lay it
    out exactly as the real renderer would.
    """
    return len(_render_document(resume_content, template_id).pages)


def measure_pdf(resume_content: dict, template_id: str) -> dict:
    """Render resume_content with the template defaults and return _page_meta()
    (page_count / page_fill / underfilled). Used by the from-scratch generate
    endpoint, which has no per-resume spacing prefs to honor yet.
    """
    return _page_meta(_render_document(resume_content, template_id))


def _render_letter_html(contact: dict, date_str: str, body: str) -> str:
    """Render a cover letter to an HTML string. Separate from _render_html
    since letter content isn't shaped like resume_content (no experience/
    education/skills sections) and needs no photo_url sanitization — the
    letter template never renders an image."""
    template = _jinja_env.get_template("cover_letter.html")
    return template.render(contact=plain_deep(contact), date_str=date_str, body=plain_text(body))


def generate_letter_pdf(contact: dict, date_str: str, body: str) -> bytes:
    """Render a cover letter and return PDF bytes."""
    import weasyprint  # deferred, same reason as generate_pdf

    html = _render_letter_html(contact, date_str, body)
    return weasyprint.HTML(string=html, url_fetcher=_blocked_url_fetcher()).write_pdf()


async def upload_letter_pdf(
    pdf_bytes: bytes,
    user_id: str,
    cover_letter_id: str,
    supabase_client,
) -> str:
    """Upload a cover letter PDF to the same Storage bucket resumes use
    (no separate bucket provisioning needed), under its own path prefix."""
    path = f"cover-letters/{user_id}/{cover_letter_id}.pdf"
    supabase_client.storage.from_("resumes").upload(
        path,
        pdf_bytes,
        {"content-type": "application/pdf", "upsert": "true"},
    )
    return path


def _blocked_url_fetcher():
    """Default-deny fetcher: only data: URIs are allowed, no network/file access.

    Belt-and-suspenders alongside _sanitize_resume_content — even if some other
    field is ever rendered as a fetchable URL, WeasyPrint cannot reach the
    network or local filesystem while generating a PDF. Any other scheme raises
    ValueError, which WeasyPrint catches and skips that resource.

    WeasyPrint 70 takes a URLFetcher object, not a function: it reads
    `_fail_on_errors` off the fetcher, and `urls.default_url_fetcher` is gone,
    so the old function broke every photo template's render. A new instance
    per render, because URLFetcher keeps per-request state between calls.

    `allowed_protocols={"data"}` cannot be used, and this is not cosmetic:
    WeasyPrint tests it with `url.split('://', 1)[0]`, and a data: URI has no
    '//' at all, so the whole URI gets compared against the allowlist, never
    matches, and every inlined photo is dropped from the document. That is
    why a resume's portrait never reached an exported PDF even on the trusted
    host. Do the scheme check the way RFC 3986 writes it instead, then let
    WeasyPrint's own DataHandler do the read.
    """
    from weasyprint.urls import URLFetcher

    class _DataOnlyURLFetcher(URLFetcher):
        def __init__(self):
            super().__init__(allowed_protocols=None)

        def fetch(self, url, headers=None):
            if url.split(":", 1)[0].lower() != "data":
                raise ValueError(f"URI uses disallowed protocol: {url}")
            return super().fetch(url, headers)

    return _DataOnlyURLFetcher()


async def upload_pdf(
    pdf_bytes: bytes,
    user_id: str,
    resume_id: str,
    supabase_client,
) -> str:
    """Upload PDF bytes to Supabase Storage and return the storage path.

    Args:
        pdf_bytes: Raw PDF bytes to upload.
        user_id: Owner's user UUID.
        resume_id: Resume UUID used as the filename.
        supabase_client: Initialised Supabase client.

    Returns:
        Storage path string in the format "resumes/{user_id}/{resume_id}.pdf".
    """
    path = f"resumes/{user_id}/{resume_id}.pdf"
    supabase_client.storage.from_("resumes").upload(
        path,
        pdf_bytes,
        {"content-type": "application/pdf", "upsert": "true"},
    )
    return path


def get_signed_url(
    storage_path: str,
    supabase_client,
    expires_in: int = 3600,
) -> str:
    """Generate a time-limited signed URL for a stored PDF.

    Args:
        storage_path: Path returned by upload_pdf (e.g. "resumes/uid/rid.pdf").
        supabase_client: Initialised Supabase client.
        expires_in: Seconds until the signed URL expires (default 3600).

    Returns:
        Signed URL string.
    """
    result = supabase_client.storage.from_("resumes").create_signed_url(
        storage_path, expires_in
    )
    return result["signedURL"]
