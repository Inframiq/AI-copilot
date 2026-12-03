"""Awards and achievements are printed as one section (2026-12-03).

Two lists in the résumé's data, under one heading that names only what is
there: most achievements are results at work, not awards.
"""
import html as html_lib
import io
import re

import pytest
from pypdf import PdfReader

from app.services import pdf as P
from app.services.ats_check import check_pdf, check_text
from app.services.pdf import ALLOWED_TEMPLATES, TEMPLATES_REQUIRING_PHOTO, generate_pdf, render_resume_html

BASE = {
    "contact": {"name": "Asha Rao", "email": "asha@example.com", "phone": "+91 98765 43210"},
    "summary": "Engineer with six years in payments.",
    "experience": [{"company": "Infosys", "title": "Engineer", "start": "Jun 2019", "end": "Present",
                    "bullets": ["Ran the release train for 4 teams."]}],
    "education": [], "skills": ["Python"],
}
AWARDS = ["Spot Award, Infosys 2022", "Hackathon winner"]
RESULTS = ["Cut failures by 40% across 3 markets"]
BOTH = {**BASE, "awards": AWARDS, "achievements": RESULTS}

TEMPLATES = sorted(ALLOWED_TEMPLATES)
PLAIN = sorted(ALLOWED_TEMPLATES - TEMPLATES_REQUIRING_PHOTO)


@pytest.fixture
def photo(monkeypatch):
    monkeypatch.setattr(P, "_sanitize_resume_content", lambda c: (c, P.PHOTO_EMBEDDED))


def _page(content, template_id):
    contact = {**content["contact"], "photo_url": "data:image/gif;base64,R0lGODlhAQABAAAAACw="}
    return render_resume_html({**content, "contact": contact}, template_id)


def _award_headings(markup):
    heads = re.findall(r'<h2[^>]*>(.*?)</h2>|<div class="section-label">(.*?)</div>', markup, re.S)
    heads = [html_lib.unescape(a or b).strip() for a, b in heads]
    return [h for h in heads if re.search("award|achievement", h, re.I)]


@pytest.mark.parametrize("template_id", TEMPLATES)
def test_both_lists_are_one_section_awards_first(template_id, photo):
    page = _page(BOTH, template_id)
    assert _award_headings(page) == ["Awards & Achievements"]
    places = re.findall(r'data-field="((?:awards|achievements)\.\d+)"', page)
    assert places == ["awards.0", "awards.1", "achievements.0"]
    # One list: nothing between the last award and the first achievement.
    assert re.search(r"Hackathon winner</li><li[^>]*>Cut failures", page)


@pytest.mark.parametrize("template_id", TEMPLATES)
def test_one_list_alone_is_headed_by_its_own_name(template_id, photo):
    assert _award_headings(_page({**BASE, "awards": AWARDS}, template_id)) == ["Awards"]
    assert _award_headings(_page({**BASE, "achievements": RESULTS}, template_id)) == ["Achievements"]
    assert _award_headings(_page({**BOTH, "awards": ["", " "]}, template_id)) == ["Achievements"]
    assert _award_headings(_page({**BOTH, "achievements": [""]}, template_id)) == ["Awards"]
    assert _award_headings(_page(BASE, template_id)) == []


# A tailored résumé keeps its order: achievements among the main sections,
# awards at the end — or only one of them, when the other was empty then.
@pytest.mark.parametrize("order", [
    ["summary_or_objective", "achievements", "experience", "skills", "awards"],
    ["summary_or_objective", "awards", "experience", "skills", "achievements"],
    ["summary_or_objective", "awards", "experience", "skills"],
    ["summary_or_objective", "achievements", "experience", "skills"],
])
@pytest.mark.parametrize("template_id", TEMPLATES)
def test_a_saved_order_prints_it_once_where_the_first_stands(order, template_id, photo):
    page = _page({**BOTH, "section_order": order}, template_id)
    assert _award_headings(page) == ["Awards & Achievements"]
    assert page.count("Hackathon winner") == 1 and page.count("Cut failures") == 1
    assert page.index("Hackathon winner") < page.index("Cut failures") < page.index("Infosys</")


def test_impact_prints_it_before_the_work_history():
    for content in (BOTH, {**BASE, "awards": AWARDS}):
        page = render_resume_html(content, "ats_impact")
        assert page.index("Hackathon winner") < page.index("release train")


@pytest.mark.parametrize("template_id", PLAIN)
def test_the_ats_check_reads_the_heading(template_id):
    for content in (BOTH, {**BASE, "awards": AWARDS}, {**BASE, "achievements": RESULTS}):
        text, findings = check_pdf(content, generate_pdf(content, template_id), template_id)
        assert [f for f in findings if f.level == "error"] == [], text


def test_the_ats_check_expects_no_heading_for_emptied_lists():
    content = {**BASE, "awards": ["", " "], "certifications": [""], "interests": ["Chess"]}
    text = "".join(p.extract_text() for p in PdfReader(io.BytesIO(generate_pdf(content, "ats_standard"))).pages)
    found = {f.id for f in check_text(content, text, "ats_standard")}
    assert "heading-unreadable" not in found
    # An emptied first item doesn't hide the check on the ones after it.
    late = check_text({**BASE, "awards": ["", "Spot Award"]}, "Asha Rao\nSpot Award\nAWARDS\n", "ats_standard")
    assert "heading-out-of-order" in {f.id for f in late}
