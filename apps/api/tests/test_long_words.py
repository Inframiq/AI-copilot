"""A word longer than its line wraps inside the margin (2026-12-04).

Points are printed in a table, and a table grows to its longest word: one long
word typed into a point pushed every point of that list off the page, in the
Studio and in the PDF. Every field, in every template.
"""
import copy

import pytest

from app.services import pdf as P
from app.services.pdf import ALLOWED_TEMPLATES, render_resume_html

WORD = "iodniocdnciodsnscijdnsiconsdiocndicndjcndjcjndsjcdjcnjdcnjdncjdkncjdncioedendencnjejdecdjciodniocdnciodsnscijdn"
CONTENT = {
    "contact": {"name": "Asha Rao", "email": "a@x.com", "phone": "+91 98765 43210",
                "photo_url": "data:image/gif;base64,R0lGODlhAQABAAAAACw="},
    "headline": "Engineer", "summary": "An engineer.",
    "experience": [{"company": "Infosys", "title": "Engineer", "location": "Hyderabad", "start": "Jun 2019", "end": "Present",
                    "bullets": ["First point.", "Second point."],
                    "projects": [{"name": "Hub", "client": "Bank", "role": "Lead", "tech_stack": "Java", "bullets": ["Sub point."]}]}],
    "projects": [{"name": "Ledger", "tech_stack": "Go", "bullets": ["Wrote it."]}],
    "education": [{"degree": "B.Tech", "institution": "JNTU", "year": "2019"}],
    "skills": ["Python"], "certifications": ["AWS"], "awards": ["Spot"], "achievements": ["Rank 1"],
    "leadership": ["Lead"], "volunteer": ["NGO"], "interests": ["Chess"], "coursework": ["DBMS"],
    "languages": [{"name": "Hindi", "level": "Fluent"}],
}
LONG = f"Improved {WORD} planning"
FIELDS = {
    "contact.email": f"{WORD}@x.com", "contact.linkedin": f"linkedin.com/in/{WORD}",
    **{path: LONG for path in (
        "contact.name", "contact.location", "headline", "summary", "experience.0.company", "experience.0.title",
        "experience.0.location", "experience.0.bullets.1", "experience.0.projects.0.name",
        "experience.0.projects.0.client", "experience.0.projects.0.role", "experience.0.projects.0.tech_stack",
        "experience.0.projects.0.bullets.0", "projects.0.name", "projects.0.tech_stack", "projects.0.bullets.0",
        "education.0.degree", "education.0.institution", "skills.0", "certifications.0", "awards.0",
        "achievements.0", "leadership.0", "volunteer.0", "interests.0", "coursework.0", "languages.0.name")},
}


@pytest.fixture(autouse=True)
def photo(monkeypatch):
    monkeypatch.setattr(P, "_sanitize_resume_content", lambda c: (c, P.PHOTO_EMBEDDED))


def _with(values):
    content = copy.deepcopy(CONTENT)
    for path, value in values.items():
        *parents, last = path.split(".")
        at = content
        for key in parents:
            at = at[int(key)] if isinstance(at, list) else at[key]
        at[int(last) if isinstance(at, list) else last] = value
    return content


def _past_the_margin(document) -> list[str]:
    """The text that runs past its page's right margin."""
    past = []

    def walk(box, limit):
        if type(box).__name__ == "TextBox" and box.position_x + box.width - limit > 1:
            past.append(box.text)
        for child in getattr(box, "children", None) or []:
            walk(child, limit)

    for page in document.pages:
        box = page._page_box
        walk(box, box.margin_left + box.padding_left + box.width)
    return past


@pytest.mark.parametrize("template_id", sorted(ALLOWED_TEMPLATES))
def test_a_long_word_stays_inside_the_margin_in_every_field(template_id):
    # At the largest text, where the fewest characters fit a line.
    document = P._render_document(_with(FIELDS), template_id, body_size_delta=1, heading_size_delta=1)
    assert _past_the_margin(document) == []


@pytest.mark.parametrize("template_id", sorted(ALLOWED_TEMPLATES))
def test_one_long_word_leaves_the_other_points_wrapping(template_id):
    point = "Delivered a greenfield system for the monitoring and control of a mile long tunnel, with the emergency response plan. " * 2
    content = _with({"experience.0.bullets.0": point, "experience.0.bullets.1": LONG})
    assert _past_the_margin(P._render_document(content, template_id)) == []


@pytest.mark.parametrize("template_id", sorted(ALLOWED_TEMPLATES))
def test_a_contact_item_that_fits_a_line_is_still_kept_whole(template_id):
    link = "linkedin.com/in/asha-rao-engineering-manager-payments-platform-hyderabad-india"
    assert len(link) <= P._CONTACT_WHOLE
    html = render_resume_html(_with({"contact.linkedin": link}), template_id)
    assert "white-space: normal" not in html
    texts = []

    def walk(box):
        if type(box).__name__ == "TextBox":
            texts.append(box.text)
        for child in getattr(box, "children", None) or []:
            walk(child)

    for page in P._render_document(_with({"contact.linkedin": link}), template_id).pages:
        walk(page._page_box)
    assert any(link in t for t in texts)


def test_every_template_wraps_long_words():
    from pathlib import Path
    for template in (Path(P.__file__).parents[2] / "templates").glob("*.html"):
        text = template.read_text(encoding="utf8")
        if not template.name.startswith("_"):
            assert "overflow-wrap: anywhere" in text or "_base_style.html" in text, template.name
