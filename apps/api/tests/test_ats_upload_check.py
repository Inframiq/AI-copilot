"""The ATS checker: POST /resumes/ats-check-upload and what it is made of
(services/upload_check.py, services/ats_report.py).

No model and nothing stored, by promise. And consistent by promise: what
KripaX exports has to pass KripaX's own checker. What a check costs and who
sees the report: test_ats_access.py.
"""
import io
import uuid
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from httpx import ASGITransport, AsyncClient

from app.db.session import get_db
from app.main import app
from app.services import ats_check, ats_report, sandbox, upload_check
from app.services.ats_check import Finding
from app.services.ats_report import AREAS, CHECKS, IMPORTANCE, JOB_FINDINGS, TIPS, build_report
from app.services.pdf_text import _has_columns
from app.services.upload_check import Read, check_upload
from tests.test_jd_and_tailor_endpoints import make_auth_header, make_mock_db

PLAIN = {"pages": 1, "columns": False, "pictures": 0, "body_size": 10.5}

GOOD = """Asha Rao
Visakhapatnam, India | +91 98765 43210 | asha.rao@example.com | linkedin.com/in/asharao
Summary
Backend engineer building payment systems in Python and Go for retail banks.
Experience
Software Engineer | Fintech Pvt. Ltd. | Remote Jun 2022 – Present
• Built a reconciliation service in Python that cut month-end work by 40%.
• Migrated 12 branches to the new ledger with no downtime.
• Led a team of 3 engineers through two audits.
• Cut failed payments from 4% to 1.5% with a retry queue.
• Built dashboards used by 60 branch managers every week.
• Raised unit test coverage from 35% to 80% across 9 services.
Education
Bachelor of Technology (B.Tech), Computer Science
Andhra University | May 2022 | CGPA: 8.5/10
Skills
Languages: Python, Go, SQL
Tools: Docker, Kafka
"""


def _ids(text, hidden=(), layout=PLAIN, name="Asha-Rao-Resume.pdf", size=1000):
    return {f.id for f in check_upload(text, list(hidden), layout, name, size)[0]}


def _score(text, **kw):
    findings, skipped = check_upload(text, [], {**PLAIN, **kw}, "Asha-Rao-Resume.pdf", 1000)
    return build_report(findings, skipped)["score"]


def test_a_clean_resume_scores_full_marks():
    assert _ids(GOOD) == set()
    assert _score(GOOD) == 100


@pytest.mark.parametrize("change, expected", [
    (("Asha Rao\n", "RESUME\nAsha Rao\n"), "name-has-resume"),
    (("asha.rao@example.com | ", ""), "email-missing"),
    (("+91 98765 43210 | ", ""), "phone-missing"),
    (("Summary\n", "About Me\n"), "heading-nonstandard"),
    (("Skills\n", "Toolbox\n"), "heading-nonstandard"),
    (("Education\nBachelor", "EDUCATION Bachelor"), "heading-unreadable"),
    (("Jun 2022 –", "Jun '22 –"), "date-unreadable"),
    (("Jun 2022 –", "Summer 2022 –"), "date-unreadable"),
    (("Jun 2022 –", "06.2022 –"), "date-unreadable"),
    (("– Present", "– Till date"), "date-wording"),
    ((" Jun 2022 – Present", ""), "date-missing"),
    (("Bachelor of Technology (B.Tech)", "B.Tech"), "degree-short-form"),
    (("8.5/10", "8.5"), "gpa-scale"),
    (("Languages: Python, Go, SQL", "Languages: Python, Go, SQL �"), "broken-characters"),
    (("Languages: Python", " Python"), "icon-characters"),
    (("Built a", "Responsible for a"), "filler"),
    (("Built a", "Helped with a"), "weak-opener"),
    (("Summary\nBackend engineer building payment systems in Python and Go for retail banks.\n", ""), "summary-missing"),
    (("Skills\nLanguages: Python, Go, SQL\nTools: Docker, Kafka\n", ""), "skills-missing"),
    (("Backend engineer building payment systems in Python and Go for retail banks.", "Backend engineer."), "summary-short"),
    (("Languages: Python, Go, SQL\nTools: Docker, Kafka", "Python, SQL"), "few-skills"),
    (("Docker, Kafka", "Docker, Kafka, Python, Go, SQL"), "skills-repeated"),
    (("with no downtime", "with no downtime thanks to good managment"), "misspelled"),
])
def test_each_fault_is_found(change, expected):
    before, after = change
    assert before in GOOD
    text = GOOD.replace(before, after)
    assert expected in _ids(text)
    assert _score(text) < 100


