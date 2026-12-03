"""A point left empty prints nothing: no bullet, and no space for one.

Emptying a point in the Studio used to keep it as "", and every template
printed a bullet for it (2026-12-03). The Studio now removes it; résumés
saved before, and blank lines from the Builder, are skipped here. The others
keep their own place in the list, which is what the Studio edits by.
"""
import copy
import io
import re

import pytest
from pypdf import PdfReader

from app.services.pdf import ALLOWED_TEMPLATES, TEMPLATES_REQUIRING_PHOTO, generate_pdf, render_resume_html

TEMPLATES = sorted(ALLOWED_TEMPLATES - TEMPLATES_REQUIRING_PHOTO)
EMPTY = ["", "  ", " ", "​", "<b></b>", "<b> </b> "]

FULL = {
    "contact": {"name": "Asha Rao", "email": "asha@example.com"},
    "experience": [{
        "company": "Infosys", "title": "Engineer", "start": "Jun 2019", "end": "Present",
        "bullets": ["Mentored six new joiners.", "Ran the release train."],
        "projects": [{"name": "Payments Hub", "bullets": ["Led the payments module."]}],
    }],
    "projects": [{"name": "Ledger", "bullets": ["Wrote the sync engine."]}],
    "education": [], "skills": ["Python"],
    "awards": ["Spot Award"], "certifications": ["AWS Associate"], "interests": ["Chess", "Running"],
}


def _with_blanks() -> dict:
    """FULL with an empty item before, between and after every list's own."""
    content = copy.deepcopy(FULL)
    job = content["experience"][0]
    for holder, key in ((job, "bullets"), (job["projects"][0], "bullets"), (content["projects"][0], "bullets"),
                        (content, "awards"), (content, "certifications"), (content, "interests")):
        out = [EMPTY[0], EMPTY[1]]
        for n, item in enumerate(holder[key]):
            out += [item, EMPTY[2 + n % 4], EMPTY[5]]
        holder[key] = out
    return content


def _without_places(markup: str) -> str:
    """The page with the place of each item in its list left out."""
    return re.sub(r'(data-field="[^"]*?)(?:\.\d+)+(?=["])', r"\1", markup)


@pytest.mark.parametrize("template_id", TEMPLATES)
def test_a_blank_point_leaves_no_trace(template_id):
    blank = render_resume_html(_with_blanks(), template_id)
    assert _without_places(blank) == _without_places(render_resume_html(FULL, template_id))


@pytest.mark.parametrize("template_id", TEMPLATES)
def test_the_points_left_keep_their_place(template_id):
    html = render_resume_html(_with_blanks(), template_id)
    fields = dict(re.findall(r'data-field="([^"]+)"[^>]*>([^<]*)', html))
    assert fields["experience.0.bullets.2"] == "Mentored six new joiners."
    assert fields["experience.0.bullets.5"] == "Ran the release train."
    assert fields["experience.0.projects.0.bullets.2"] == "Led the payments module."
    assert fields["projects.0.bullets.2"] == "Wrote the sync engine."
    assert fields["awards.2"] == "Spot Award" and fields["interests.5"] == "Running"


@pytest.mark.parametrize("template_id", TEMPLATES)
def test_a_list_of_blanks_prints_no_heading(template_id):
    html = render_resume_html({**FULL, "awards": EMPTY, "certifications": [""], "interests": [" "]}, template_id)
    without = {k: v for k, v in FULL.items() if k not in ("awards", "certifications", "interests")}
    assert html == render_resume_html(without, template_id)


@pytest.mark.parametrize("template_id", TEMPLATES)
def test_a_job_whose_points_are_all_gone_keeps_no_gap_above_its_projects(template_id):
    content = copy.deepcopy(FULL)
    content["experience"][0]["bullets"] = ["", " "]
    html = render_resume_html(content, template_id)
    before_project = html[html.index("Infosys"):html.index("Payments Hub")]
    assert 'class="bullets"' not in before_project


def test_the_pdf_has_one_bullet_a_point():
    text = "".join(p.extract_text() for p in PdfReader(io.BytesIO(generate_pdf(_with_blanks(), "ats_standard"))).pages)
    assert text.count("•") == 4 + text.count("• Spot Award")


@pytest.mark.parametrize("template_id", sorted(TEMPLATES_REQUIRING_PHOTO))
def test_photo_templates_too(template_id, monkeypatch):
    from app.services import pdf as P
    monkeypatch.setattr(P, "_sanitize_resume_content", lambda c: (c, P.PHOTO_EMBEDDED))
    contact = {**FULL["contact"], "photo_url": "data:image/gif;base64,R0lGODlhAQABAAAAACw="}
    blank = render_resume_html({**_with_blanks(), "contact": contact}, template_id)
    assert _without_places(blank) == _without_places(render_resume_html({**FULL, "contact": contact}, template_id))
