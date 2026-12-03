"""Tests for the PDF generation service (pdf.py).

The generate_pdf tests call WeasyPrint directly and require system-level
libraries (cairo, pango, gobject).  If WeasyPrint cannot be imported the
tests are skipped gracefully rather than erroring.
"""

import re
from unittest.mock import MagicMock, patch

import pytest

# ---------------------------------------------------------------------------
# Skip the WeasyPrint-dependent tests if the library cannot be imported.
# ---------------------------------------------------------------------------
weasyprint = pytest.importorskip("weasyprint")

from app.services.pdf import (  # noqa: E402
    ALLOWED_TEMPLATES,
    UNDERFILL_PAGE_FILL_THRESHOLD,
    PhotoRequiredError,
    TEMPLATES_REQUIRING_PHOTO,
    _PLACEHOLDER_AVATAR,
    _blocked_url_fetcher,
    _email_link,
    _phone_link,
    _render_document,
    _render_html,
    _render_letter_html,
    _url_link,
    generate_letter_pdf,
    generate_pdf,
    generate_pdf_with_meta,
    get_signed_url,
    measure_pdf,
    render_resume_html_with_meta,
    upload_pdf,
)

# ---------------------------------------------------------------------------
# ats_sidebar/ats_professional are built around a photo banner, so a photo
# matters to them in a way it does not to the other three. Two different
# things can go wrong, and they get opposite treatment:
#
#   no photo_url at all      -> PhotoRequiredError, because the user is the
#                               only one who can fix it and the Studio turns
#                               the refusal into a prompt.
#   photo_url we cannot use  -> render anyway with _PLACEHOLDER_AVATAR. An
#     (untrusted host, 404,     untrusted host is still never fetched; the
#      timeout, oversized)      point is that our failure is not the user's,
#                               and must not kill a render they expect.
#
# Tests that need one of these templates to succeed attach a trusted,
# mocked-fetchable photo_url with the helper below.
# ---------------------------------------------------------------------------
TRUSTED_HOST = "https://test-project.supabase.co"

# A real (1x1, transparent) PNG, not a stub carrying the PNG magic number.
# The renderer has to actually decode this: the tests that assert a photo
# reaches the PDF measure WeasyPrint's laid-out image box, and bytes that
# merely look like a PNG get dropped at decode time — indistinguishable from
# the fetcher bug those tests exist to catch.
_ONE_PIXEL_PNG = bytes.fromhex(
    "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489"
    "0000000d49444154789c6360606060000000050001a5f645ee0000000049454e44ae426082"
)


def _with_trusted_photo(resume: dict, avatar_store, path: str = "/storage/v1/object/public/avatars/u/r.png") -> dict:
    photo_url = f"{TRUSTED_HOST}{path}"
    avatar_store.put(photo_url, _ONE_PIXEL_PNG)
    return {**resume, "contact": {**resume["contact"], "photo_url": photo_url}}


def _resume_for_template(template_id: str, base: dict, avatar_store) -> dict:
    """base as-is for templates that don't require a photo; base + a
    trusted mocked photo for the two that do."""
    if template_id in TEMPLATES_REQUIRING_PHOTO:
        return _with_trusted_photo(base, avatar_store)
    return base


@pytest.fixture
def trusted_settings():
    """Patches app.services.pdf.settings.supabase_url to TRUSTED_HOST so a
    _with_trusted_photo photo_url passes the host-allowlist check in
    _sanitize_resume_content."""
    with patch("app.services.pdf.settings") as mock_settings:
        mock_settings.supabase_url = TRUSTED_HOST
        yield mock_settings

SAMPLE_RESUME = {
    "contact": {
        "name": "Jane Doe",
        "email": "jane@example.com",
        "phone": "555-0100",
        "location": "NYC",
    },
    "headline": "Senior Software Engineer",
    "summary": "Backend engineer with 6 years building distributed systems.",
    "experience": [
        {
            "company": "Acme Corp",
            "title": "Engineer",
            "start": "2022",
            "end": "2024",
            "bullets": ["Built APIs", "Led team of 3"],
        }
    ],
    "projects": [
        {
            "name": "Campus Marketplace",
            "tech_stack": "React, Supabase",
            "link": "https://github.com/jane/campus-marketplace",
            "start": "2024-01",
            "end": "2024-05",
            "bullets": ["Built a full-stack listings app", "Reached 200 active users"],
        }
    ],
    "education": [
        {
            "institution": "MIT",
            "degree": "B.S. Computer Science",
            "year": "2018\u20132022",
        }
    ],
    "skills": ["Python", "FastAPI", "PostgreSQL"],
    "languages": [{"name": "English", "level": "Native"}, {"name": "Spanish", "level": "B2"}],
    "certifications": ["AWS Certified Solutions Architect"],
    "awards": ["Employee of the Year 2023"],
}


# ---------------------------------------------------------------------------
# generate_pdf tests
# ---------------------------------------------------------------------------


def test_generate_pdf_returns_bytes_ats_clean():
    pdf = generate_pdf(SAMPLE_RESUME, "ats_clean")
    assert isinstance(pdf, bytes)
    assert pdf[:4] == b"%PDF"


def test_generate_pdf_returns_bytes_ats_modern():
    pdf = generate_pdf(SAMPLE_RESUME, "ats_modern")
    assert isinstance(pdf, bytes)
    assert pdf[:4] == b"%PDF"


def test_generate_pdf_returns_bytes_ats_sidebar(avatar_store, trusted_settings):
    resume = _with_trusted_photo(SAMPLE_RESUME, avatar_store)
    pdf = generate_pdf(resume, "ats_sidebar")
    assert isinstance(pdf, bytes)
    assert pdf[:4] == b"%PDF"


def test_generate_pdf_returns_bytes_ats_professional(avatar_store, trusted_settings):
    resume = _with_trusted_photo(SAMPLE_RESUME, avatar_store)
    pdf = generate_pdf(resume, "ats_professional")
    assert isinstance(pdf, bytes)
    assert pdf[:4] == b"%PDF"


def test_generate_pdf_returns_bytes_ats_minimal():
    pdf = generate_pdf(SAMPLE_RESUME, "ats_minimal")
    assert isinstance(pdf, bytes)
    assert pdf[:4] == b"%PDF"


