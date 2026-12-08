"""Each skill once (the user, 2026-12-08: skills held repeats and the same
skill in other wording) - and never two different skills made one."""
import pytest

from app.services.skill_identity import skill_key, tidy_skills, unique_skills


@pytest.mark.parametrize("a, b", [
    ("jQuery", "JQuery"),                       # case (seen in saved tailored copies)
    ("Research", "research"),
    ("Problem-Solving", "Problem Solving"),
    ("responsible-AI Governance", "Responsible AI Governance"),
    ("Node.js", "NodeJS"),
    ("CI/CD", "CI CD"),
    ("Data Analysis & Reporting", "Data Analysis and Reporting"),
    ("Communication Skills", "Communication"),
    ("MS Excel", "Microsoft Excel"),
    ("Microsoft Excel", "Excel"),
    ("JS", "JavaScript"),
    ("Python (Basic)", "Python"),
    ("postgres", "PostgreSQL"),
])
def test_the_same_skill(a, b):
    assert skill_key(a) == skill_key(b)
    assert len(unique_skills([a, b])) == 1


@pytest.mark.parametrize("a, b", [
    ("SQL", "Spark SQL"),
    ("Azure", "Azure DevOps"),
    ("Malware Analysis", "Static Malware Analysis"),
    ("Critical Thinking", "Critical Thinking and Problem-Solving"),
    ("AI & Automation", "AI Automation"),
    ("C", "C++"),
    ("C", "C#"),
    ("Excel", "Advanced Excel"),
    ("SQL", "MS SQL Server"),
    ("Six Sigma", "Lean Six Sigma"),
    ("Linux", "Unix"),
    ("Bash", "Shell Scripting"),
    ("Data Structures", "Algorithms"),
    ("Firebase", "Firestore"),
    ("Recruitment", "Hiring"),
    ("Spark", "PySpark"),
])
def test_never_two_different_skills_made_one(a, b):
    assert skill_key(a) != skill_key(b)
    assert unique_skills([a, b]) == [a, b]


def test_first_spelling_kept_unless_the_known_name_fixes_a_slip():
    assert unique_skills(["JQuery", "jQuery"]) == ["jQuery"]
    assert unique_skills(["node js", "Node.js"]) == ["Node.js"]
    assert unique_skills(["JS", "JavaScript"]) == ["JS"]
    assert unique_skills(["Python (Basic)", "Python"]) == ["Python (Basic)"]


def test_a_list_saved_as_one_skill_is_split_and_stray_joiners_dropped():
    assert unique_skills(["Microsoft Sentinel, KQL, SIEM, Incident Response", "Incident Response", "& Outlook", "Outlook"]) == [
        "Microsoft Sentinel", "KQL", "SIEM", "Incident Response", "Outlook",
    ]
    # One comma is a name's own ("AWS Solutions Architect, Associate").
    assert unique_skills(["AWS Solutions Architect, Associate"]) == ["AWS Solutions Architect, Associate"]


def test_a_short_form_in_brackets_names_the_same_skill():
    assert unique_skills(["SRE", "Site Reliability Engineering (SRE)"]) == ["SRE"]
    assert unique_skills(["Root Cause Analysis (RCA)", "RCA"]) == ["Root Cause Analysis (RCA)"]


def test_groups_follow_the_list():
    out = tidy_skills({"skills": ["SQL", "sql", "Power BI", "PowerBI"],
                       "skill_groups": [{"name": "Tools", "skills": ["sql", "PowerBI", "Power BI"]}]})
    assert out["skills"] == ["SQL", "Power BI"]
    assert out["skill_groups"] == [{"name": "Tools", "skills": ["SQL", "Power BI"]}]


def test_unchanged_content_is_returned_as_is():
    c = {"skills": ["SQL", "Python"]}
    assert tidy_skills(c) is c
    assert tidy_skills({"contact": {}}) == {"contact": {}}


def test_a_saved_resume_with_repeats_prints_each_skill_once():
    from app.services.pdf import render_resume_html
    html = render_resume_html(
        {"contact": {"name": "A", "email": "a@x.com"}, "skills": ["jQuery", "JQuery", "SQL", "sql"],
         "experience": [], "education": []},
        "ats_clean",
    )
    assert html.count("JQuery") == 0 and html.count("jQuery") == 1
    assert html.lower().count(">sql<") + html.count("SQL") >= 1
    assert html.count("sql") == 0


def test_suggestions_never_repeat_a_skill_the_resume_has():
    from app.services.tailoring import skill_candidates
    assert skill_candidates(["problem solving", "Kubernetes"], ["MS Excel"], ["Problem-Solving", "Microsoft Excel"]) == ["Kubernetes"]


# ── on save, against a real Postgres ─────────────────────────────────────────
from httpx import ASGITransport, AsyncClient  # noqa: E402

from app.main import app  # noqa: E402
from tests.test_resume_limit import Session, _post, _resumes, auth  # noqa: E402,F401 (fixture)

_REPEATS = {"contact": {"name": "A", "email": "a@x.com"}, "experience": [], "education": [],
            "skills": ["jQuery", "JQuery", "Problem-Solving", "Problem Solving", "SQL", "Spark SQL"]}


async def test_a_new_resume_is_saved_with_each_skill_once(Session):
    r = await _post("/resumes", json={"title": "T", "content": _REPEATS})
    assert r.status_code == 201
    assert r.json()["content"]["skills"] == ["jQuery", "Problem Solving", "SQL", "Spark SQL"]  # the known spellings


async def test_an_edit_is_saved_with_each_skill_once(Session):
    (rid,) = await _resumes(Session, 1)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        r = await c.patch(f"/resumes/{rid}", headers=auth(), json={"content": _REPEATS})
    assert r.status_code == 200
    assert r.json()["content"]["skills"] == ["jQuery", "Problem Solving", "SQL", "Spark SQL"]  # the known spellings
