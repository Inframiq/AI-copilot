"""Every filled section prints, whatever order the résumé saved (2026-12-04).

A tailored résumé keeps the order worked out for it, without the sections
that were empty then. One filled later — a language added in the Builder —
was on the résumé and on no page.
"""
import re

import pytest

from app.services import pdf as P
from app.services.pdf import ALLOWED_TEMPLATES, complete_order, render_resume_html
from app.services.resume_spec import SECTION_ORDER, TRAILING_OPTIONAL_SECTIONS, resolve_section_order

FILLED = {
    "summary": "Zsummary of an engineer.",
    "experience": [{"company": "Zcompany", "title": "Engineer", "start": "Jun 2019", "end": "Present", "bullets": ["Built it."]}],
    "projects": [{"name": "Zproject", "bullets": ["Wrote it."]}],
    "education": [{"degree": "B.Tech", "institution": "Zschool", "year": "2019"}],
    "skills": ["Zskill"],
    "certifications": ["Zcertificate"], "achievements": ["Zachievement"], "awards": ["Zaward"],
    "leadership": ["Zleader"], "volunteer": ["Zvolunteer"], "interests": ["Zinterest"],
    "coursework": ["Zcourse"], "languages": [{"name": "Zlanguage", "level": "Fluent"}],
}
MARK = {"summary": "Zsummary", "experience": "Zcompany", "projects": "Zproject", "education": "Zschool",
        "skills": "Zskill", "certifications": "Zcertificate", "achievements": "Zachievement", "awards": "Zaward",
        "leadership": "Zleader", "volunteer": "Zvolunteer", "interests": "Zinterest", "coursework": "Zcourse",
        "languages": "Zlanguage"}
CONTACT = {"name": "Asha Rao", "email": "a@x.com", "photo_url": "data:image/gif;base64,R0lGODlhAQABAAAAACw="}


@pytest.fixture(autouse=True)
def photo(monkeypatch):
    monkeypatch.setattr(P, "_sanitize_resume_content", lambda c: (c, P.PHOTO_EMBEDDED))


def _body(content, template_id):
    html = render_resume_html({"contact": CONTACT, **content}, template_id)
    return html[html.index("<body"):]


@pytest.mark.parametrize("candidate", sorted(SECTION_ORDER))
@pytest.mark.parametrize("added", sorted(FILLED))
@pytest.mark.parametrize("template_id", sorted(ALLOWED_TEMPLATES))
def test_a_section_filled_after_tailoring_prints_once(template_id, added, candidate):
    before = {**FILLED, added: [] if added != "summary" else None}
    order = resolve_section_order(candidate, before)
    body = _body({**FILLED, "section_order": order}, template_id)
    for key, mark in MARK.items():
        assert body.count(mark) == 1, (key, order)


@pytest.mark.parametrize("template_id", sorted(ALLOWED_TEMPLATES))
def test_the_saved_sections_keep_their_order(template_id):
    order = ["skills", "education", "experience", "summary_or_objective"]
    body = _body({**FILLED, "section_order": order}, template_id)
    at = [body.index(MARK[k]) for k in ("skills", "education", "experience", "summary")]
    assert at == sorted(at)


@pytest.mark.parametrize("template_id", sorted(ALLOWED_TEMPLATES))
def test_a_complete_order_is_left_as_it_is(template_id):
    order = resolve_section_order("experienced", FILLED)
    assert complete_order(order, ["summary_or_objective", "experience", "skills", "awards"]) == order


def test_where_a_missing_section_goes():
    usual = ["summary_or_objective", "skills", "experience", "education", "languages", "awards", "achievements"]
    # After the nearest one before it in the usual order.
    assert complete_order(["experience", "skills"], usual) == \
        ["summary_or_objective", "experience", "education", "languages", "awards", "skills"]
    # Awards and achievements are one section: one placed, both are.
    got = complete_order(["achievements", "summary_or_objective"], usual)
    assert got[0] == "achievements" and "awards" not in got
    assert complete_order(None, usual) == usual and complete_order([], usual) == usual
    # Keys no template draws, as a saved order holds them, do no harm.
    assert "header" in complete_order(["header", "links"], usual)


@pytest.mark.parametrize("template_id", sorted(ALLOWED_TEMPLATES))
def test_every_templates_usual_order_holds_every_section(template_id):
    body = _body(FILLED, template_id)
    assert [k for k, mark in MARK.items() if body.count(mark) != 1] == []


def test_every_section_the_spec_orders_is_drawn():
    drawn = set(MARK) - {"summary"} | {"summary_or_objective"}
    named = {s for order in SECTION_ORDER.values() for s in order} | set(TRAILING_OPTIONAL_SECTIONS)
    assert named - drawn == {"header", "links"}


def test_an_objective_added_after_tailoring_opens_the_page():
    content = {**FILLED, "summary": None, "objective": "Zobjective here.", "section_order": ["skills", "experience"]}
    body = re.sub(r"<style.*?</style>", "", _body(content, "student_clean"), flags=re.S)
    assert body.index("Zobjective") < body.index("Zskill")
