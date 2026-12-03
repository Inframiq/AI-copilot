"""The page an upload was read from settles what the model got wrong.

Every résumé here is made up, shaped like ones that came back wrong
(2026-12-01): a section's lines filed under another, projects read as jobs,
a college's city as an address, a date left open as "Present".
"""
import json
import re
import time
from unittest.mock import AsyncMock, MagicMock

import pytest

from app.services.resume_layout import DATE_RANGE, STILL_HELD, Layout, is_section_name, tidy_bullets
from app.services.resume_parser import _clean_skills, _parts_to_read, parse_resume_text


async def _parse(text: str, **read) -> dict:
    payload = {"contact": {"name": "Asha Rao", "email": "asha@example.com"}, "experience": [], "projects": [],
               "education": [], "skills": [], **read}
    provider = MagicMock()
    provider.complete = AsyncMock(return_value=json.dumps(payload))
    return await parse_resume_text(text, provider)


# ── Bullets and headings ──

@pytest.mark.parametrize("printed, read", [
    (" Languages: Python", "• Languages: Python"),
    ("\x7f\nSite Supervision\n\x7f\nQuality Control", "• Site Supervision\n• Quality Control"),
    ("§ Built one\n§ Built two", "• Built one\n• Built two"),
    ("o Built one\no Built two\no Built three", "• Built one\n• Built two\n• Built three"),
    ("â€¢ Microsoft Access", "• Microsoft Access"),
    ("– Developed the thing", "- Developed the thing"),
    # A contact icon is a private-use glyph too, and "o" may be a word.
    (" 98765 43210", " 98765 43210"),
    ("o Level exams", "o Level exams"),
    ("2019 – 2020", "2019 – 2020"),
])
def test_every_printed_bullet_reads_as_one(printed, read):
    assert tidy_bullets(printed) == read


@pytest.mark.parametrize("line", [
    "Personal Profile", "Declaration", "Academic Overview", "TECHNICAL  PROFICIENCY", "Professional Experiences",
    "E D U C A T I O N", "Languages Known:", "Career Objective:", "Key Projects", "Affiliations", "Areas of Expertise",
])
def test_section_headings_are_known(line):
    assert is_section_name(line)


@pytest.mark.parametrize("line", ["Research", "Training Delivery", "• Training", "Roles", "Experience with Java", "Project Manager"])
def test_a_point_is_not_a_section(line):
    assert not is_section_name(line)


@pytest.mark.parametrize("text", [
    "July 2011 to November 2012", "01/2014 to Current", "OCT 2024-Present", "September(2022)-OCTOBER(2022)",
    "Jan ‘25 – Apr ‘25", "July 2024 to till date", "2014–2017"])
def test_date_ranges(text):
    assert DATE_RANGE.search(text)


def test_still_held_is_only_what_the_page_says():
    assert all(STILL_HELD.search(t) for t in ("Since 2022", "Jan 2022 –", "2021 to Till Now", "2022 onwards", "Mar 2025 – Present"))
    assert not any(STILL_HELD.search(t) for t in ("December (2024)", "2019 - 2021", "| 2021"))


# ── Nothing crosses from one section into another ──

_FRESHER = """ASHA RAO
+91 9876543210 asha@example.com
Education
Example Institute of Technology, Hyderabad, India 2020 – 2024
Bachelor of Engineering CGPA: 8.18
Example Junior College, Hyderabad, India 2018 – 2020
Intermediate Percentage: 94.0
Experience
Oracle SQL Training, Examplecorp December (2024)
Mumbai
• Completed a training program in Oracle SQL, with hands-on work in
developing and optimizing SQL code.
Projects
Parking Space Finder | 2023
• Built a model that tells free parking spaces from taken ones.
Certifications
• Java for Beginners - Udemy (May 2022)
• Paper Presentation on Embedded Timers - TECHDAY 2K22
Personal Profile
Date of Birth: 01 Jan 2003
Father’s Name: R. Rao
Languages Known: English, Telugu
Hobbies: Sports, Reading
"""


def _fresher(**read) -> dict:
    return {
        "contact": {"name": "ASHA RAO", "email": "asha@example.com", "location": "Hyderabad, India"},
        "experience": [{"company": "Examplecorp", "title": "Oracle SQL Training", "start": "December 2024", "end": "Present",
                        "bullets": ["Completed a training program in Oracle SQL, with hands-on work in developing and "
                                    "optimizing SQL code."]}],
        "projects": [{"name": "Parking Space Finder", "start": "2023", "end": None,
                      "bullets": ["Built a model that tells free parking spaces from taken ones."]}],
        "education": [{"institution": "Example Institute of Technology", "degree": "Bachelor of Engineering", "year": "2020 - 2024", "gpa": "8.18"},
                      {"institution": "Example Junior College", "degree": "Intermediate", "year": "2018 - 2020", "gpa": "94.0"}],
        "certifications": ["Java for Beginners - Udemy (May 2022)", "Paper Presentation on Embedded Timers - TECHDAY 2K22"],
        **read,
    }


