"""A job's role, as the upload printed it (resume_repair.mark_roles_to_check).

A role printed in the job's heading is taken as it is. One the reader took
from the job's points (or from nowhere) is marked "title_check", and the
ATS check asks for it to be checked; a job with no role asks for one.
"""
import json
from unittest.mock import AsyncMock, MagicMock

from app.services.ats_check import check_text
from app.services.resume_parser import parse_resume_text


def _provider_returning(payload: dict) -> MagicMock:
    provider = MagicMock()
    provider.complete = AsyncMock(return_value=json.dumps(payload))
    return provider


def _job(title: str, company: str = "Acme Corp", bullets: list[str] | None = None) -> dict:
    return {
        "company": company, "title": title, "start": "Jan 2020", "end": "Dec 2022",
        "bullets": bullets if bullets is not None else ["Directed an ITS/SCADA system upgrade for a toll road."],
    }


async def _read(text: str, *jobs: dict) -> list[dict]:
    payload = {"contact": {"name": "Jane Doe", "email": "jane@example.com"}, "experience": list(jobs)}
    return (await parse_resume_text(text, _provider_returning(payload)))["experience"]


async def test_a_role_printed_in_the_jobs_heading_is_taken_without_a_check():
    text = (
        "Jane Doe\nEXPERIENCE\n"
        "Engineering Supervisor, Acme Corp · Dallas, TX | Jan 2020 – Dec 2022\n"
        "• Directed an ITS/SCADA system upgrade for a toll road.\n"
    )
    [job] = await _read(text, _job("Engineering Supervisor"))
    assert job["title"] == "Engineering Supervisor"
    assert "title_check" not in job


async def test_a_role_on_its_own_line_above_the_company_is_taken():
    text = (
        "Jane Doe\nEXPERIENCE\nSENIOR ENGINEER\nAcme Corp | Jan 2020 – Dec 2022\n"
        "• Directed an ITS/SCADA system upgrade for a toll road.\n"
    )
    [job] = await _read(text, _job("Senior Engineer"))
    assert "title_check" not in job


async def test_a_role_read_from_the_jobs_points_is_marked_to_check():
    """The heading prints the company and dates only; the model took the
    role from the point under it."""
    point = "Technical manager for an ITS system delivery to monitor and control 40 miles of managed lanes."
    text = f"Jane Doe\nEXPERIENCE\nAcme Corp | Jan 2020 – Dec 2022\n• {point}\n"
    [job] = await _read(text, _job("Technical Manager", bullets=[point]))
    assert job["title"] == "Technical Manager"
    assert job["title_check"] is True


async def test_a_role_from_a_point_that_wrapped_without_its_bullet_is_marked():
    point = "Worked as a project engineer on the tunnel upgrade for the city of Sydney, Australia."
    text = (
        "Jane Doe\nEXPERIENCE\nAcme Corp | Jan 2020 – Dec 2022\n"
        "Worked as a project engineer on the tunnel upgrade\nfor the city of Sydney, Australia.\n"
    )
    [job] = await _read(text, _job("Project Engineer", bullets=[point]))
    assert job["title_check"] is True


async def test_a_role_printed_nowhere_is_marked_to_check():
    text = "Jane Doe\nEXPERIENCE\nAcme Corp | Jan 2020 – Dec 2022\n• Directed an ITS/SCADA system upgrade for a toll road.\n"
    [job] = await _read(text, _job("Systems Engineer"))
    assert job["title_check"] is True


async def test_a_role_in_the_heading_and_in_a_point_is_taken():
    point = "Promoted to Team Lead after the first release."
    text = (
        "Jane Doe\nEXPERIENCE\nTeam Lead – Acme Corp\nJan 2020 – Dec 2022\n"
        f"• {point}\n"
    )
    [job] = await _read(text, _job("Team Lead", bullets=[point]))
    assert "title_check" not in job


async def test_a_job_with_no_role_gets_no_check_mark():
    text = "Jane Doe\nEXPERIENCE\nAcme Corp | Jan 2020 – Dec 2022\n• Directed an ITS/SCADA system upgrade for a toll road.\n"
    [job] = await _read(text, _job(""))
    assert job["title"] == ""
    assert "title_check" not in job


async def test_a_mark_the_model_sent_is_not_trusted():
    """Only the page decides: a "title_check" in the model's output is
    replaced by what the text shows."""
    text = "Jane Doe\nEXPERIENCE\nEngineering Supervisor | Acme Corp | 2020 – 2022\n• Ran the team.\n"
    [job] = await _read(text, {**_job("Engineering Supervisor", bullets=["Ran the team."]), "title_check": True})
    assert "title_check" not in job


def _findings(*jobs: dict) -> set[tuple[str, str, str | None]]:
    content = {"contact": {"name": "Asha Rao", "email": "a@x.com", "phone": "+91 98765 43210"}, "experience": list(jobs)}
    return {(f.id, f.level, f.field) for f in check_text(content, "Asha Rao\na@x.com | +91 98765 43210")}


def test_the_ats_check_asks_to_check_a_role_read_from_the_points():
    findings = _findings({**_job("Technical Manager"), "title_check": True}, _job("Engineer", company="Globex"))
    assert ("title-check", "warning", "experience.0.title") in findings
    assert not {f for f in findings if f[0] == "title-check" and f[2] == "experience.1.title"}


def test_a_missing_role_is_asked_for_not_checked():
    findings = _findings({**_job(""), "title_check": True})
    assert ("title-missing", "error", "experience.0.title") in findings
    assert not {f for f in findings if f[0] == "title-check"}
