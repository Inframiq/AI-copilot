"""A certificate keeps what the page prints under it, and nothing else does.

Every résumé here is made up, shaped like one that came back wrong
(2026-12-21): issuers and topics filed as certificates, "MITRE" and "SQL"
read as headings, Python as a language and Hindi as a skill.
"""
import json
import time
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock

import pytest

from app.services.resume_certificates import certificates_with_their_details
from app.services.resume_layout import Layout, tidy_bullets
from app.services.resume_parser import _as_paragraph, parse_resume_text, tidy_spaces


async def _parse(text: str, **read) -> dict:
    payload = {"contact": {"name": "Asha Rao", "email": "asha@example.com"}, "experience": [], "projects": [],
               "education": [], "skills": [], **read}
    provider = MagicMock()
    provider.complete = AsyncMock(return_value=json.dumps(payload))
    return await parse_resume_text(text, provider)


_RESUME = """ASHA RAO
SUMMARY
Student of Cyber Security, pursuing a BTech in CSE(Cybersecurity).Completed an internship and multiple
certifications, eager to learn.
EDUCATION
B.Tech in Computer Science
Example Institute (Deemed-to-be University),Visakhapatnam• Visakhapatnam• 2028
• Languages: Python & SQL(Database Management,MySQL)
Higher Secondary
Example Public School• Bhilai• 2024
• PCM+CS.
CERTIFICATIONS
eJPTv2
INE Security• July 2026
• Nmap
• Privilege Escalation
• Web and Network Attacks
Certified Red Team Analyst (CRTA)
Cyberwarfare• September 2025
• Red Teaming
• MITRE
• Penetration Testing
• Windows Security.
Google Cybersecurity Professional
Coursera• October 2025
• Linux
• SQL
• Security Information and Event Management (SIEM) tools
SKILLS
Networking,Basic VAPT
Python,SQL(Database Management,MySQL)
English, Hindi
"""


def _read(**over) -> dict:
    return {
        "summary": "Student of Cyber Security, pursuing a BTech in CSE(Cybersecurity).Completed an internship and multiple\n"
                   "certifications, eager to learn.",
        "education": [
            {"institution": "Example Institute (Deemed-to-be University),Visakhapatnam", "degree": "B.Tech in Computer Science", "year": "2028"},
            {"institution": "Example Public School", "degree": "Higher Secondary", "year": "2024"}],
        "skills": ["Networking", "Basic VAPT", "Python", "SQL(Database Management,MySQL)"],
        "certifications": ["eJPTv2", "Certified Red Team Analyst (CRTA)", "Google Cybersecurity Professional"],
        **over,
    }


_WHOLE = [
    "eJPTv2 - INE Security (Jul 2026): Nmap, Privilege Escalation, Web and Network Attacks",
    "Certified Red Team Analyst (CRTA) - Cyberwarfare (Sep 2025): Red Teaming, MITRE, Penetration Testing, Windows Security",
    "Google Cybersecurity Professional - Coursera (Oct 2025): Linux, SQL, Security Information and Event Management (SIEM) tools",
]


@pytest.mark.asyncio
@pytest.mark.parametrize("read", [
    _read(),
    # One left out, and none read at all: the page still says them.
    _read(certifications=["eJPTv2", "Google Cybersecurity Professional"]),
    _read(certifications=[]),
    # Topics read as certificates.
    _read(certifications=["eJPTv2", "Certified Red Team Analyst (CRTA)", "Penetration Testing", "Google Cybersecurity Professional", "Linux"]),
])
async def test_issuer_date_and_topics_join_their_certificate(read):
    result = await _parse(_RESUME, **read)
    assert result["certifications"] == _WHOLE
    assert result["unplaced"] == []


@pytest.mark.asyncio
@pytest.mark.parametrize("languages, skills", [
    ([{"name": "Python", "level": None}, {"name": "SQL", "level": None}], ["English", "Hindi"]),
    ([{"name": "Python & SQL(Database Management,MySQL)", "level": None}], []),
    ([], []),
    (None, []),
])
async def test_spoken_languages_are_languages_and_coded_ones_skills(languages, skills):
    result = await _parse(_RESUME, **_read(languages=languages, skills=_read()["skills"] + skills))
    assert result["languages"] == [{"name": "English", "level": None}, {"name": "Hindi", "level": None}]
    assert sorted(result["skills"]) == ["Basic VAPT", "Database Management", "MySQL", "Networking", "Python", "SQL"]


@pytest.mark.asyncio
async def test_a_language_keeps_its_printed_level_and_an_unknown_one_stays():
    text = "Asha Rao\nSkills\nPython, English (Fluent)\nLanguages\nChhattisgarhi, English\n"
    result = await _parse(text, skills=["Python", "English (Fluent)"],
                          languages=[{"name": "Chhattisgarhi", "level": "Native"}, {"name": "English", "level": None}])
    assert result["languages"] == [{"name": "Chhattisgarhi", "level": "Native"}, {"name": "English", "level": "Fluent"}]
    assert result["skills"] == ["Python"]


