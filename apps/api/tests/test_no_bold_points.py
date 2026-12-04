"""No word in a point is bolded for the person (the user, 2026-12-05).

Every template but Standard bolded each skill wherever it appeared in a
point, which read as stray bold words mid-line. The Studio then saved those
words back as <strong> when a point was edited, so stored points carry them
too. Headings, titles and the employer stay as each template sets them; in
the text, only bold the person added with the Studio's Bold (<b>) shows.
"""
import re

import pytest

from app.services import pdf as P
from app.services.pdf import ALLOWED_TEMPLATES, render_resume_html

SKILLS = ["Python", "SQL", "Kafka", "AWS", "Leadership"]
CONTENT = {
    "contact": {"name": "Jane Doe", "email": "j@x.com", "photo_url": "data:image/gif;base64,R0lGODlhAQABAAAAACw="},
    "headline": "Data Engineer",
    "summary": "Data engineer working in Python and SQL on AWS.",
    "skills": SKILLS,
    "experience": [{
        "title": "Engineer", "company": "Acme", "start": "2020", "end": "Present",
        "bullets": [
            "Built Kafka pipelines in Python on AWS",
            "Showed Leadership across SQL teams",
            # Stored by an edit made while the skills were still bolded.
            'Moved <strong>SQL</strong> reports to <strong class="kw">AWS</strong>',
            "Cut costs by <b>40%</b>",
        ],
        "projects": [{"client": "Globex", "bullets": ["Tuned SQL on AWS with Python"]}],
    }],
    "projects": [{"name": "Stream", "bullets": ["Kafka and Python ingestion on AWS"]}],
    "education": [{"degree": "BTech", "institution": "IIT", "year": "2019"}],
}


@pytest.fixture(autouse=True)
def photo(monkeypatch):
    # The photo templates render with the inline photo as given.
    monkeypatch.setattr(P, "_sanitize_resume_content", lambda c: (c, P.PHOTO_EMBEDDED))


def _text_cells(html: str) -> list[str]:
    """The points and the summary: everything the person wrote as prose."""
    points = re.findall(r'<td class="btxt"[^>]*>(.*?)</td>', html, re.S)
    summary = re.findall(r'data-field="summary"[^>]*>(.*?)</', html, re.S)
    return points + summary


@pytest.mark.parametrize("template_id", sorted(ALLOWED_TEMPLATES))
def test_no_word_in_a_point_is_bolded(template_id):
    html = render_resume_html(CONTENT, template_id)
    cells = _text_cells(html)
    assert len(cells) >= 7, template_id
    for cell in cells:
        assert "<strong" not in cell, (template_id, cell)
    assert 'class="kw"' not in html
    assert ".kw" not in html


@pytest.mark.parametrize("template_id", sorted(ALLOWED_TEMPLATES))
def test_bold_stored_from_the_old_highlight_prints_plain_and_the_persons_own_stays(template_id):
    html = render_resume_html(CONTENT, template_id)
    assert "Moved SQL reports to AWS" in html
    assert "Cut costs by <b>40%</b>" in html
