"""A job read, sorted and shown in sections (the user, 2026-12-22: "show
different sections in jd analysis ... skills, keywords, certifications,
whatever the jd asks for, then the match score"), and scored fairly: "X, Y or
equivalent" is one ask, met by any one."""
import time

import pytest

from app.services.ats import score_content, term_weights
from app.services.jd_requirements import read_requirements, with_requirements
from app.services.job_sections import job_sections
from app.services.job_terms import plain_names, sorted_terms
from app.services.tailoring import JDAnalysis

POST = """Cyber Security Intern. 2+ years of experience. Good communication skills.
Tools: Nmap, Nessus. Certifications such as Security+, CEH, SC200 or equivalent."""
EMPTY = {
    "exact_technical_tools": [], "methodologies_and_frameworks": [], "ats_filter_phrases": [], "nice_to_have_skills": [],
    "domain_expertise_themes": [], "seniority_indicators": [], "core_responsibilities": [], "target_job_titles": [],
}
READING = {
    **EMPTY, "exact_technical_tools": ["Nmap", "Nessus"], "ats_filter_phrases": ["patch management", "operational gaps"],
    "nice_to_have_skills": ["SIEM", "Security+"], "certifications": ["CEH", "SC-200", "ISO 27001"],
    "education": ["B.Tech"], "core_responsibilities": ["scan the network"], "target_job_titles": ["Cyber Security Intern"],
}


def _resume(**extra):
    return {"skills": ["Nmap"], "experience": [
        {"title": "Analyst", "company": "Acme", "start": "Jan 2020", "end": "Jan 2024", "bullets": ["Ran patch management"]},
    ], **extra}


def test_sorting_puts_each_term_in_its_own_list_once_and_for_all():
    out = sorted_terms(READING, POST)
    assert out["certifications"] == ["Security+", "CEH", "SC-200"]
    assert out["nice_to_have_skills"] == ["SIEM"]
    assert out["methodologies_and_frameworks"] == ["ISO 27001"]
    assert out["ats_filter_phrases"] == ["patch management"]
    assert sorted_terms({**READING, **out}, POST) == out


@pytest.mark.parametrize("term", [
    "supply chain visibility", "centralized procurement", "practical nursing", "usability", "scalability", "audit findings",
    "process improvement", "operational efficiency", "business processes", "technical writing", "financial reports",
    "relevant cost analysis",
])
def test_a_real_subject_is_never_dropped(term):
    assert sorted_terms({**EMPTY, "ats_filter_phrases": [term]}, "x")["ats_filter_phrases"] == [term]


@pytest.mark.parametrize("term", [
    "practical usability", "centralised visibility", "suspicious activity", "security posture", "technical reports", "checklists",
])
def test_empty_wording_is(term):
    assert sorted_terms({**EMPTY, "ats_filter_phrases": [term]}, "x")["ats_filter_phrases"] == []


def test_a_tool_is_never_dropped_as_wording():
    assert sorted_terms({**EMPTY, "exact_technical_tools": ["Checklist"]}, "x")["exact_technical_tools"] == ["Checklist"]


@pytest.mark.parametrize("term,plain", [
    ("CERT-In requirements", "CERT-In"), ("product design experience", "product design"), ("knowledge of SQL", "SQL"),
    ("data pipeline concepts", "data pipeline"), ("experience with Kafka", "Kafka"),
    *((t, t) for t in (
        "Basic Life Support", "SOLID principles", "good clinical practice", "sound design", "product knowledge", "user experience",
        "digital customer experience", "business requirements", "requirements gathering", "Visual Basic", "design experience",
    )),
])
def test_a_term_is_named_as_the_subject_alone(term, plain):
    out = plain_names({**EMPTY, "nice_to_have_skills": [term], "importance": {term.lower(): "low"}})
    assert out["nice_to_have_skills"] == [plain]
    assert out["importance"][plain.lower()] == "low"