@pytest.mark.asyncio
async def test_a_stream_joins_its_school_once():
    for degree in ("Higher Secondary", "Higher Secondary - PCM+CS"):
        read = _read()
        read["education"][1]["degree"] = degree
        result = await _parse(_RESUME, **read)
        assert [e["degree"] for e in result["education"]] == ["B.Tech in Computer Science", "Higher Secondary - PCM+CS"]
    assert result["education"][0]["institution"] == "Example Institute (Deemed-to-be University), Visakhapatnam"


@pytest.mark.asyncio
async def test_the_summary_reads_as_one_paragraph():
    result = await _parse(_RESUME, **_read())
    assert result["summary"] == ("Student of Cyber Security, pursuing a BTech in CSE(Cybersecurity). Completed an internship "
                                 "and multiple certifications, eager to learn.")
    # Lines that end a sentence, and names with a full stop inside, stay.
    assert _as_paragraph("One thing.\nAnother thing.") == "One thing.\nAnother thing."
    assert tidy_spaces("Node.js, B.Tech and ASP.NET (Core).") == "Node.js, B.Tech and ASP.NET (Core)."


_SHAPES = {
    "one to a bullet, one not read": (
        "• AWS Certified Cloud Practitioner\n• Azure Fundamentals (AZ-900)\n• CCNA",
        ["AWS Certified Cloud Practitioner", "Azure Fundamentals (AZ-900)"],
        ["AWS Certified Cloud Practitioner", "Azure Fundamentals (AZ-900)", "CCNA"]),
    "names in capitals": (
        "CISSP\nISC2 | 2023\nCEH\nEC-Council | 2022\n• Footprinting\n• IDS", ["CISSP", "CEH"],
        ["CISSP - ISC2 (2023)", "CEH - EC-Council (2022): Footprinting, IDS"]),
    "under who issued them": (
        "Cisco\n• CCNA\n• CCNP\nMicrosoft\n• AZ-104", ["CCNA", "CCNP", "AZ-104"],
        ["CCNA - Cisco", "CCNP - Cisco", "AZ-104 - Microsoft"]),
    "all on one line": (
        "AWS Cloud Practitioner — Amazon Web Services, Mar 2024\nScrum Master (Scrum Alliance) 2022",
        ["AWS Cloud Practitioner", "Scrum Master"],
        ["AWS Cloud Practitioner - Amazon Web Services (Mar 2024)", "Scrum Master - Scrum Alliance (2022)"]),
    "a certificate below isn't an issuer": (
        "Java Basics\nPython Basics 2021\nData Science 2022", ["Java Basics", "Data Science"],
        ["Java Basics", "Data Science (2022)", "Python Basics 2021"]),
    "a credential's number, expiry and link": (
        "Google Data Analytics\nCoursera • Issued Jan 2024 • Expires Jan 2027\nCredential ID ABC-123\nSkills: SQL, Tableau\n"
        "View Certificate\nPMP\nPMI 2020", ["Google Data Analytics", "PMP"],
        ["Google Data Analytics - Coursera (Jan 2024, Expires Jan 2027, Credential ID ABC-123): SQL, Tableau", "PMP - PMI (2020)"]),
    "a bullet inside a bullet": (
        "• eJPT - INE (2024)\n- Nmap\n- Metasploit\n• CRTP\n- Kerberos", ["eJPT", "CRTP"],
        ["eJPT - INE (2024): Nmap, Metasploit", "CRTP: Kerberos"]),
    "a name and a topic over two lines": (
        "Certified Information Systems Security Professional\n(CISSP)\nISC2 • 2023\n• Risk management across a large enterprise "
        "estate of\nsystems and people", ["Certified Information Systems Security Professional (CISSP)"],
        ["Certified Information Systems Security Professional (CISSP) - ISC2 (2023): Risk management across a large enterprise "
         "estate of systems and people"]),
    "read whole already": (
        "eJPTv2\nINE Security • July 2026\n• Nmap", ["eJPTv2 - INE Security (July 2026)"],
        ["eJPTv2 - INE Security (July 2026): Nmap"]),
    "a list with commas": (
        "Six Sigma Green Belt, Google Project Management, Microsoft\nPower BI, Supply Chain Analytics",
        ["Six Sigma Green Belt", "Google Project Management", "Microsoft Power BI", "Supply Chain Analytics"],
        ["Six Sigma Green Belt", "Google Project Management", "Microsoft Power BI", "Supply Chain Analytics"]),
    "numbered": (
        "1. Java - NPTEL 2022\n2. SQL\n3. Python for Everybody", ["Java", "SQL"],
        ["Java - NPTEL (2022)", "SQL", "Python for Everybody"]),
    "taken twice": ("AWS SAA\nAmazon • 2021\nAWS SAA\nAmazon • 2024", ["AWS SAA", "AWS SAA"],
                    ["AWS SAA - Amazon (2021)", "AWS SAA - Amazon (2024)"]),
    "a date range": (
        "MMIC Design\nGAETEC (DRDO) • September 2022 - October 2022", ["MMIC Design"],
        ["MMIC Design - GAETEC (DRDO) (Sep 2022 - Oct 2022)"]),
}