@pytest.mark.parametrize("layout, expected", [
    ({"columns": True}, "two-columns"), ({"pictures": 1}, "picture"),
    ({"body_size": 8.0}, "small-text"), ({"pages": 4}, "too-long"),
])
def test_layout_faults(layout, expected):
    assert _ids(GOOD, layout={**PLAIN, **layout}) == {expected}


def test_hidden_text_file_name_and_size():
    assert _ids(GOOD, hidden=["python java aws"]) == {"hidden-text"}
    assert _ids(GOOD, name="resume_final_v3 (1).pdf") == {"file-name"}
    assert _ids(GOOD, size=3 * 1024 * 1024) == {"file-large"}


def test_a_profile_link_hidden_behind_a_word():
    links = '\n\nHyperlinks found in this document (…):\n- "LinkedIn" -> https://www.linkedin.com/in/asharao'
    assert _ids(GOOD + links) == set()  # printed too: nothing hidden
    assert _ids(GOOD.replace("linkedin.com/in/asharao", "LinkedIn") + links) == {"link-hidden"}


def test_a_scan_scores_nothing_and_claims_nothing_else():
    findings, skipped = check_upload("", [], PLAIN, "scan.pdf", 1000)
    report = build_report(findings, skipped)
    assert report["score"] == 0
    assert [c["key"] for c in report["checks"]] == ["text"]


def test_jobs_under_no_experience_heading():
    """A sidebar template: the Experience heading never reached the text, so
    the jobs read as part of Skills. Their points are still judged."""
    text = GOOD.replace("Experience\n", "Skills\nPython\n", 1)
    found = {f.id: f for f in check_upload(text, [], PLAIN)[0]}
    assert found["heading-missing"].quote.startswith("Software Engineer")
    assert len(Read(text).points()[0]) == 6


def test_labels_inside_a_job_do_not_end_it():
    text = GOOD.replace("• Migrated", "Key Achievements:\n• Migrated").replace("• Led", "Technologies:\n• Led")
    assert len(Read(text).points()[0]) == 6


def test_the_next_projects_title_is_not_part_of_the_point_above():
    full = "• Provided upskilling roadmaps, portfolio guidance and safe freelancing entry strategy modules."
    title = "Smart Parking System – Embedded Automation"
    after = "• Designed a parking system using sensors for slot detection."
    text = GOOD.replace("Education\n", f"Projects\nSkill Bridge\n{full}\n{title}\n{after}\nEducation\n", 1)
    assert full[2:] in Read(text).points()[0]
    # Across a page break too. A second sentence of the point stays.
    assert full[2:] in Read(text.replace(title, "\n" + title)).points()[0]
    second = "Reduced drop-outs by 30% in Visakhapatnam"
    assert f"{full[2:]} {second}" in Read(text.replace(title, second)).points()[0]


def test_a_finding_about_a_point_quotes_it():
    [f] = [f for f in check_upload(GOOD.replace("Built a", "Helped with a"), [], PLAIN)[0] if f.id == "weak-opener"]
    assert f.quote.startswith("Helped with a reconciliation") and f.field is None


@pytest.mark.parametrize("noise", ["1 " * 50_000, "a." * 50_000, "• " * 50_000, "Jan " * 25_000, "A " * 50_000, "x\n" * 50_000],
                         ids=["digits", "dots", "bullets", "months", "letters", "lines"])
def test_a_hostile_text_is_read_quickly(noise):
    import time

    start = time.perf_counter()
    check_upload(GOOD + noise, [], PLAIN)
    assert time.perf_counter() - start < 5


def test_columns():
    row = lambda a, b, n=40: (a, b, n)  # noqa: E731
    two = [row(30, 190)] * 20 + [row(220, 560)] * 20
    assert _has_columns(two, 595)
    # One column with its dates at the right margin.
    assert not _has_columns([row(40, 550, 90)] * 20 + [row(40, 200, 25)] * 6 + [row(480, 550, 12)] * 6, 595)


# ── The score ────────────────────────────────────────────────────────────────

def test_every_finding_belongs_to_exactly_one_check():
    """A finding no check names would be dropped from the report unseen."""
    import re
    from pathlib import Path

    named = [i for c in CHECKS for i in c.ids]
    assert len(named) == len(set(named))
    raised: set[str] = set()
    for module in (ats_check, upload_check):
        source = Path(module.__file__).read_text(encoding="utf-8")
        raised |= set(re.findall(r'Finding\(\s*f?"([a-z-]+)"', source))
    raised |= {f"{k}-{w}" for k in ("email", "phone") for w in ("missing", "unreadable")}
    assert len(raised) > 40
    assert raised - set(named) - JOB_FINDINGS - TIPS == set()
    assert not TIPS & set(named)
    assert {c.area for c in CHECKS} == {key for key, _ in AREAS}