def test_generate_pdf_renders_projects_section_on_every_template(avatar_store, trusted_settings):
    """Projects is a standalone section (separate from experience) — students
    without work history typically have projects instead."""
    for template_id in sorted(ALLOWED_TEMPLATES):
        resume = _resume_for_template(template_id, SAMPLE_RESUME, avatar_store)
        pdf = generate_pdf(resume, template_id)
        assert pdf[:4] == b"%PDF"


def test_generate_pdf_works_with_projects_but_no_experience(avatar_store, trusted_settings):
    """The exact student scenario: no work experience, only projects."""
    student_resume = {
        "contact": {"name": "Alex Student", "email": "alex@example.com"},
        "experience": [],
        "projects": [
            {
                "name": "Hackathon Winner App",
                "tech_stack": "Python, Flask",
                "bullets": ["Built in 24 hours", "Won 1st place among 40 teams"],
            }
        ],
        "education": [{"institution": "State University", "degree": "B.S. CS", "year": "2026"}],
        "skills": ["Python", "Flask"],
    }
    for template_id in sorted(ALLOWED_TEMPLATES):
        resume = _resume_for_template(template_id, student_resume, avatar_store)
        pdf = generate_pdf(resume, template_id)
        assert pdf[:4] == b"%PDF"


def test_generate_pdf_new_templates_work_without_optional_fields(avatar_store, trusted_settings):
    """Headline, languages, certifications, awards are all optional — photo
    is too for ats_minimal, but ats_sidebar/ats_professional require one
    (see the PhotoRequiredError tests below)."""
    minimal_resume = {
        "contact": {"name": "Jane Doe", "email": "jane@example.com"},
        "experience": [],
        "education": [],
        "skills": [],
    }
    for template_id in ("ats_sidebar", "ats_professional", "ats_minimal"):
        resume = _resume_for_template(template_id, minimal_resume, avatar_store)
        pdf = generate_pdf(resume, template_id)
        assert pdf[:4] == b"%PDF"


def test_generate_pdf_raises_without_photo_for_sidebar_template():
    resume = {**SAMPLE_RESUME, "contact": {k: v for k, v in SAMPLE_RESUME["contact"].items() if k != "photo_url"}}
    with pytest.raises(PhotoRequiredError):
        generate_pdf(resume, "ats_sidebar")


def test_generate_pdf_raises_without_photo_for_professional_template():
    resume = {**SAMPLE_RESUME, "contact": {k: v for k, v in SAMPLE_RESUME["contact"].items() if k != "photo_url"}}
    with pytest.raises(PhotoRequiredError):
        generate_pdf(resume, "ats_professional")


TEMPLATE_DEFAULT_ACCENT_LOWER = {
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
}
# A student template keeps its twin's colour.
TEMPLATE_DEFAULT_ACCENT_LOWER.update({
    "student_clean": "#111111", "student_modern": "#5c6bc0",
    "student_minimal": "#1a1a1a", "student_technical": "#00695c",
    "student_collegiate": "#1f2a44", "student_placement": "#0b5c8a",
    "ats_corporate": "#1d3a5f", "ats_standard": "#111111", "ats_impact": "#8a2a3b",
})


def test_every_template_declares_a_default_accent():
    """A template missing from TEMPLATE_DEFAULT_ACCENT raises a KeyError
    mid-render, so the map has to cover the allowlist exactly."""
    from app.services.pdf import TEMPLATE_DEFAULT_ACCENT

    assert set(TEMPLATE_DEFAULT_ACCENT) == ALLOWED_TEMPLATES
    assert set(TEMPLATE_DEFAULT_ACCENT_LOWER) == ALLOWED_TEMPLATES


@pytest.mark.parametrize("template_id", sorted(ALLOWED_TEMPLATES))
def test_default_font_and_accent_preserve_original_look(template_id, avatar_store, trusted_settings):
    """With no font_choice/accent_color override, every template must render
    with the exact hex it always used — a regression guard so introducing
    customization can't shift the look of an existing saved resume."""
    resume = _resume_for_template(template_id, SAMPLE_RESUME, avatar_store)
    html = _render_html(resume, template_id)
    assert "Arial, Helvetica, sans-serif" in html
    assert TEMPLATE_DEFAULT_ACCENT_LOWER[template_id] in html.lower()


@pytest.mark.parametrize("template_id", sorted(ALLOWED_TEMPLATES))
def test_font_choice_overrides_body_font_stack(template_id, avatar_store, trusted_settings):
    resume = _resume_for_template(template_id, SAMPLE_RESUME, avatar_store)
    html = _render_html(resume, template_id, font_choice="serif")
    assert 'Georgia, "Times New Roman", serif' in html
    assert "Arial, Helvetica, sans-serif" not in html


@pytest.mark.parametrize(
    "template_id", ["ats_clean", "ats_modern", "ats_sidebar", "ats_professional", "ats_minimal"]
)
def test_accent_color_override_appears_instead_of_default(template_id, avatar_store, trusted_settings):
    """Compares against the *default* render, not a literal hex absence —
    ats_minimal's own base text color happens to equal its default accent
    hex (#1a1a1a is both), so asserting the old hex is gone entirely would
    be wrong: it must still appear for unrelated body text."""
    resume = _resume_for_template(template_id, SAMPLE_RESUME, avatar_store)
    default_html = _render_html(resume, template_id)
    default_count = default_html.lower().count(TEMPLATE_DEFAULT_ACCENT_LOWER[template_id])
    html = _render_html(resume, template_id, accent_color="#0b6e3a")
    assert "#0b6e3a" in html
    assert html.lower().count(TEMPLATE_DEFAULT_ACCENT_LOWER[template_id]) < default_count


@pytest.mark.parametrize("template_id", sorted(ALLOWED_TEMPLATES))
def test_an_accent_that_cannot_be_seen_falls_back_to_the_templates_own(template_id, avatar_store, trusted_settings):
    """Near-white headings are hidden text to a recruiter's parsed view — the
    ATS reference has the builder block them. One renders as the template's
    default instead."""
    resume = _resume_for_template(template_id, SAMPLE_RESUME, avatar_store)
    default_html = _render_html(resume, template_id)
    for light in ("#ffffff", "#f5f5f5", "#ffee88", "#ffff00", "#d8d8d8"):
        assert _render_html(resume, template_id, accent_color=light) == default_html, light


