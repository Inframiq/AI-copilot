"""The mark between two parts of a line prints only when both are there.

An education entry with its text cleared still printed the template's comma,
on a line of its own, and nothing in the Studio could remove it (2026-12-04).
Every part is left out in turn here, in every template, and no line may start
or end with a mark, or hold two in a row.
"""
import itertools
import re

import pytest

from app.services import pdf as P
from app.services.ats_check import _sections_present

TEMPLATES = sorted(P.ALLOWED_TEMPLATES)
MARK = r"[,|·—–]"
CONTACT = {"name": "Asha Rao", "email": "asha@example.com", "photo_url": "data:image/gif;base64,R0lGODlhAQABAAAAACw="}
BASE = {"contact": CONTACT, "experience": [], "projects": [], "education": [], "skills": ["Python"], "languages": []}

EDU = {"degree": "BSc Physics", "institution": "Delhi University", "year": "1990", "gpa": "8/10", "honors": "Distinction"}
JOB = {"title": "Engineer", "company": "Infosys", "location": "Pune", "start": "Jun 2019", "end": "Jul 2021"}
PROJECT = {"name": "Ledger", "link": "https://a.example/x", "live_link": "https://b.example/y",
           "tech_stack": "Python", "start": "Jan 2020", "end": "Feb 2021"}


@pytest.fixture(autouse=True)
def _photo(monkeypatch):
    monkeypatch.setattr(P, "_sanitize_resume_content", lambda c: (c, P.PHOTO_EMBEDDED))


def _html(content: dict, template_id: str) -> str:
    return P.render_resume_html({**BASE, **content}, template_id)


def _lines(html: str) -> list[str]:
    body = re.sub(r"<(style|title|head)\b.*?</\1>", "", html, flags=re.S)
    body = re.sub(r"\s+", " ", body)
    body = re.sub(r"</?(div|p|h\d|li|ul|td|tr|table|header|section|body)\b[^>]*>", "\n", body)
    body = re.sub(r"<[^>]*>", "", body).replace("&nbsp;", " ").replace("\xa0", " ")
    body = re.sub(r"&(middot|mdash|ndash);", "·", body)
    return [line.strip() for line in body.split("\n") if line.strip()]


def _stray(lines: list[str]) -> list[str]:
    return [line for line in lines
            if re.match(MARK, line) or re.search(MARK + r"$", line) or re.search(rf"{MARK}\s*{MARK}", line)]


def _subsets(entry: dict, keep_together: tuple[str, ...] = ()):
    keys = [k for k in entry if k not in keep_together]
    for size in range(1, len(keys) + 1):
        for left in itertools.combinations(keys, size):
            yield {k: (v if k in left or (k in keep_together and "start" in left) else "") for k, v in entry.items()}


@pytest.mark.parametrize("template_id", TEMPLATES)
def test_no_stray_mark_whatever_is_left_out(template_id):
    jobs = [{**e, "bullets": ["Ran the release train."]} for e in _subsets(JOB, ("end",))]
    projects = [{**e, "bullets": ["Wrote the sync engine."]} for e in _subsets(PROJECT, ("end",))]
    content = {"education": list(_subsets(EDU)), "experience": jobs, "projects": projects}
    assert _stray(_lines(_html(content, template_id))) == []


BLANK = ["", "  ", "​", "<b></b>"]


@pytest.mark.parametrize("template_id", TEMPLATES)
@pytest.mark.parametrize("blank", BLANK)
def test_an_empty_entry_prints_nothing(template_id, blank):
    real = {"education": [EDU], "experience": [{**JOB, "bullets": ["Ran it."]}],
            "projects": [{**PROJECT, "bullets": ["Wrote it."]}], "languages": [{"name": "Hindi", "level": ""}]}
    empty_job = {**dict.fromkeys(JOB, blank), "start": "Jun 2019", "end": "Present", "bullets": [blank],
                 "projects": [{"name": blank, "bullets": [blank]}]}
    extra = {
        "education": [EDU, dict.fromkeys(EDU, blank)],
        "experience": [*real["experience"], empty_job],
        "projects": [*real["projects"], {"name": blank, "bullets": [blank], "start": "Jan 2020"}],
        "languages": [*real["languages"], {"name": blank, "level": "Native"}],
    }
    assert _html(extra, template_id) == _html(real, template_id)


@pytest.mark.parametrize("template_id", TEMPLATES)
def test_the_entries_left_keep_their_place(template_id):
    html = _html({
        "education": [dict.fromkeys(EDU, ""), EDU],
        "experience": [{"title": ""}, {**JOB, "projects": [{"name": ""}, {"name": "Hub", "bullets": ["Led it."]}]}],
        "projects": [{"name": ""}, PROJECT],
        "languages": [{"name": ""}, {"name": "Hindi"}],
    }, template_id)
    fields = dict(re.findall(r'data-field="([^"]+)"[^>]*>([^<]*)', html))
    assert fields["education.1.institution"] == "Delhi University"
    assert fields["experience.1.title"] == "Engineer"
    assert fields["experience.1.projects.1.name"] == "Hub"
    assert fields["projects.1.name"] == "Ledger"
    assert fields["languages.1.name"] == "Hindi"
    assert not [f for f in fields if re.match(r"(education|experience|projects|languages)\.0\.", f)]


@pytest.mark.parametrize("template_id", TEMPLATES)
def test_a_section_of_empty_entries_prints_no_heading(template_id):
    content = {"education": [dict.fromkeys(EDU, "")], "experience": [{"title": " ", "start": "Jun 2019"}],
               "projects": [{"name": ""}], "languages": [{"name": ""}], "skills": ["Python", "", " "]}
    assert _html(content, template_id) == _html({}, template_id)


def test_the_check_asks_for_nothing_an_empty_entry_does_not_print():
    empty = {"education": [dict.fromkeys(EDU, "")], "experience": [{"title": "", "start": "Jun 2019"}],
             "projects": [{"name": ""}], "languages": [{"name": ""}]}
    assert _sections_present(empty) == []
    assert _sections_present({"education": [EDU]}) == ["education"]