def test_errors_cost_more_than_warnings_and_nothing_goes_out_of_range():
    warn = build_report([Finding("dates-mixed", "warning", "")])
    error = build_report([Finding("date-missing", "error", "")])
    assert error["score"] < warn["score"] < 100
    # A matter of degree costs in proportion.
    some, all_ = (build_report([Finding("few-numbers", "warning", "", loss=x)])["score"] for x in (0.5, 1.0))
    assert all_ < some < 100
    everything = [Finding(i, "error", "") for c in CHECKS for i in c.ids]
    report = build_report(everything)
    assert report["score"] == 0 and all(a["score"] == 0 for a in report["areas"])


def _one(check, level="warning"):
    return Finding(sorted(check.ids)[0], level, "")


def test_the_areas_add_up_to_the_score():
    """What the screens show: five numbers that make the sixth."""
    import random

    pick = random.Random(7)
    for _ in range(500):
        some = [_one(c, pick.choice(["warning", "error"])) for c in pick.sample(CHECKS, pick.randint(0, 14))]
        skipped = frozenset(c.key for c in pick.sample(CHECKS, pick.randint(0, 5)))
        report = build_report(some, skipped)
        assert sum(a["points"] for a in report["areas"]) == report["score"]
        assert sum(a["max"] for a in report["areas"]) == 100
        assert all(0 <= a["points"] <= a["max"] for a in report["areas"])
        left = [c for c in report["checks"] if c["status"] != "pass"]
        assert (report["score"] == 100) == (not left)


def test_any_four_things_to_improve_score_under_ninety():
    """The user, 2026-12-13: four found and still 92 was too lenient. Where
    a finding is a matter of degree it can cost less (the test above)."""
    from itertools import combinations

    for four in combinations(CHECKS, 4):
        assert build_report([_one(c) for c in four])["score"] < 90, [c.key for c in four]


JOBS = """Asha Rao
Visakhapatnam, India | +91 98765 43210 | asha.rao@example.com
Summary
Data analyst with five years in retail reporting, forecasting and dashboards for store teams.
Experience
Data Analyst, Example Retail
Jun 2022 - Present
{points}
Education
Bachelor of Technology (B.Tech) in Computer Science, Example University, 2020
Skills
Python, SQL, Power BI, Excel, Tableau
"""


def _with_points(*points):
    return _score(JOBS.format(points="\n".join(f"• {p}" for p in points)))


def test_a_tidy_page_does_not_stand_in_for_the_work():
    """The user's review, 2026-12-14: 90 here and 49 elsewhere. In the same
    faultless layout, duties had scored 88, nonsense 100 and nothing 95."""
    strong = _with_points(
        "Cut weekly report time from 6 hours to 40 minutes by rebuilding 12 SQL pipelines",
        "Raised forecast accuracy from 71% to 88% across 140 stores",
        "Led 4 analysts through a move to Power BI used by 300 managers",
        "Saved Rs 18 lakh a year by finding duplicate supplier invoices",
        "Built 9 dashboards that replaced 25 manual sheets",
        "Trained 60 store managers on self-service reports",
    )
    duties = _with_points(
        "Managed 2 reports for the team", "Coordinated with 3 departments on data", "Prepared dashboards for the business",
        "Maintained databases and files in 2022", "Performed data entry and analysis", "Conducted reviews of monthly data",
    )
    nonsense = _with_points("Blue river table seven 7 cloud window", "Green chair 5 lamp under paper", "Orange cat 3 moves quiet garden")
    nothing = _score(JOBS.format(points=""))
    assert strong == 100
    assert nothing < duties < 70
    assert nonsense < 70
    assert nothing < 60


def test_no_work_at_all_earns_nothing_and_comes_first():
    findings, skipped = check_upload(JOBS.format(points=""), [], PLAIN)
    report = build_report(findings, skipped)
    assert next(a for a in report["areas"] if a["key"] == "impact")["points"] == 0
    assert report["counts"]["first"] == 1


