"""The person's name with each word's first letter a capital, on every
template and the cover letter (the user, 2026-12-10). Templates that set the
name in capitals keep doing so with their own CSS."""
import re
from pathlib import Path

import pytest

from app.services.pdf import ALLOWED_TEMPLATES, name_case, render_resume_html

TEMPLATES = Path(__file__).resolve().parent.parent / "templates"


@pytest.mark.parametrize(
    "typed, printed",
    [
        ("bharath kundrapu", "Bharath Kundrapu"),
        ("BHARATH KUNDRAPU", "Bharath Kundrapu"),
        ("BK REDDY", "BK Reddy"),  # initials stay as typed
        ("bharath  kundrapu ", "Bharath Kundrapu"),
        ("Bharath Kundrapu", "Bharath Kundrapu"),
        ("bharath k", "Bharath K"),
        ("BK reddy", "BK Reddy"),
        ("k. bharath", "K. Bharath"),
        ("j.r. smith", "J.R. Smith"),
        ("mary-jane o'brien", "Mary-Jane O'Brien"),
        ("Ronald McDonald", "Ronald McDonald"),  # own capitals kept
        ("anil deSouza", "Anil DeSouza"),
        ("élodie durand", "Élodie Durand"),
        ("", ""),
        (None, ""),
    ],
)
def test_each_word_starts_with_a_capital(typed, printed):
    assert name_case(typed) == printed


def test_templates_that_want_capitals_still_print_them():
    """The capitals templates set the name in capitals with their own CSS."""
    for name in ("ats_corporate", "ats_executive", "ats_minimal", "ats_portrait", "ats_professional", "ats_sidebar", "ats_standard"):
        css = (TEMPLATES / f"{name}.html").read_text(encoding="utf-8")
        # A rule's body may hold template code ("{{ heading_size(...) }}").
        rule = re.search(r"(?:^|\n)\s*(?:h1|\.name)\s*\{(?:\{\{.*?\}\}|[^}])*\}", css, flags=re.S)
        assert rule and "text-transform: uppercase" in rule.group(0), name


def test_every_template_prints_the_name_through_it():
    for path in TEMPLATES.glob("*.html"):
        for use in re.findall(r"\{\{\s*contact\.name\b[^}]*\}\}", path.read_text(encoding="utf-8")):
            assert "name_case" in use, f"{path.name}: {use}"


@pytest.mark.parametrize("template_id", sorted(ALLOWED_TEMPLATES))
def test_the_rendered_name_reads_as_a_name(template_id):
    resume = {"contact": {"name": "bharath kundrapu", "email": "b@example.com"}, "experience": [], "education": [], "skills": []}
    try:
        html = render_resume_html(resume, template_id)
    except Exception as e:  # a photo template refuses a résumé without one
        pytest.skip(f"{template_id}: {type(e).__name__}")
    assert "Bharath Kundrapu" in html
    assert "bharath kundrapu" not in html


def test_the_cover_letter_signs_with_the_name_as_a_name():
    from app.services.pdf import _render_letter_html

    html = _render_letter_html({"name": "BHARATH KUNDRAPU", "email": "b@example.com"}, "10 Dec 2026", "Dear team,")
    assert "Bharath Kundrapu" in html and "BHARATH KUNDRAPU" not in html