@pytest.mark.asyncio
async def test_personal_details_are_never_filed_under_the_section_above():
    result = await _parse(_FRESHER, **_fresher())
    assert result["certifications"] == _fresher()["certifications"]
    # Nor when the model itself files them.
    result = await _parse(_FRESHER, **_fresher(achievements=["Date of Birth: 01 Jan 2003", "Won the hackathon"],
                                               unplaced=[{"heading": "Declaration", "points": ["I hereby declare that the above is true."]}]))
    assert result["achievements"] == ["Won the hackathon"] and result["unplaced"] == []


@pytest.mark.asyncio
async def test_one_printed_date_is_not_a_role_held_today():
    result = await _parse(_FRESHER, **_fresher())
    assert (result["experience"][0]["start"], result["experience"][0]["end"]) == ("Dec 2024", "Dec 2024")
    assert (result["projects"][0]["start"], result["projects"][0]["end"]) == ("2023", "2023")


@pytest.mark.asyncio
@pytest.mark.parametrize("printed", ["December 2024 – Present", "Since December 2024", "December 2024 -", "Dec 2024 to till date"])
async def test_a_role_the_page_says_is_held_stays_present(printed):
    text = _FRESHER.replace("December (2024)", printed)
    for end in (None, "Present"):
        read = _fresher()
        read["experience"][0]["end"] = end
        assert (await _parse(text, **read))["experience"][0]["end"] == "Present"


@pytest.mark.asyncio
async def test_a_college_city_is_not_the_persons_address():
    assert (await _parse(_FRESHER, **_fresher()))["contact"]["location"] is None
    for printed in ("+91 9876543210 Hyderabad, India", "Hyderabad\n+91 9876543210"):
        result = await _parse(_FRESHER.replace("+91 9876543210", printed, 1), **_fresher())
        assert result["contact"]["location"] == "Hyderabad, India"


@pytest.mark.asyncio
async def test_a_percentage_keeps_its_sign_and_a_cgpa_gains_none():
    result = await _parse(_FRESHER, **_fresher())
    assert [e["gpa"] for e in result["education"]] == ["8.18", "94.0%"]


# ── Projects under the job they were worked for ──

def _projects_resume(points: int = 1) -> str:
    out = ["Asha Rao", "asha@example.com", "Professional Summary",
           "• Security engineer with five years of malware analysis.", "• Skilled in writing detection rules for threats.",
           "Technical Skills", "Monitoring: SIEM, Log Analysis, Root Cause Analysis",
           "Tools: Wireshark, Nmap", "Certifications: Google Cloud Platform - Associate Cloud Engineer",
           "Experience", "• Working as a Security Engineer in Examplecorp from July 2021 to Till Now", "Projects"]
    for n, name in ((1, "Store Security"), (2, "Reverse Engineering Lab")):
        out += [f"Project {n}: {name}", "Role: Security Analyst", f"Environment: YARA, Burp Suite {n}", "Project Overview:",
                f"Protected the number {n} platform from harmful uploads by checking each one before release.",
                "Roles & Responsibilities:"]
        out += [f"• Examined sample {n}-{k} in an isolated sandbox and recorded its network behaviour." for k in range(points)]
        out += ["Key Achievements:", f"• Cut review time on platform {n} by writing reusable signatures."]
    return "\n".join([*out, "Education", "Bachelor of Engineering | Example College (2016-2020).", "Declaration",
                      "I hereby declare that the above information is true and correct.", "Place: Signature"])


def _projects_read() -> dict:
    return {
        "objective": None, "summary": None,
        "experience": [{"company": "Examplecorp", "title": "Security Engineer", "start": "Jul 2021", "end": "Present", "bullets": [],
                        "projects": [{"name": name, "role": "Security Analyst",
                                      "bullets": [f"Examined sample {n}-0 in an isolated sandbox and recorded its network behaviour."]}
                                     for n, name in ((1, "Store Security"), (2, "Reverse Engineering Lab"))]}],
        "education": [{"institution": "Example College", "degree": "Bachelor of Engineering", "year": "2016-2020"}],
        "skills": ["SIEM", "Log Analysis"],
        "certifications": ["Google Cloud Platform - Associate Cloud Engineer"],
    }