def test_more_results_never_score_lower():
    duty, result = "Coordinated reporting work with the regional store teams", "Cut reporting time by 40% for 12 regional store teams"
    scores = [_with_points(*[result] * n, *[duty] * (8 - n)) for n in range(9)]
    assert scores[0] < scores[2] < scores[4]
    # The same opening word over and over is its own finding, so vary only up to here.


@pytest.mark.parametrize("point, measured, result", [
    ("Cut costs by 5%", True, True),
    ("Led a team of 3 engineers through an audit", True, False),
    ("Delivered a $70K business benefit with the BI team", True, True),
    ("Grew signups from 12 to 400 a week", True, True),
    ("Built dashboards used by every branch", False, True),
    ("Managed 2 reports for the team", False, False),
    ("Used Python 3 and HTML5 on S3 in 2022", False, False),
    ("Handled operations 24x7 during COVID-19", False, False),
    ("Wrote scripts to improve sales", False, False),
    ("Created pages for improved performance", False, False),
    ("Responsible for increasing sales", False, False),
    # How it is made, against how big it is.
    ("Designed a four-phase learning cycle", False, False),
    ("Built a 3-tier web app", False, False),
    ("Led a 5-member team", True, False),
    ("Cut a 6-hour job to minutes", True, True),
    # A grade is Education's; a teacher's results are work.
    ("90% in Intermediate board exams; 7.69 CGPA in first year", False, False),
    ("CGPA: 8.5/10, balancing academics with projects", False, False),
    ("Raised Class 10 results from 71% to 90% in board exams", True, True),
    ("Cut errors by 12% in exam grading", True, True),
])
def test_what_counts_as_a_number_and_as_a_result(point, measured, result):
    assert (ats_check.is_measured(point), ats_check.shows_result(point)) == (measured, result)


def test_spelling_flags_known_mistakes_and_nothing_else():
    from app.services.spelling import misspelled

    assert misspelled(["Recieved an award for managment"]) == {"Recieved": "Received", "managment": "management"}
    # Names, places, tools, British spelling, links: not its business.
    assert misspelled([
        "Asha Vinnakota from Visakhapatnam organised colour programmes in kubectl, numpy, postgres and nginx",
        "github.com/asha/recieved asha@managment.com saved 4 lakh and 2 crore", "Worked at Recieved Ltd",
    ]) == {}


STUDENT = """Ravi Teja
+91 98765 43210 | ravi@example.com
Summary
{summary}
Education
Bachelor of Technology (B.Tech) in Computer Science, Example University | 2023 - Present
Scored 90% in board examinations
Skills
Languages: Python, Java, HTML, SQL
Soft Skills: Leadership, Teamwork, Communication
Projects
Parking Finder
• Built a web app used by 120 students to find parking
• Cut search time from 9 minutes to 2 for 120 students
Achievements
• Academic Excellence: 90% in Intermediate board exams
Strengths
{strengths}
"""
PLAIN_SUMMARY = "Computer science student building web apps for campus use, with two finished projects."


def _student(summary=PLAIN_SUMMARY, strengths="• Won the 2024 campus hackathon out of 60 teams", pages=1, text=STUDENT):
    findings, _ = check_upload(text.format(summary=summary, strengths=strengths), [], {**PLAIN, "pages": pages}, "Ravi-Teja-Resume.pdf")
    return {f.id: f for f in findings}


def test_one_page_for_a_fresher_two_for_anyone_else():
    assert "too-long" not in _student(pages=1)
    assert "student or fresher" in _student(pages=2)["too-long"].message
    # A job or an internship, under any heading, or years of work claimed.
    assert "too-long" not in _student(pages=2, text=STUDENT.replace("Projects\n", "Internships\n"))
    assert "too-long" not in _student("Freelance developer with 6 years of work for retail and travel clients in India.", pages=2)
    assert "too-long" not in _ids(GOOD, layout={**PLAIN, "pages": 2})


@pytest.mark.parametrize("summary, flagged", [
    ("Motivated B.Tech Engineering student with a base in web development and data structures.", True),
    ("Computer science student and a team player with good communication skills, building web apps.", True),
    ("Computer science student with demonstrated ability to deliver, building web apps for campus.", True),
    ("Student lead who motivated 12 student volunteers to finish a campus app in one term.", False),
    ("Student who built a communication skills app for 200 learners on campus this year.", False),
])
def test_claims_anyone_can_make(summary, flagged):
    assert ("buzzwords" in _student(summary)) == flagged


def test_a_strengths_section_of_claims():
    claims = "• Effective communicator and team player\n• Leadership: experienced in leading teams during\nhackathons and events"
    assert _student(strengths=claims)["claims-listed"].quote == "Effective communicator and team player"
    assert "claims-listed" not in _student()