def test_every_template_default_accent_reads_on_white():
    from app.services.pdf import READABLE_ACCENT_CONTRAST, TEMPLATE_DEFAULT_ACCENT, contrast_on_white
    for template_id, accent in TEMPLATE_DEFAULT_ACCENT.items():
        assert contrast_on_white(accent) >= READABLE_ACCENT_CONTRAST, template_id


# The wheel from 193,88,31 to 75,121,195, reported as not showing (2026-12-04):
# all of it is lighter than 4.5:1, and was replaced by the template's colour.
WHEEL = ["#c1581f", "#c18e23", "#c1c128", "#90c22c", "#37c235", "#39c264", "#42c3be", "#479fc3", "#4b79c3"]


@pytest.mark.parametrize("template_id", sorted(ALLOWED_TEMPLATES))
def test_a_light_accent_renders_as_chosen(template_id):
    from app.services.pdf import READABLE_ACCENT_CONTRAST, contrast_on_white, resolve_accent
    for shade in WHEEL:
        assert contrast_on_white(shade) < READABLE_ACCENT_CONTRAST
        assert resolve_accent(shade, template_id) == shade


@pytest.mark.parametrize("template_id", ["ats_clean", "ats_banner", "ats_standard"])
def test_a_light_accent_reaches_the_page(template_id):
    assert "#37c235" in _render_html(SAMPLE_RESUME, template_id, accent_color="#37c235")


def test_the_picker_starts_on_the_templates_own_colour():
    """The Studio's copy of these (TypePanel.tsx) had fallen behind: the newer
    templates showed black."""
    import pathlib
    import re as _re
    from app.services.pdf import TEMPLATE_DEFAULT_ACCENT
    source = (pathlib.Path(__file__).parents[2] / "web/components/studio/controls/TypePanel.tsx").read_text("utf8")
    table = source[source.index("TEMPLATE_DEFAULT_ACCENT"):source.index("};")]
    assert dict(_re.findall(r'(\w+): "(#[0-9a-f]{6})"', table)) == TEMPLATE_DEFAULT_ACCENT


def test_unknown_font_choice_falls_back_to_sans():
    html = _render_html(SAMPLE_RESUME, "ats_clean", font_choice="not-a-real-font")
    assert "Arial, Helvetica, sans-serif" in html


def test_generate_pdf_invalid_template_raises():
    with pytest.raises(ValueError, match="Unknown template"):
        generate_pdf(SAMPLE_RESUME, "unknown_template")


# ---------------------------------------------------------------------------
# Page-fit metadata: measure_pdf / generate_pdf_with_meta feed the "resume is
# shorter than a page" advisory shown after generation, tailoring, and in the
# Studio preview pane.
# ---------------------------------------------------------------------------

# Deliberately sparse — a name, one short role, one line of education. Renders
# well under a single page.
SHORT_RESUME = {
    "contact": {"name": "Sam Short", "email": "sam@example.com"},
    "experience": [
        {"company": "Acme", "title": "Intern", "start": "2023", "end": "2023", "bullets": ["Helped out"]}
    ],
    "education": [{"institution": "State U", "degree": "B.S. CS", "year": "2024"}],
    "skills": ["Python"],
}

# Deliberately overflowing — many roles, many bullets, a big skills block. Runs
# past one page on every template.
LONG_RESUME = {
    "contact": {
        "name": "Pat Long",
        "email": "pat@example.com",
        "phone": "555-0199",
        "location": "Boston, MA",
    },
    "summary": "Staff engineer with 12 years across platform, infra, and product teams. " * 3,
    "experience": [
        {
            "company": f"Company {i}",
            "title": "Senior Software Engineer",
            "start": f"20{10 + i}",
            "end": f"20{11 + i}",
            "bullets": [
                "Led a cross-functional team to deliver a major platform migration ahead of schedule",
                "Cut p99 API latency by 45% by redesigning the caching and connection-pool layers",
                "Mentored five engineers, three of whom were promoted within the year",
                "Owned the on-call rotation and drove a 60% reduction in paging volume",
                "Designed and shipped the multi-region failover strategy still in use today",
            ],
        }
        for i in range(6)
    ],
    "education": [
        {"institution": "MIT", "degree": "B.S. Computer Science", "year": "2006–2010"},
        {"institution": "Georgia Tech", "degree": "M.S. Computer Science", "year": "2011–2013"},
    ],
    "skills": {
        "Languages": ["Python", "Go", "Rust", "TypeScript", "Java", "C++"],
        "Infra": ["Kubernetes", "Terraform", "AWS", "GCP", "Kafka", "PostgreSQL"],
        "Practices": ["TDD", "CI/CD", "Observability", "Incident response", "Design review"],
    },
}


def test_measure_pdf_returns_page_fit_dict():
    meta = measure_pdf(SAMPLE_RESUME, "ats_clean")
    assert set(meta) == {"page_count", "page_fill", "underfilled"}
    assert meta["page_count"] >= 1
    assert 0.0 <= meta["page_fill"] <= 1.0
    assert isinstance(meta["underfilled"], bool)


def test_measure_pdf_flags_a_resume_shorter_than_a_page():
    meta = measure_pdf(SHORT_RESUME, "ats_clean")
    assert meta["page_count"] == 1
    assert meta["page_fill"] < UNDERFILL_PAGE_FILL_THRESHOLD
    assert meta["underfilled"] is True


def test_measure_pdf_does_not_flag_a_resume_that_overflows_one_page():
    meta = measure_pdf(LONG_RESUME, "ats_clean")
    assert meta["page_count"] > 1
    assert meta["underfilled"] is False


def test_generate_pdf_with_meta_returns_bytes_and_page_fit():
    pdf, meta = generate_pdf_with_meta(SHORT_RESUME, "ats_clean")
    assert pdf[:4] == b"%PDF"
    assert meta["underfilled"] is True

    pdf, meta = generate_pdf_with_meta(LONG_RESUME, "ats_clean")
    assert pdf[:4] == b"%PDF"
    assert meta["underfilled"] is False


# ---------------------------------------------------------------------------
# SSRF protection: contact.photo_url must not trigger server-side fetches
# to untrusted hosts (e.g. cloud metadata endpoints, internal services).
# ---------------------------------------------------------------------------