@pytest.mark.asyncio
async def test_a_projects_overview_and_achievements_stay_with_the_project():
    result = await _parse(_projects_resume(), **_projects_read())
    for n, project in enumerate(result["experience"][0]["projects"], 1):
        assert project["bullets"] == [
            f"Protected the number {n} platform from harmful uploads by checking each one before release.",
            f"Examined sample {n}-0 in an isolated sandbox and recorded its network behaviour.",
            f"Cut review time on platform {n} by writing reusable signatures.",
        ]
        assert project["tech_stack"] == f"YARA, Burp Suite {n}"
    assert result["achievements"] == [] and result["unplaced"] == []
    # The same when the model read them as the résumé's achievements.
    again = await _parse(_projects_resume(), **{**_projects_read(), "achievements": [
        f"Cut review time on platform {n} by writing reusable signatures." for n in (1, 2)]})
    assert again["achievements"] == [] and again["experience"] == result["experience"]


@pytest.mark.asyncio
async def test_the_first_technology_is_not_the_projects_domain():
    read = _projects_read()
    read["experience"][0]["projects"][0] |= {"domain": "YARA", "tech_stack": "Burp Suite 1"}
    read["experience"][0]["projects"][1] |= {"client": "YARA", "tech_stack": None}
    first, second = (await _parse(_projects_resume(), **read))["experience"][0]["projects"]
    assert first["domain"] is None and first["tech_stack"] == "YARA, Burp Suite 1"
    assert second["client"] is None and second["tech_stack"] == "YARA, Burp Suite 2"
    # Printed after the points, or wrapped onto a second line.
    moved = _projects_resume().replace("Environment: YARA, Burp Suite 1", "Duties").replace(
        "Project 2:", "Environment: YARA, Burp Suite 1, Wireshark,\nKali Linux\nProject 2:")
    first = (await _parse(moved, **read))["experience"][0]["projects"][0]
    assert first["domain"] is None and first["tech_stack"] == "YARA, Burp Suite 1, Wireshark, Kali Linux"


@pytest.mark.asyncio
async def test_blank_lines_do_not_hide_a_projects_header():
    # Printed as many PDFs read: "Project 1:" far above its first point.
    text = re.sub(r"\n(Role|Environment|Project Overview|Protected|Roles)", r"\n\n \n\1", _projects_resume())
    read = _projects_read()
    read["experience"][0]["projects"][0] |= {"domain": "YARA", "tech_stack": "Burp Suite 1"}
    result = await _parse(text, **read)
    first = result["experience"][0]["projects"][0]
    assert first["domain"] is None and first["tech_stack"] == "YARA, Burp Suite 1"
    plain = (await _parse(_projects_resume(), **read))["experience"]
    assert result["experience"] == plain and result["unplaced"] == []


@pytest.mark.asyncio
async def test_a_moved_technology_is_never_lost():
    # The model read more technologies than the line found prints.
    read = _projects_read()
    read["experience"][0]["projects"][0] |= {"domain": "YARA", "tech_stack": "Burp Suite 1, Ghidra"}
    first = (await _parse(_projects_resume(), **read))["experience"][0]["projects"][0]
    assert first["domain"] is None and first["tech_stack"] == "YARA, Burp Suite 1, Ghidra"


@pytest.mark.asyncio
@pytest.mark.parametrize("printed", ["Domain: YARA", "Store Security | YARA"])
async def test_a_domain_the_page_prints_stays(printed):
    read = _projects_read()
    read["experience"][0]["projects"][0] |= {"domain": "YARA", "tech_stack": "Burp Suite 1"}
    text = _projects_resume().replace("Role: Security Analyst", f"Role: Security Analyst\n{printed}", 1)
    first = (await _parse(text, **read))["experience"][0]["projects"][0]
    assert first["domain"] == "YARA" and first["tech_stack"] == "Burp Suite 1"
    # And one no technologies line prints is left as read.
    read["experience"][0]["projects"][0]["domain"] = "Banking"
    assert (await _parse(text, **read))["experience"][0]["projects"][0]["domain"] == "Banking"


@pytest.mark.asyncio
async def test_a_summary_the_model_dropped_comes_back_and_labels_split_skills():
    result = await _parse(_projects_resume(), **_projects_read())
    assert result["summary"] == ("Security engineer with five years of malware analysis. "
                                 "Skilled in writing detection rules for threats.")
    assert result["skills"] == ["SIEM", "Log Analysis", "Monitoring", "Root Cause Analysis", "Wireshark", "Nmap"]
    assert result["certifications"] == _projects_read()["certifications"]