def test_advice_is_shown_and_never_scored():
    found = _student()
    assert found["skills-not-shown"].message.startswith(
        "Listed under Skills, but not mentioned in any job or project: Python, Java, SQL, HTML.")
    assert "90%" in found["said-twice"].message
    tips = [found["skills-not-shown"], found["said-twice"]]
    report = build_report(tips)
    assert report["score"] == 100 and report["counts"]["next"] == 0
    assert [t["id"] for t in report["tips"]] == [t.id for t in tips]
    # Named in a project: shown.
    used = STUDENT.replace("Built a web app", "Built a Python, SQL and HTML web app")
    assert "skills-not-shown" not in _student(text=used)
    # The same grade twice in one section, or a figure that isn't a grade.
    assert "said-twice" not in _student(text=STUDENT.replace("90% in Intermediate board exams", "won Tech Fest 6.0 and 6.0"))


def test_job_findings_are_not_in_the_score():
    assert build_report([Finding(i, "warning", "") for i in JOB_FINDINGS])["score"] == 100


# ── The route ────────────────────────────────────────────────────────────────

async def _post(data: bytes, name="resume.pdf", headers=None):
    override, session = make_mock_db()
    app.dependency_overrides[get_db] = override
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
            return await c.post(
                "/resumes/ats-check-upload", files={"file": (name, data, "application/pdf")},
                headers=make_auth_header() if headers is None else headers,
            ), session
    finally:
        app.dependency_overrides.pop(get_db, None)


async def test_the_route_runs_no_model_and_stores_nothing():
    with patch("app.routers.resumes.get_ai_provider") as provider, \
         patch("app.routers.resumes._supabase") as storage, \
         patch("app.routers.resumes.sandbox.read_pdf_with_layout", return_value=(GOOD, [], PLAIN)):
        r, session = await _post(b"%PDF-1.4 x", "Asha-Rao-Resume.pdf")
    assert r.status_code == 200, r.text
    assert r.json()["report"]["score"] == 100
    for never in (provider, storage, session.add):
        never.assert_not_called()


async def test_a_real_file_goes_through_the_sandbox():
    r, _ = await _post(sandbox._probe_pdf())
    assert r.status_code == 200, r.text
    assert r.json()["page_count"] == 1
    assert r.json()["report"]["checks"][0]["findings"][0]["id"] == "no-text"


async def test_it_refuses_what_every_upload_refuses():
    assert (await _post(b"not a pdf"))[0].status_code == 400
    assert (await _post(b"%PDF" + b"0" * (10 * 1024 * 1024)))[0].status_code == 400
    risky = sandbox._probe_pdf(b"/OpenAction<</S/JavaScript/JS(app.alert(1))>>")
    r = (await _post(risky))[0]
    assert r.status_code == 422 and "a script" in r.json()["detail"]
    assert (await _post(sandbox._probe_pdf(), headers={}))[0].status_code in (401, 403)


def test_kripaxs_own_exports_pass_its_own_checker():
    """Every template without a photo, uploaded back: nothing lost, no
    layout or reading fault. What is left is about the writing alone."""
    pytest.importorskip("weasyprint")
    from app.services import pdf as P
    from tests.test_ats_readability import RICH, _render

    writing = {i for c in CHECKS if c.area in ("impact", "writing", "length") for i in c.ids}
    for template in sorted(P.ALLOWED_TEMPLATES - set(P.TEMPLATES_REQUIRING_PHOTO)):
        text, hidden, layout = sandbox.read_pdf_with_layout(_render(RICH, template))
        findings, _ = check_upload(text, hidden, layout, "Asha-Rao-Resume.pdf", 1000)
        assert {f.id for f in findings} <= writing | TIPS, (template, findings)
        assert not [f for f in findings if f.level == "error"], template


def test_the_websites_example_score_is_a_real_one():
    """AtsScoreCard on the public pages: no dates on a job, half the
    numbers it should have, a degree in its short form."""
    from pathlib import Path

    report = build_report([
        Finding("date-missing", "error", ""), Finding("few-numbers", "warning", "", loss=0.5), Finding("degree-short-form", "warning", ""),
    ])
    web = Path(__file__).parents[2] / "web"
    card = (web / "components/marketing/site/examples.tsx").read_text(encoding="utf-8")
    assert f"const score = {report['score']};" in card
    for area in report["areas"]:
        assert f'name: "{area["label"]}", points: {area["points"]}, max: {area["max"]} ' in card