def test_untrusted_photo_url_is_never_fetched_and_falls_back_to_placeholder(avatar_store):
    """A photo_url aimed at an internal/metadata host must not be fetched.

    Photos only ever come out of our own storage bucket, by object path, so
    nothing is downloaded at all. The render still succeeds — with the
    silhouette, not the attacker's URL, and certainly not the response body."""
    malicious_resume = {
        **SAMPLE_RESUME,
        "contact": {**SAMPLE_RESUME["contact"], "photo_url": "http://169.254.169.254/secret"},
    }
    html = _render_html(malicious_resume, "ats_sidebar")
    assert "169.254.169.254" not in html
    assert _PLACEHOLDER_AVATAR in html
    assert avatar_store.downloads == []
    assert generate_pdf(malicious_resume, "ats_sidebar")[:4] == b"%PDF"


def test_file_scheme_photo_url_is_never_read_and_falls_back_to_placeholder(avatar_store):
    malicious_resume = {
        **SAMPLE_RESUME,
        "contact": {**SAMPLE_RESUME["contact"], "photo_url": "file:///etc/passwd"},
    }
    html = _render_html(malicious_resume, "ats_professional")
    assert "/etc/passwd" not in html
    assert _PLACEHOLDER_AVATAR in html
    assert avatar_store.downloads == []
    assert generate_pdf(malicious_resume, "ats_professional")[:4] == b"%PDF"


# ---------------------------------------------------------------------------
# Photo templates crop the image to a fixed box (object-fit: cover) instead
# of stretching it, and only emit the <img> when a trusted photo_url is set.
# ---------------------------------------------------------------------------


def test_sidebar_photo_template_crops_not_stretches(avatar_store, trusted_settings):
    resume = _with_trusted_photo(SAMPLE_RESUME, avatar_store)
    html = _render_html(resume, "ats_sidebar")
    assert "object-fit: cover" in html


def test_professional_photo_template_crops_not_stretches(avatar_store, trusted_settings):
    resume = _with_trusted_photo(SAMPLE_RESUME, avatar_store)
    html = _render_html(resume, "ats_professional")
    assert "object-fit: cover" in html


def test_sidebar_template_raises_when_photo_absent():
    resume = {
        **SAMPLE_RESUME,
        "contact": {k: v for k, v in SAMPLE_RESUME["contact"].items() if k != "photo_url"},
    }
    with pytest.raises(PhotoRequiredError):
        _render_html(resume, "ats_sidebar")


def test_sidebar_template_embeds_photo_when_trusted(avatar_store, trusted_settings):
    """A trusted Supabase photo URL must be fetched and inlined as a data:
    URI — _blocked_url_fetcher rejects http/https at render time no matter
    how trusted the host is, so the raw URL can never reach the <img> tag."""
    resume = _with_trusted_photo(SAMPLE_RESUME, avatar_store)
    photo_url = resume["contact"]["photo_url"]
    html = _render_html(resume, "ats_sidebar")
    assert 'class="photo"' in html
    assert "data:image/png;base64," in html
    assert photo_url not in html


def test_sidebar_template_uses_placeholder_when_fetch_fails(avatar_store, trusted_settings):
    """A trusted URL that 404s (a deleted avatar) is our failure, not the
    user's. The template they picked still renders, standing the silhouette
    in for the portrait, and the caller is told so it can warn them."""
    photo_url = f"{TRUSTED_HOST}/storage/v1/object/public/avatars/u/r.png"
    # Nothing stored at that path: the photo was deleted.
    resume = {
        **SAMPLE_RESUME,
        "contact": {**SAMPLE_RESUME["contact"], "photo_url": photo_url},
    }
    html, meta = render_resume_html_with_meta(resume, "ats_sidebar")
    assert _PLACEHOLDER_AVATAR in html
    assert meta["photo_placeholder"] is True


def test_oversized_photo_falls_back_to_placeholder(avatar_store, trusted_settings):
    """Over _MAX_PHOTO_BYTES the fetch returns None. Same reasoning: the
    resume renders, with the stand-in."""
    photo_url = f"{TRUSTED_HOST}/storage/v1/object/public/avatars/u/big.png"
    avatar_store.put(photo_url, b"x" * (5 * 1024 * 1024 + 1))
    resume = {
        **SAMPLE_RESUME,
        "contact": {**SAMPLE_RESUME["contact"], "photo_url": photo_url},
    }
    html, meta = render_resume_html_with_meta(resume, "ats_professional")
    assert _PLACEHOLDER_AVATAR in html
    assert meta["photo_placeholder"] is True


def test_a_usable_photo_reports_no_placeholder(avatar_store, trusted_settings):
    resume = _with_trusted_photo(SAMPLE_RESUME, avatar_store)
    html, meta = render_resume_html_with_meta(resume, "ats_sidebar")
    assert _PLACEHOLDER_AVATAR not in html
    assert meta["photo_placeholder"] is False


# ---------------------------------------------------------------------------
# The photo has to survive all the way into the PDF, not just into the HTML.
# WeasyPrint's own allowed_protocols check compares url.split('://')[0]
# against the allowlist; a data: URI has no '//', so the entire URI was
# compared, never matched, and every inlined portrait was silently dropped
# from the rendered document. Asserting on the HTML alone cannot see that —
# these go through WeasyPrint.
# ---------------------------------------------------------------------------


def _pdf_draws_an_image(resume: dict, template_id: str) -> bool:
    """True when WeasyPrint laid out an actual image box for the photo."""
    document = _render_document(resume, template_id)

    def boxes(box):
        yield box
        for child in getattr(box, "children", None) or ():
            yield from boxes(child)

    # Any *ReplacedBox: an image the renderer actually decoded and gave a box
    # to. Which flavour depends on the template's CSS — the two photo
    # templates lay theirs out as a flex item, so it is a BlockReplacedBox,
    # not the InlineReplacedBox a bare <img> in flow would produce.
    return any(
        type(b).__name__.endswith("ReplacedBox")
        for page in document.pages
        for b in boxes(page._page_box)
    )


@pytest.mark.parametrize("template_id", sorted(TEMPLATES_REQUIRING_PHOTO))
def test_a_trusted_photo_actually_reaches_the_pdf(template_id, avatar_store, trusted_settings):
    resume = _with_trusted_photo(SAMPLE_RESUME, avatar_store)
    assert _pdf_draws_an_image(resume, template_id)


def test_the_data_only_fetcher_still_refuses_every_other_scheme():
    """The scheme check that replaced allowed_protocols must not have
    widened what the renderer can reach."""
    fetcher = _blocked_url_fetcher()
    for blocked in (
        "http://169.254.169.254/latest/meta-data/",
        "https://example.test/a.png",
        "file:///etc/passwd",
        "ftp://example.test/a.png",
    ):
        with pytest.raises(ValueError, match="disallowed protocol"):
            fetcher.fetch(blocked)


