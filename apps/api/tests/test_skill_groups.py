"""Skills printed in the groups the résumé gives them.

`skills` is the list of what is claimed; `skill_groups` only lays it out, so
whatever happens to the list (a skill removed, one a tailoring run added)
the page prints exactly the list, once each."""
import html as html_lib
import json
import re

import pytest

from app.services.pdf import ALLOWED_TEMPLATES, TEMPLATES_REQUIRING_PHOTO, _skill_lines, render_resume_html
from app.services.resume_layout import Layout
from app.services.resume_parser import _SKILL_HEADING, _clean_skills
from app.services.resume_repair import skill_groups
from app.services.resume_spec import for_model

CONTENT = {
    "contact": {"name": "Jane Doe", "email": "j@x.com"},
    "experience": [], "education": [],
    "skills": ["Power BI", "SQL", "DMAIC", "Python"],
    "skill_groups": [{"name": "Tools", "skills": ["power bi", "SQL", "Tableau"]}, {"name": "Process <b>", "skills": ["DMAIC"]}],
}
PLAIN = sorted(set(ALLOWED_TEMPLATES) - set(TEMPLATES_REQUIRING_PHOTO))


def test_the_list_is_what_prints_and_the_groups_only_lay_it_out():
    assert [(g["name"], g["skills"]) for g in _skill_lines(CONTENT)] == [
        ("Tools", ["Power BI", "SQL"]), ("Process <b>", ["DMAIC"]), ("Other", ["Python"])]


def test_a_groups_name_read_as_a_skill_prints_once():
    content = {**CONTENT, "skills": CONTENT["skills"] + ["Tools"]}
    assert [g["skills"] for g in _skill_lines(content)][-1] == ["Python"]


@pytest.mark.parametrize("groups", [None, "Tools", [], [None, 3], [{"name": "", "skills": ["SQL"]}], [{"name": "X", "skills": ["Go"]}]])
def test_without_usable_groups_the_skills_print_as_one_line(groups):
    assert _skill_lines({**CONTENT, "skill_groups": groups}) is None


def test_the_standard_template_prints_the_groups():
    body = render_resume_html(CONTENT, "ats_standard").split("<body", 1)[1]
    text = html_lib.unescape(re.sub(r"<[^>]+>", "", body))
    assert "Tools: Power BI, SQL" in text and "Other: Python" in text
    assert "Tableau" not in text
    assert "Process <b>:" in text and "Process <b>" not in body


@pytest.mark.parametrize("template_id", [t for t in PLAIN if t != "ats_standard"])
def test_the_other_templates_print_the_list_as_before(template_id):
    without = {k: v for k, v in CONTENT.items() if k != "skill_groups"}
    assert render_resume_html(CONTENT, template_id) == render_resume_html(without, template_id)


PAGE = """Jane Doe
Technical Skills
Tools: Power BI, SQL, Excel
(Advanced), Python
• Process: DMAIC, RPA
EXPERIENCE
Clients: Acme, Globex
"""


def _read(page, skills):
    data = {"contact": {}, "experience": [], "projects": [], "education": [], "skills": skills}
    return skill_groups(Layout(page, data), data, _SKILL_HEADING.search, _clean_skills)


def test_the_groups_come_from_the_skills_section_as_printed():
    skills = ["Power BI", "SQL", "Excel (Advanced)", "Python", "DMAIC", "RPA"]
    assert _read(PAGE, skills) == [
        {"name": "Tools", "skills": ["Power BI", "SQL", "Excel (Advanced)", "Python"]},
        {"name": "Process", "skills": ["DMAIC", "RPA"]}]


def test_a_list_that_is_mostly_ungrouped_has_no_groups():
    assert _read("Skills\nTools: SQL\nProcess: RPA\nGo\nRust\nJava\n", ["SQL", "RPA", "Go", "Rust", "Java"]) == []
    assert _read("Skills\nSQL, RPA\n", ["SQL", "RPA"]) == []


def test_a_model_is_given_the_skills_once():
    assert "skill_groups" not in json.dumps(for_model(CONTENT)) and for_model(None) == {}
    assert for_model(CONTENT)["skills"] == CONTENT["skills"]


def test_certifications_print_on_one_line_each_its_own_field():
    content = {**CONTENT, "certifications": ["Green Belt", "Planner (CDDP, ISCEA)"]}
    body = render_resume_html(content, "ats_standard")
    assert 'data-field="certifications.0">Green Belt</span>, <span data-field="certifications.1">' in body
    content["certifications"].append("Architect, Associate")
    assert 'data-field="certifications.0">Green Belt</span> | <span' in render_resume_html(content, "ats_standard")