@pytest.mark.asyncio
async def test_projects_read_as_jobs_go_back_to_their_projects():
    read = _projects_read()
    names = ("Store Security", "Reverse Engineering Lab")
    read["experience"] = [{"company": "Store", "title": "Security Analyst", "start": None, "end": None, "bullets": p["bullets"]}
                          for p in read["experience"][0]["projects"]] + [{**read["experience"][0], "projects": []}]
    read["projects"] = [{"name": n, "bullets": []} for n in names]
    result = await _parse(_projects_resume(), **read)
    assert [j["company"] for j in result["experience"]] == ["Examplecorp"]
    assert [p["name"] for p in result["projects"]] == list(names)
    assert all(any("isolated sandbox" in b for b in p["bullets"]) for p in result["projects"])


def test_projects_are_read_with_the_job_that_only_names_them():
    text = _projects_resume(points=60)
    assert len(text) > 8_000
    rest, jobs = _parts_to_read(text)
    assert "Working as a Security Engineer" in jobs and "Project 1: Store Security" in jobs and "Project 2:" in jobs
    assert "Project 1" not in rest and "Education" in rest and "Professional Summary" in rest


@pytest.mark.asyncio
async def test_a_responsibilities_section_after_the_jobs_belongs_to_none():
    text = """Asha Rao
EXPERIENCE
Company Name: Examplecorp
➢ Working as a Security Engineer in a round the clock centre.
KEY RESPONSIBILITIES.
➢ Real time monitoring of alerts using the SIEM tool.
"""
    result = await _parse(text, experience=[{"company": "Examplecorp", "title": "Security Engineer", "start": "2024",
                                             "bullets": ["Working as a Security Engineer in a round the clock centre."]}])
    assert len(result["experience"][0]["bullets"]) == 1
    assert result["unplaced"][0]["points"] == ["Real time monitoring of alerts using the SIEM tool."]


# ── Jobs printed with no Experience heading, points the model stopped short of ──

@pytest.mark.asyncio
async def test_jobs_printed_below_a_skills_list_are_not_skills():
    text = """ASHA RAO
SKILLS
\x7f
Site Supervision
\x7f
Daily Reporting &
Documentation
Site Supervisor
EXAMPLE Site (March 2025 – Present)
\x7f
Coordinating with contractors, engineers and
labor teams
Supervisor
EXAMPLE BUILDMATE PVT LTD (May 2022 – March
2025)
\x7f
Maintained daily production reports
EDUCATION
Example University
"""
    jobs = [{"company": "EXAMPLE Site", "title": "Site Supervisor", "start": "Mar 2025", "end": "Present",
             "bullets": ["Coordinating with contractors, engineers and labor teams"]},
            {"company": "EXAMPLE BUILDMATE PVT LTD", "title": "Supervisor", "start": "May 2022", "end": "Mar 2025",
             "bullets": ["Maintained daily production reports"]}]
    result = await _parse(text, skills=["Site Supervision", "Daily Reporting & Documentation"], experience=jobs)
    assert result["skills"] == ["Site Supervision", "Daily Reporting & Documentation"]
    assert [j["bullets"] for j in result["experience"]] == [j["bullets"] for j in jobs]


@pytest.mark.asyncio
async def test_points_the_model_stopped_short_of_go_back_to_their_job():
    text = """Asha Rao
Experience
09/2013 to 01/2018 Education Advisor Example School
Developed relationships with students across three campuses.
Met with families to agree an action plan for each learner.
Helped teachers with translating letters sent home.
08/2011 to 09/2013 Academic Advisor Example Centre
Hosted after-school programs on financial literacy.
"""
    result = await _parse(text, experience=[
        {"company": "Example School", "title": "Education Advisor", "start": "2013", "end": "2018",
         "bullets": ["Developed relationships with students across three campuses."]},
        {"company": "Example Centre", "title": "Academic Advisor", "start": "2011", "end": "2013",
         "bullets": ["Hosted after-school programs on financial literacy."]}])
    assert result["experience"][0]["bullets"] == [
        "Developed relationships with students across three campuses.",
        "Met with families to agree an action plan for each learner.",
        "Helped teachers with translating letters sent home."]
    assert len(result["experience"][1]["bullets"]) == 1