def test_a_render_sends_no_request_to_a_url_in_the_document():
    """Test CODE-003, against a real endpoint: a local server that counts
    what it receives. The same document rendered with WeasyPrint's own
    fetcher does reach it (so the server is listening and the test can't
    pass by accident); rendered the way the app renders, nothing arrives."""
    import http.server
    import threading

    hits: list[str] = []

    class Endpoint(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            hits.append(self.path)
            self.send_response(404)
            self.end_headers()

        def log_message(self, *args):
            pass

    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Endpoint)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        base = f"http://127.0.0.1:{server.server_port}"
        document = (
            f'<link rel="stylesheet" href="{base}/sheet.css">'
            f'<style>@import url("{base}/import.css"); p {{ background: url("{base}/bg.png") }}</style>'
            f'<p><img src="{base}/img.png"> x</p>'
        )
        weasyprint.HTML(string=document).write_pdf()
        assert hits, "the endpoint should have been reached without the app's fetcher"
        hits.clear()

        weasyprint.HTML(string=document, url_fetcher=_blocked_url_fetcher()).write_pdf()
        assert hits == []
    finally:
        server.shutdown()


# ---------------------------------------------------------------------------
# Missing contact fields must be omitted, not rendered as the literal
# string "None" (Jinja2 stringifies Python None unlike JS's undefined) —
# ats_clean and ats_modern used to interpolate contact.location directly.
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("template_id", ["ats_clean", "ats_modern", "ats_professional", "ats_minimal", "ats_sidebar"])
def test_render_html_omits_missing_location_instead_of_the_word_none(template_id, avatar_store, trusted_settings):
    resume = {
        **SAMPLE_RESUME,
        "contact": {**SAMPLE_RESUME["contact"], "location": None},
    }
    resume = _resume_for_template(template_id, resume, avatar_store)
    html = _render_html(resume, template_id)
    assert "None" not in html


@pytest.mark.parametrize("template_id", ["ats_clean", "ats_modern"])
def test_render_html_still_shows_location_when_present(template_id):
    html = _render_html(SAMPLE_RESUME, template_id)
    assert SAMPLE_RESUME["contact"]["location"] in html


# ---------------------------------------------------------------------------
# The headline slot under the name is gone entirely — every template used
# to render it, whatever content.headline held (a bare job title reads as
# redundant padding next to Experience; per-resume dedup heuristics kept
# missing real-world phrasing variants). Simplest correct fix: never render
# it, regardless of what's stored.
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("template_id", ["ats_clean", "ats_modern", "ats_professional", "ats_minimal", "ats_sidebar"])
def test_render_html_never_renders_a_headline(template_id, avatar_store, trusted_settings):
    resume = {**SAMPLE_RESUME, "headline": "Sr. Business Analyst"}
    resume = _resume_for_template(template_id, resume, avatar_store)
    html = _render_html(resume, template_id)
    assert '<div class="headline">' not in html
    # SAMPLE_RESUME's headline text doesn't otherwise appear anywhere else
    # in this fixture (unlike the job-title case), so a plain absence check
    # is sufficient here.
    assert "Sr. Business Analyst" not in html


# ---------------------------------------------------------------------------
# .btxt used to hard-cap bullet text at max-height: 3.75em (exactly 3 lines
# at the DEFAULT line-height of 1.25) with overflow: hidden. Since
# line-height became a user-adjustable per-resume setting, any value above
# the default made that box too short for its own 3 lines, silently
# clipping the last line's tail — reported directly against a rendered PDF.
# Fix: bullets just wrap naturally, however many lines they need.
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("template_id", ["ats_clean", "ats_modern", "ats_professional", "ats_minimal", "ats_sidebar"])
def test_render_html_bullets_have_no_height_clip_at_any_line_spacing(template_id, avatar_store, trusted_settings):
    resume = _resume_for_template(template_id, SAMPLE_RESUME, avatar_store)
    html = _render_html(resume, template_id, line_spacing=1.6)
    btxt_rule = re.search(r"\.btxt\s*\{[^}]*\}", html)
    assert btxt_rule is not None
    assert "max-height" not in btxt_rule.group()
    assert "overflow" not in btxt_rule.group()


def test_render_html_does_not_truncate_a_long_bullet_at_increased_line_spacing():
    long_bullet = (
        "Aligned cross-functional product development across 4 global streams (2300+ FTE), "
        "linking business objectives, operational requirements, and product capabilities "
        "through traceability from business objectives through implementation using modern "
        "product management and collaboration tools."
    )
    resume = {
        **SAMPLE_RESUME,
        "experience": [{**SAMPLE_RESUME["experience"][0], "bullets": [long_bullet]}],
    }
    html = _render_html(resume, "ats_clean", line_spacing=1.5)
    assert long_bullet in html


# ---------------------------------------------------------------------------
# upload_pdf tests (Supabase mocked)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_upload_pdf_returns_storage_path():
    mock_client = MagicMock()
    mock_client.storage.from_.return_value.upload.return_value = {}

    path = await upload_pdf(b"%PDF-test", "user-123", "resume-456", mock_client)

    assert path == "resumes/user-123/resume-456.pdf"
    mock_client.storage.from_.assert_called_with("resumes")
    mock_client.storage.from_.return_value.upload.assert_called_once_with(
        "resumes/user-123/resume-456.pdf",
        b"%PDF-test",
        {"content-type": "application/pdf", "upsert": "true"},
    )


@pytest.mark.asyncio
async def test_upload_pdf_path_format():
    """Storage path must follow the resumes/{user_id}/{resume_id}.pdf convention."""
    mock_client = MagicMock()
    mock_client.storage.from_.return_value.upload.return_value = {}

    user_id = "aabbccdd-1234-5678-abcd-ef0123456789"
    resume_id = "ffee1234-aaaa-bbbb-cccc-dddd00001111"
    path = await upload_pdf(b"%PDF", user_id, resume_id, mock_client)

    assert path.startswith("resumes/")
    assert path.endswith(".pdf")
    assert user_id in path
    assert resume_id in path


# ---------------------------------------------------------------------------
# get_signed_url tests (Supabase mocked)
# ---------------------------------------------------------------------------