@pytest.mark.parametrize("post,any_one", [
    ("Certifications such as Security+, CEH or equivalent.", True),
    ("Security+, CEH preferred.", True),
    ("Security+/CEH", True),
    ("Certifications: Security+, CEH", True),
    ("Preferred certifications:\n- Security+\n- CEH", True),
    ("Security+ and CEH are mandatory.", False),
    ("Security+ is required.\nCEH is required.", False),
    ("", True),
])
def test_whether_any_one_certification_will_do(post, any_one):
    assert sorted_terms({**EMPTY, "certifications": ["Security+", "CEH"]}, post)["any_certification"] is any_one


def _score(certifications, held, any_one, tools=("Nmap", "Nessus")):
    jd = JDAnalysis(**{**EMPTY, "exact_technical_tools": list(tools)}, certifications=certifications, any_certification=any_one)
    return score_content(_resume(certifications=held), jd, {})


def test_any_one_of_them_meets_the_ask():
    five = ["Security+", "CEH", "SC-200", "SC-300", "eJPT"]
    one = _score(["eJPT"], ["eJPT"], True).ats_score
    assert _score(five, ["eJPT"], True).ats_score == one
    assert _score(five, ["eJPT"], False).ats_score < one
    # Holding none costs one ask, however many the post names.
    assert _score(five, [], True).ats_score == _score(["eJPT"], [], True).ats_score
    # And each is still listed as held or not.
    listed = _score(five, ["eJPT"], True)
    assert "eJPT" in listed.matched and "CEH" in listed.missing


def test_a_reading_stored_before_scores_as_it_did():
    jd = JDAnalysis(**{**EMPTY, "exact_technical_tools": ["Nmap", "Nessus"], "nice_to_have_skills": ["CEH"]})
    assert jd.certifications == []
    assert "CEH" in score_content(_resume(), jd, {}).missing


def test_the_sections_show_everything_asked_for_and_agree_with_the_score():
    jd = with_requirements(JDAnalysis(**READING), POST)
    sections = {s.key: s for s in job_sections(
        _resume(), jd, ["Nmap"], {"patch management": "partial", "ceh": "partial"}, "matched",
    )}
    assert list(sections) == [
        "title", "skills", "keywords", "preferred", "certifications", "experience", "soft_skills", "responsibilities",
    ]
    status = {i.name: i.status for s in sections.values() for i in s.items}
    assert status["Nmap"] == "matched" and status["Nessus"] == "missing" and status["patch management"] == "partial"
    # Nobody partly holds a certification.
    assert status["CEH"] == "missing" and sections["certifications"].any_one
    assert status["2+ years of experience"] == "matched"
    # Asked for, but not checked: no claim either way.
    assert status["B.Tech"] is None
    names = [i.name for s in sections.values() for i in s.items]
    assert len(names) == len(set(names))


def test_a_section_with_nothing_in_it_is_left_out():
    jd = with_requirements(JDAnalysis(**{**EMPTY, "exact_technical_tools": ["Nmap"]}), "Nmap")
    assert [s.key for s in job_sections(_resume(), jd, ["Nmap"], {}, "")] == ["skills"]


def test_a_masters_listed_beside_a_bachelors_is_not_required():
    assert read_requirements("B.Tech. / B.E./ Equivalent, BCA, MCA and M. Tech. / M.E").advanced_degree is None
    assert read_requirements("Must hold an M. Tech. in ECE. Know C.").advanced_degree == "master"
    assert read_requirements("We need vitamin C. Master's degree required.").advanced_degree == "master"


def test_a_crafted_post_sorts_quickly():
    start = time.perf_counter()
    for text in ("a " * 40000, "." * 60000, "knowledge of " * 5000, "CEH, " * 12000):
        sorted_terms({**READING, "ats_filter_phrases": [text[:3000]]}, text)
        plain_names({**EMPTY, "ats_filter_phrases": [text[:3000]]})
    assert time.perf_counter() - start < 3


def test_the_weights_count_alternatives_as_one_ask():
    names = ["Security+", "CEH"]
    one, each = (
        term_weights(JDAnalysis(**EMPTY, certifications=names, any_certification=any_one)) for any_one in (True, False)
    )
    assert sum(one.values()) == each["ceh"] == each["security+"]