@pytest.mark.asyncio
async def test_a_job_s_project_line_and_a_project_s_subtitle_come_back():
    text = """Asha Rao
Experience
Data Analyst Intern – Example Labs
Project: Store Sales Analysis (Retail Domain) Mar 2024 - Jul 2024
Analyzed sales datasets to find trends in buying behaviour.
Projects
Browser Agent
Web Task Automation System
• Created a web interface that lets users automate their browsing.
"""
    result = await _parse(
        text,
        experience=[{"company": "Example Labs", "title": "Data Analyst Intern", "start": "Mar 2024", "end": "Jul 2024",
                     "bullets": ["Analyzed sales datasets to find trends in buying behaviour."]}],
        projects=[{"name": "Browser Agent", "bullets": ["Created a web interface that lets users automate their browsing."]}])
    assert result["experience"][0]["bullets"] == []
    assert result["experience"][0]["projects"] == [{"name": "Store Sales Analysis (Retail Domain)",
                                                    "bullets": ["Analyzed sales datasets to find trends in buying behaviour."]}]
    assert result["projects"][0]["name"] == "Browser Agent - Web Task Automation System"


# ── Skills ──

def test_a_bracketed_tool_is_kept_and_its_level_is_not_a_skill():
    assert _clean_skills(["Incident Triage & Ticket Management (ServiceNow)", "Web Proxy & Firewall Monitoring (Palo Alto Networks NGFW)"]) == [
        "Incident Triage & Ticket Management", "ServiceNow", "Web Proxy & Firewall Monitoring", "Palo Alto Networks NGFW"]

    assert "Green Belt" not in _clean_skills(["Lean Six Sigma Process (Green Belt)"])


def test_a_group_s_label_is_not_a_skill_and_a_skill_is_listed_once():
    assert _clean_skills(["AI/ML Stack: PyTorch, NLP", "Core Areas: Testing"]) == ["PyTorch", "NLP", "Testing"]
    assert _clean_skills(["Python", "Python (Basic)", "SQL"]) == ["Python (Basic)", "SQL"]


@pytest.mark.asyncio
async def test_a_sentence_under_skills_is_kept_and_is_no_skill():
    text = """Asha Rao
Skills
Python, SQL
Able to lead a team through a difficult release.
Education
Example University
"""
    result = await _parse(text, skills=["Python", "SQL"])
    assert result["skills"] == ["Python", "SQL"]
    assert result["unplaced"] == [{"heading": "Skills", "points": ["Able to lead a team through a difficult release."]}]


@pytest.mark.asyncio
async def test_lines_under_a_job_read_with_no_points_are_its_points():
    text = """Asha Rao
Experience
Lab Technician
April 2009 to March 2010 Examplecorp
Comprehensive knowledge of routing protocols.
Assigning user nodes to the devices installed.
Configure and manage users profiles.
Education
Example University
"""
    result = await _parse(text, experience=[{"company": "Examplecorp", "title": "Lab Technician", "start": "Apr 2009",
                                             "end": "Mar 2010", "bullets": []}])
    assert result["experience"][0]["bullets"] == [
        "Comprehensive knowledge of routing protocols.", "Assigning user nodes to the devices installed.",
        "Configure and manage users profiles."]


@pytest.mark.asyncio
async def test_professional_highlights_is_a_section_and_training_a_group_in_one():
    text = """Asha Rao
Summary
A nurse with ten years of practice.
Professional Highlights
Implemented a sustainable quality program within three schools.
Training: Â
Successfully trained the staff in all office systems and databases.
Education
Example University
"""
    result = await _parse(text, summary="A nurse with ten years of practice.")
    assert result["achievements"] == ["Implemented a sustainable quality program within three schools.",
                                      "Successfully trained the staff in all office systems and databases."]
    assert result["certifications"] == []


# ── Bounded work on any upload ──

def test_the_layout_stays_fast_on_a_crafted_upload():
    lines = ["Experience"]
    jobs = []
    for j in range(250):
        lines += [f"Title {j} Company {j} Jan 2001 - Dec 2002"] + ["Worked with the team to ship the product on time."] * 5
        jobs.append({"title": f"Title {j}", "company": f"Company {j}", "start": "2001",
                     "bullets": ["Worked with the team to ship the product on time."] * 5})
    start = time.perf_counter()
    layout = Layout("\n".join(lines + ["• word " * 12] * 1500)[:100_000], {"experience": jobs})
    for entry in layout.entries:
        layout.insert(entry, [(5, "A point that was left out of this one.")])
    assert time.perf_counter() - start < 3.0


@pytest.mark.asyncio
async def test_checking_a_read_against_its_page_is_off_the_event_loop(monkeypatch):
    """One long upload must not hold up every other request."""
    import threading
    from app.services import resume_parser
    ran_on = []
    real = resume_parser._finish_read
    monkeypatch.setattr(resume_parser, "_finish_read", lambda *a: ran_on.append(threading.current_thread()) or real(*a))
    await _parse(_FRESHER, **_fresher())
    assert ran_on and ran_on[0] is not threading.main_thread()