def test_get_signed_url_returns_url():
    mock_client = MagicMock()
    mock_client.storage.from_.return_value.create_signed_url.return_value = {
        "signedURL": "https://storage.example.com/signed-token"
    }

    url = get_signed_url("resumes/user-123/resume-456.pdf", mock_client)

    assert url == "https://storage.example.com/signed-token"
    mock_client.storage.from_.assert_called_with("resumes")
    mock_client.storage.from_.return_value.create_signed_url.assert_called_once_with(
        "resumes/user-123/resume-456.pdf", 3600
    )


def test_get_signed_url_custom_expiry():
    mock_client = MagicMock()
    mock_client.storage.from_.return_value.create_signed_url.return_value = {
        "signedURL": "https://storage.example.com/short-token"
    }

    url = get_signed_url("resumes/u/r.pdf", mock_client, expires_in=300)

    mock_client.storage.from_.return_value.create_signed_url.assert_called_once_with(
        "resumes/u/r.pdf", 300
    )
    assert url == "https://storage.example.com/short-token"


# ---------------------------------------------------------------------------
# generate_letter_pdf tests
# ---------------------------------------------------------------------------


def test_generate_letter_pdf_returns_pdf_bytes():
    contact = {"name": "Jane Doe", "email": "jane@example.com", "phone": "555-1234"}
    body = "Dear Hiring Manager,\n\nI am excited to apply.\n\nSincerely,\nJane Doe"

    pdf_bytes = generate_letter_pdf(contact, "January 1, 2026", body)

    assert pdf_bytes.startswith(b"%PDF")


def test_generate_letter_pdf_escapes_body_text():
    contact = {"name": "Jane Doe", "email": "jane@example.com"}
    # A literal "<script>" in body text must never reach the rendered HTML
    # unescaped — Jinja's autoescape (already enabled on _jinja_env) handles
    # this, this test just confirms the letter template doesn't opt out of it.
    body = "Dear Hiring Manager,\n\n<script>alert(1)</script>\n\nSincerely,\nJane Doe"

    html = _render_letter_html(contact, "January 1, 2026", body)

    assert "<script>alert(1)</script>" not in html
    assert "&lt;script&gt;alert(1)&lt;/script&gt;" in html


def test_generate_letter_pdf_with_escaped_body_still_produces_pdf():
    """Happy-path sanity check that a body containing HTML-special characters
    still renders to a valid PDF end-to-end via generate_letter_pdf."""
    contact = {"name": "Jane Doe", "email": "jane@example.com"}
    body = "Dear Hiring Manager,\n\n<script>alert(1)</script>\n\nSincerely,\nJane Doe"

    pdf_bytes = generate_letter_pdf(contact, "January 1, 2026", body)

    assert pdf_bytes.startswith(b"%PDF")


def test_template_allowlists_stay_in_sync():
    """pdf.py's ALLOWED_TEMPLATES, the ResumeCreate/Update/PdfGenerateRequest
    schema's ValidTemplateId, and resumes.py's _VALID_TEMPLATES are three
    independent allowlists with no shared source of truth — ats_sidebar was
    once missing from the latter two, so the template rendered fine here but
    every API call to save or render it as a resume's template_id 422'd.
    This pins all three to the same set so that class of drift fails loudly."""
    from typing import get_args

    from app.routers.resumes import _VALID_TEMPLATES
    from app.services.pdf import ALLOWED_TEMPLATES
    from app.schemas.resume import ValidTemplateId

    assert set(get_args(ValidTemplateId)) == ALLOWED_TEMPLATES
    assert _VALID_TEMPLATES == ALLOWED_TEMPLATES


def test_every_allowed_template_has_a_file_to_render():
    """An id on the allowlist with no template beside it is a 500 the moment
    somebody picks it — the allowlist is what the API validates against, so
    it must not promise a template that does not exist."""
    from app.services.pdf import TEMPLATE_FILES, TEMPLATES_DIR

    missing = sorted(t for t in ALLOWED_TEMPLATES
                     if not (TEMPLATES_DIR / f"{TEMPLATE_FILES.get(t, t)}.html").is_file())
    assert not missing, f"no template file for: {missing}"


def test_the_web_gallery_lists_exactly_the_templates_the_api_renders():
    """apps/web/lib/resume-templates.ts is a fourth, hand-written allowlist on
    the other side of the wire. A template the API renders but the gallery
    omits is one nobody can pick; one the gallery offers but the API rejects
    is a 400 on click. Parsed rather than imported — there is no TS runtime
    here, and the shape is a flat literal."""
    import re
    from pathlib import Path

    registry = Path(__file__).resolve().parents[3] / "apps" / "web" / "lib" / "resume-templates.ts"
    source = registry.read_text(encoding="utf-8")
    body = source.split("RESUME_TEMPLATES = [", 1)[1].split("] as const", 1)[0]
    entries = re.findall(r'\{\s*id:\s*"([^"]+)"(.*?)\}(?=,\s*(?:\{|$))', body, re.S)
    assert entries, "could not parse RESUME_TEMPLATES"

    listed = {tid for tid, _ in entries}
    assert listed == ALLOWED_TEMPLATES

    # Each sits in the same gallery tab on both sides.
    from app.services.pdf import TEMPLATE_SETS
    web_sets = {tid: re.search(r'set:\s*"(student|professional)"', rest).group(1) for tid, rest in entries}
    assert web_sets == TEMPLATE_SETS

    # And the two photo lists have to agree: a template this side calls
    # photo-required, but the gallery does not, refuses to render with no
    # prompt ever offered to fix it.
    web_photo = {tid for tid, rest in entries if "photo:" in rest}
    assert web_photo == TEMPLATES_REQUIRING_PHOTO


@pytest.mark.parametrize("template_id", sorted(ALLOWED_TEMPLATES))
def test_every_template_marks_its_links_for_the_studio_editor(
    template_id, avatar_store, trusted_settings
):
    """A link is edited through the Studio's own panel rather than in place
    (its address is not just the text typed over it). The Studio finds them
    by the data-link attributes the url_link filter emits, and only when the
    template passes the field's path to that filter. Forget the path and the
    link silently becomes uneditable: it still renders, so nothing looks
    wrong. Pinned per template because that is the granularity it breaks at.
    """
    resume = _resume_for_template(
        template_id,
        {
            **SAMPLE_RESUME,
            "contact": {
                **SAMPLE_RESUME["contact"],
                "linkedin": "linkedin.com/in/jane",
                "linkedin_label": "My LinkedIn",
                "github": "github.com/jane",
                "website": "jane.dev",
            },
        },
        avatar_store,
    )
    html = _render_html(resume, template_id)
    found = dict(re.findall(r'data-link="([^"]+)" data-link-url="([^"]*)"', html))
    assert "contact.linkedin" in found
    assert "contact.github" in found
    assert "contact.website" in found
    assert "projects.0.link" in found
    # The address prints, never the old label: a parser keeps the visible
    # text, so "My LinkedIn" would be all it stored.
    assert "My LinkedIn" not in html
    assert ">linkedin.com/in/jane</a>" in html


