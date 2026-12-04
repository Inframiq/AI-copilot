"""A project inside a job with nothing to head it — no client, name, domain,
role or dates — continues the list above it (pdf.py _point_groups).

HTML only, so these run without WeasyPrint.
"""
import pytest

from app.services.pdf import ALLOWED_TEMPLATES, TEMPLATES_REQUIRING_PHOTO, render_resume_html

TEMPLATES = sorted(ALLOWED_TEMPLATES - TEMPLATES_REQUIRING_PHOTO)

ROLE = {
    "company": "Infosys", "title": "Senior Systems Engineer", "start": "Jun 2019", "end": "Present",
    "bullets": ["Mentored six new joiners."],
}
PROJECTS = [
    {"client": "Barclays", "name": "Payments Hub", "domain": "Banking", "role": "Module Lead",
     "start": "Jan 2022", "end": "", "bullets": ["Led the payments module for 12 developers."]},
    {"name": "Order Tracker", "role": "Developer", "start": "Jun 2019", "end": "Dec 2021",
     "bullets": ["Built the order-tracking API."]},
    {"bullets": ["Fixed the nightly batch."]},
]
CONTENT = {
    "contact": {"name": "Asha Rao", "email": "asha@example.com"},
    "experience": [{**ROLE, "projects": PROJECTS}],
}

# ── A project with nothing to head it continues the list above it ─────────
# The user, 2026-12-05: a job's second run of points (kept by the parser as
# a project with no name, client, role or dates) printed as a block of its
# own, opening a gap of about a line mid-list with nothing to say why.

def _same_list(markup: str, first: str, second: str) -> bool:
    """Both points in one list: no list ends between them."""
    a, b = markup.index(first), markup.index(second)
    return "</table>" not in markup[a:b]


@pytest.mark.parametrize("template_id", TEMPLATES)
def test_a_headless_projects_points_continue_the_jobs_own(template_id):
    role = {**ROLE, "bullets": ["Mentored six new joiners.", "Ran the release train."],
            "projects": [{"bullets": ["Fixed the nightly batch.", "Cut build time by 40%."]}]}
    markup = render_resume_html({**CONTENT, "experience": [role]}, template_id)
    assert _same_list(markup, "Mentored six new joiners.", "Cut build time by 40%.")
    assert "job-project" not in markup
    # Each point is still edited where it is stored.
    assert 'data-field="experience.0.bullets.1"' in markup
    assert 'data-field="experience.0.projects.0.bullets.1"' in markup


@pytest.mark.parametrize("template_id", TEMPLATES)
def test_a_headless_project_after_a_named_one_continues_that_ones_list(template_id):
    markup = render_resume_html(CONTENT, template_id)
    assert _same_list(markup, "Built the order-tracking API.", "Fixed the nightly batch.")
    assert 'data-field="experience.0.projects.2.bullets.0"' in markup
    # A named project still opens its own block.
    assert not _same_list(markup, "Mentored six new joiners.", "Led the payments module")


def test_a_job_with_only_a_headless_project_prints_its_points_as_the_jobs():
    role = {**ROLE, "bullets": [], "projects": [{"bullets": ["Fixed the nightly batch."]}]}
    markup = render_resume_html({**CONTENT, "experience": [role]}, "ats_standard")
    assert markup.count('<table class="bullets">') == 1
    assert "job-project" not in markup


def test_a_headless_project_with_no_points_leaves_no_gap():
    role = {**ROLE, "projects": [{"tech_stack": "Java"}]}
    markup = render_resume_html({**CONTENT, "experience": [role]}, "ats_standard")
    assert "job-project" not in markup
