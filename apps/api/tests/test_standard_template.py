"""Standard: the résumé every new one starts in (the user's reference,
2026-12-03). What makes it the standard is its structure; the guards every
template is held to (reading order, field paths, XSS) pick it up by id."""
import re

import pytest

from app.services.pdf import ALLOWED_TEMPLATES, TEMPLATES_REQUIRING_PHOTO, render_resume_html

CONTENT = {
    "contact": {"name": "Jane Doe", "email": "j@x.com", "phone": "+91 98765 43210"},
    "headline": "Senior Business Analyst",
    "summary": "Analyst who maps processes.",
    "skills": ["SQL", "Power BI"],
    "experience": [{"title": "Analyst", "company": "Acme", "location": "Pune, India", "start": "May 2023",
                    "end": "Present", "bullets": ["Wrote SQL reports"]}],
    "education": [{"degree": "MBA", "institution": "IIM", "gpa": "71.63%", "year": "2023"}],
    "certifications": ["Green Belt", "Power BI"],
}
PLAIN = sorted(set(ALLOWED_TEMPLATES) - set(TEMPLATES_REQUIRING_PHOTO))


def _headings(html):
    return re.findall(r"<h2>(.*?)</h2>", html)


def test_the_structure():
    html = render_resume_html(CONTENT, "ats_standard")
    body = html.split("<body", 1)[1]
    at = [body.index(x) for x in ("Jane Doe", "Senior Business Analyst", "j@x.com", "<h2>")]
    assert at == sorted(at)
    assert _headings(html) == ["Professional Summary", "Skills", "Work Experience", "Education", "Certifications"]
    text = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", body.replace("&nbsp;", " ")))
    assert "Acme, Pune, India | May 2023 – Present" in text
    assert "IIM | 71.63% | 2023" in text
    assert "Green Belt, Power BI" in text


def test_the_title_and_the_employer_are_lines_of_their_own():
    body = render_resume_html(CONTENT, "ats_standard")
    assert re.search(r'data-field="experience.0.title">Analyst</span></div>\s*<div class="entry-sub"', body)


def test_the_points_keep_the_persons_bold_and_add_none():
    content = {**CONTENT, "experience": [{**CONTENT["experience"][0], "bullets": ["Wrote <b>SQL</b> for Power BI"],
                                          "projects": [{"name": "Reports", "bullets": ["More SQL"]}]}]}
    html = render_resume_html(content, "ats_standard")
    assert "<b>SQL</b>" in html and 'class="kw"' not in html


@pytest.mark.parametrize("missing", ["headline", "summary", "skills", "experience", "education", "certifications"])
def test_a_part_the_resume_lacks_leaves_nothing_behind(missing):
    html = render_resume_html({k: v for k, v in CONTENT.items() if k != missing}, "ats_standard")
    assert "None" not in html
    assert len(_headings(html)) == (5 if missing == "headline" else 4)


@pytest.mark.parametrize("template_id", PLAIN)
def test_every_template_heads_the_summary_the_same(template_id):
    assert ">Professional Summary<" in render_resume_html(CONTENT, template_id)


@pytest.mark.parametrize("template_id", PLAIN)
def test_a_summary_added_after_the_order_was_set_still_prints_first(template_id):
    """A generated résumé's section_order leaves out what it didn't have
    then; a summary written since printed nowhere."""
    content = {**CONTENT, "section_order": ["skills", "experience"]}
    assert _headings(render_resume_html(content, template_id))[0] == "Professional Summary"
    placed = {**CONTENT, "section_order": ["skills", "summary_or_objective"]}
    heads = _headings(render_resume_html(placed, template_id))
    assert heads.index("Professional Summary") > next(i for i, h in enumerate(heads) if "Skills" in h)