def test_every_template_has_a_gallery_thumbnail():
    """The gallery renders /resume-templates/<id>.png for every entry; a
    missing file is a broken tile in the picker."""
    from pathlib import Path

    thumbs = Path(__file__).resolve().parents[3] / "apps" / "web" / "public" / "resume-templates"
    missing = sorted(t for t in ALLOWED_TEMPLATES if not (thumbs / f"{t}.png").is_file())
    assert not missing, f"no gallery thumbnail for: {missing}"


# ---------------------------------------------------------------------------
# Contact/project links: email/phone/LinkedIn/GitHub/website/project-link
# fields must render as actual clickable mailto:/tel:/https:// links, not
# plain text — previously every one of them was rendered as inert text.
# ---------------------------------------------------------------------------


def test_email_link_produces_mailto_anchor():
    assert _email_link("jane@example.com") == '<a href="mailto:jane@example.com">jane@example.com</a>'


def test_email_link_escapes_html_special_characters():
    html = _email_link('"><script>alert(1)</script>@example.com')
    assert "<script>" not in html
    assert "&lt;script&gt;" in html


def test_email_link_empty_renders_nothing():
    assert _email_link("") == ""
    assert _email_link(None) == ""


def test_phone_link_dials_the_digits_and_shows_the_standard_form():
    # Shown the one standard way (services/phone.py), so a résumé saved
    # before that prints clean too: no brackets or hyphens around the code.
    assert _phone_link("(555) 123-4567") == '<a href="tel:5551234567">555 123 4567</a>'
    assert _phone_link("(+91)-9966009727") == '<a href="tel:+919966009727">+91 99660 09727</a>'


def test_phone_link_keeps_leading_plus_for_international_numbers():
    html = _phone_link("+1 555-123-4567")
    assert 'href="tel:+15551234567"' in html


def test_phone_link_falls_back_to_plain_text_when_nothing_dialable():
    """A phone field that's actually free text (e.g. "Available on request")
    must not produce a dangling tel: link with an empty number."""
    html = _phone_link("Available on request")
    assert "<a " not in html
    assert html == "Available on request"


def test_url_link_prepends_https_to_a_bare_domain():
    html = _url_link("linkedin.com/in/janedoe")
    assert html == '<a href="https://linkedin.com/in/janedoe">linkedin.com/in/janedoe</a>'


def test_url_link_preserves_an_already_full_url():
    """The href keeps the address as given; the printed form drops the
    scheme, a leading www. and a trailing slash."""
    html = _url_link("https://www.github.com/janedoe/")
    assert html == '<a href="https://www.github.com/janedoe/">github.com/janedoe</a>'


def test_url_link_rejects_unsafe_schemes_and_falls_back_to_plain_text():
    """A malicious/unexpected scheme pasted into a resume field must never
    reach the rendered href — it still displays as plain text (same as any
    other resume field), just never becomes a clickable link."""
    html = _url_link("javascript:alert(1)")
    assert "<a " not in html
    assert 'href="javascript:' not in html
    assert html == "javascript:alert(1)"


def test_url_link_empty_renders_nothing():
    assert _url_link("") == ""
    assert _url_link(None) == ""


@pytest.mark.parametrize(
    "template_id", ["ats_clean", "ats_modern", "ats_sidebar", "ats_professional", "ats_minimal"]
)
def test_contact_fields_render_as_real_links_in_every_template(template_id, avatar_store, trusted_settings):
    resume = {
        **SAMPLE_RESUME,
        "contact": {
            **SAMPLE_RESUME["contact"],
            "linkedin": "linkedin.com/in/janedoe",
            "github": "github.com/janedoe",
            "website": "janedoe.dev",
        },
    }
    resume = _resume_for_template(template_id, resume, avatar_store)
    html = _render_html(resume, template_id)
    assert 'href="mailto:jane@example.com"' in html
    assert 'href="tel:5550100"' in html
    assert 'href="https://linkedin.com/in/janedoe"' in html
    assert 'href="https://github.com/janedoe"' in html
    assert 'href="https://janedoe.dev"' in html


@pytest.mark.parametrize(
    "template_id", ["ats_clean", "ats_modern", "ats_sidebar", "ats_professional", "ats_minimal"]
)
def test_project_link_renders_as_a_real_link(template_id, avatar_store, trusted_settings):
    resume = _resume_for_template(template_id, SAMPLE_RESUME, avatar_store)
    html = _render_html(resume, template_id)
    assert 'href="https://github.com/jane/campus-marketplace"' in html


def test_cover_letter_contact_fields_render_as_real_links():
    contact = {"name": "Jane Doe", "email": "jane@example.com", "phone": "555-0100", "location": "NYC"}
    html = _render_letter_html(contact, "January 1, 2026", "Body text.")
    assert 'href="mailto:jane@example.com"' in html
    assert 'href="tel:5550100"' in html


# ---------------------------------------------------------------------------
# The render-time fetcher, on WeasyPrint's URLFetcher API (v70+). A plain
# function stopped working there: WeasyPrint reads `_fail_on_errors` off the
# fetcher and `weasyprint.urls.default_url_fetcher` no longer exists, so every
# photo template (whose photo is a data: URI) failed to render — Export PDF
# broke for ats_sidebar and ats_professional.
# ---------------------------------------------------------------------------


def test_render_fetcher_allows_data_uris_and_blocks_everything_else():
    pytest.importorskip("weasyprint")
    from app.services.pdf import _blocked_url_fetcher

    fetcher = _blocked_url_fetcher()
    resource = fetcher.fetch("data:text/plain;base64,aGk=")
    assert resource.read() == b"hi"
    resource.close()
    for url in ("http://169.254.169.254/secret", "https://example.com/x.png", "file:///etc/passwd"):
        with pytest.raises(ValueError):
            fetcher.fetch(url)