@pytest.mark.asyncio
@pytest.mark.parametrize("shape", _SHAPES)
async def test_every_way_a_page_prints_them(shape):
    printed, read, expected = _SHAPES[shape]
    text = f"Asha Rao\nSkills\nExcel\nCertifications\n{printed}\nEducation\nExample University\nB.Sc 2020"
    result = await _parse(text, skills=["Excel"], certifications=read,
                          education=[{"institution": "Example University", "degree": "B.Sc", "year": "2020"}])
    assert result["certifications"] == expected
    assert result["unplaced"] == [] and result["skills"] == ["Excel"]


@pytest.mark.asyncio
async def test_empty_bullets_after_a_certificate_add_nothing():
    result = await _parse("Asha Rao\nCertifications\nIBM - Git Essentials\n• \n• \n•", certifications=["IBM - Git Essentials"])
    assert result["certifications"] == ["IBM - Git Essentials"]


# ── Capitals with a bullet ──

@pytest.mark.asyncio
async def test_a_bulleted_skill_in_capitals_is_not_a_heading():
    text = "Asha Rao\nSkills\n• Python\n• SQL\n• AWS\n• Docker\nEducation\nExample University\n"
    result = await _parse(text, skills=["Python"])
    assert result["skills"] == ["Python", "SQL", "AWS", "Docker"] and result["unplaced"] == []


@pytest.mark.parametrize("line, heading", [
    ("• MITRE", False), ("• KEY RESPONSIBILITIES", True), ("• EDUCATION", True), ("• TOOLS USED:", True), ("TECHNICAL EXPOSURE", True),
])
def test_which_capitals_are_headings(line, heading):
    layout = Layout(f"• Red Teaming\n{line}\n• Penetration Testing", {})
    assert layout.breaks_at(1) is heading


def test_capitals_under_another_bullet_are_still_a_heading():
    assert Layout("- Built it\n➢ TECHNICAL EXPOSURE\n- Ran it", {}).breaks_at(1)


@pytest.mark.asyncio
async def test_personal_details_printed_after_the_skills_are_not_skills():
    text = "Asha Rao\nSkills\n- Excel\n- SQL\nProject Management\nDate of Birth\n7th January, 1997\nGender\nFemale\nNationality\nIndian\n"
    result = await _parse(text, skills=["Excel"])
    assert result["skills"] == ["Excel", "SQL", "Project Management"] and result["unplaced"] == []


# ── Education ──

@pytest.mark.asyncio
async def test_a_bulleted_education_line_nothing_read_is_kept():
    text = "Asha Rao\nEducation\nExample University B.Sc 2020\n• Represented the college at the national robotics contest twice\n"
    result = await _parse(text, education=[{"institution": "Example University", "degree": "B.Sc", "year": "2020"}])
    assert result["unplaced"] == [{"heading": "Education", "points": ["Represented the college at the national robotics contest twice"]}]


# ── Guards ──

def test_the_language_names_are_the_webs():
    web = Path(__file__).resolve().parents[2] / "web" / "lib" / "suggest" / "data" / "languages.json"
    api = Path(__file__).resolve().parents[1] / "app" / "services" / "language_names.json"
    assert json.loads(api.read_text(encoding="utf-8"))["names"] == json.loads(web.read_text(encoding="utf-8"))["names"]


@pytest.mark.parametrize("printed, read", [
    ("Certified\n" * 12_000, ["Certified"] * 60),
    ("• MITRE\n" * 400, [f"MITRE {n}" for n in range(60)]),
    ("Name A\nCoursera • 2024\n" * 200, ["Name A"] * 60),
    ("(" * 50_000 + "\n" + "Coursera • " * 4_000, ["Name"] * 60),
    ("A " * 45_000, ["A " * 5_000] * 5),
], ids=["one name", "capitals", "issuers", "brackets", "one long line"])
def test_a_crafted_section_is_quick_to_read(printed, read):
    data = {"certifications": read}
    layout = Layout(tidy_bullets(f"Asha Rao\nCertifications\n{printed}")[:100_000], data)
    start = time.perf_counter()
    certificates_with_their_details(layout, data, lambda line: line == "Certifications", frozenset({"mitre"}), str)
    assert time.perf_counter() - start < 2.0


def test_a_tool_added_for_suggestions_never_moves_an_ats_score():
    """The security tools the Profile offers from a certification are in the
    app's skill list, but the ATS check doesn't ask where they were used."""
    from app.services.upload_check import _SUGGESTED_ONLY, Read, _not_shown
    names = json.loads((Path(__file__).resolve().parents[1] / "app" / "services" / "skill_names.json").read_text(encoding="utf-8"))["names"]
    assert _SUGGESTED_ONLY <= {n if isinstance(n, str) else n[0] for n in names}
    page = "Asha Rao\nSkills\n{}\nExperience\nAnalyst Acme Jan 2020 - Present\n• Watched the alerts that came in each day"
    assert _not_shown(Read(page.format("Nmap, Nessus, Splunk, Snort, Wazuh"))) == []
    assert _not_shown(Read(page.format("Python, Docker, Tableau, Wireshark"))) != []