def test_each_render_gets_its_own_fetcher():
    """URLFetcher keeps per-request state between calls, so one instance
    shared across concurrent renders could mix them up."""
    pytest.importorskip("weasyprint")
    from app.services.pdf import _blocked_url_fetcher

    assert _blocked_url_fetcher() is not _blocked_url_fetcher()


def test_url_link_prints_the_address_even_when_a_label_was_saved():
    """Most parsers keep the text you can see, not the link underneath, so a
    link shown as "LinkedIn" reached the ATS as that one word. A label saved
    before this is ignored."""
    html = _url_link("linkedin.com/in/janedoe", "LinkedIn")
    assert 'href="https://linkedin.com/in/janedoe"' in html
    assert ">linkedin.com/in/janedoe</a>" in html
    assert "LinkedIn<" not in html


def test_url_link_blank_display_text_shows_the_url():
    assert ">github.com/jane</a>" in _url_link("github.com/jane", "   ")


def test_url_link_with_a_path_is_marked_for_the_studio_editor():
    html = _url_link("github.com/jane?x=<b>", "My <GitHub>", "contact.github")
    assert 'data-link="contact.github"' in html
    # The address is escaped in both the attribute and the visible text.
    assert 'data-link-url="github.com/jane?x=&lt;b&gt;"' in html
    assert ">github.com/jane?x=&lt;b&gt;</a>" in html
    assert "GitHub" not in html


def test_url_link_marks_an_invalid_url_so_it_can_still_be_fixed():
    html = _url_link("javascript:alert(1)", None, "projects.0.link")
    assert "<a" not in html
    assert 'data-link="projects.0.link"' in html


@pytest.mark.parametrize(
    "template", ["ats_clean", "ats_modern", "ats_sidebar", "ats_professional", "ats_minimal"]
)
def test_templates_print_each_links_address_with_the_real_href(template, avatar_store, trusted_settings):
    from app.services.pdf import render_resume_html

    content = {
        "contact": {
            "name": "Jane", "email": "j@x.com",
            "linkedin": "linkedin.com/in/jane", "linkedin_label": "LinkedIn",
            "website": "jane.dev", "website_label": "Portfolio",
        },
        "projects": [{"name": "P", "link": "github.com/jane/p", "link_label": "Source", "bullets": ["b"]}],
        "experience": [], "education": [], "skills": [],
    }
    html = render_resume_html(_resume_for_template(template, content, avatar_store), template)
    assert 'href="https://linkedin.com/in/jane"' in html
    assert ">linkedin.com/in/jane</a>" in html
    assert ">jane.dev</a>" in html
    assert ">github.com/jane/p</a>" in html
    for label in (">LinkedIn<", ">Portfolio<", ">Source<"):
        assert label not in html
    assert 'data-link="projects.0.link"' in html


# ---------------------------------------------------------------------------
# An entry's heading never ends a page with its first point on the next.
# A tester saw a role's title and company at the foot of page 1 and its
# points on page 2. Every heading line of a role, a project and a project
# inside a role now carries break-after: avoid, so WeasyPrint moves the
# heading over with its first point.
# ---------------------------------------------------------------------------

_LONG_POINT = (
    "Led the migration of the billing platform to a new ledger service, "
    "cutting month-end close from five days to two."
)


def _paged_resume(filler_points: int) -> dict:
    """A résumé whose headings fall at different heights as filler_points grows:
    one long role, then six three-point roles and three projects."""
    experience = [{"title": "Lead Engineer", "company": "Filler Co", "start": "Jan 2020", "end": "",
                   "bullets": [_LONG_POINT] * filler_points}]
    experience += [
        {"title": f"Engineer {k}", "company": f"Company {k}", "location": "Pune",
         "start": "Jan 2015", "end": "Dec 2019", "bullets": [_LONG_POINT] * 3}
        for k in range(6)
    ]
    return {
        # Not fetchable, so the photo templates use the placeholder portrait.
        "contact": {"name": "Asha Rao", "email": "a@example.com", "phone": "+91 98765 43210",
                    "photo_url": "avatars/u/missing.png"},
        "summary": "Engineer with ten years in payments.",
        "experience": experience,
        "projects": [{"name": f"Project {k}", "tech_stack": "Python", "bullets": [_LONG_POINT] * 2}
                     for k in range(3)],
        "education": [{"degree": "B.Tech", "institution": "IIT", "year": "2014"}],
        "skills": ["Python", "SQL"],
    }


def _field_pages(document) -> dict[str, int]:
    def boxes(box):
        yield box
        for child in getattr(box, "children", None) or ():
            yield from boxes(child)

    pages: dict[str, int] = {}
    for i, page in enumerate(document.pages):
        for b in boxes(page._page_box):
            element = getattr(b, "element", None)
            if element is not None and element.get("data-field"):
                pages.setdefault(element.get("data-field"), i)
    return pages


@pytest.mark.parametrize("template_id", sorted(ALLOWED_TEMPLATES))
def test_every_entry_heading_line_stays_with_what_follows(template_id):
    resume = _paged_resume(1)
    resume["experience"][0]["projects"] = [
        {"client": "Acme Bank", "domain": "Payments", "bullets": [_LONG_POINT]},
    ]
    html = _render_html(resume, template_id)
    for field in ("experience.1.title", "projects.0.name", "experience.0.projects.0.client"):
        at = html.index(f'data-field="{field}"')
        row = html[html.rindex("<div", 0, at):html.index(">", html.rindex("<div", 0, at))]
        assert "break-after: avoid" in row, (template_id, field, row)


@pytest.mark.parametrize("template_id,filler_points,entry", [
    # Layouts that split before the fix (179 of 442 across the templates).
    ("ats_clean", 0, "experience.6"),
    ("ats_clean", 4, "experience.5"),
    ("ats_sidebar", 2, "experience.4"),
    ("ats_sidebar", 6, "projects.2"),
    ("ats_portrait", 10, "projects.2"),
])
def test_a_heading_at_the_foot_of_a_page_moves_over_with_its_first_point(template_id, filler_points, entry):
    pages = _field_pages(_render_document(_paged_resume(filler_points), template_id))
    heading = f"{entry}.name" if entry.startswith("projects") else f"{entry}.title"
    assert pages[heading] == pages[f"{entry}.bullets.0"]
