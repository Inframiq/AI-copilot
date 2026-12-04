"""Skills offered in the tailoring review: four words at most, each word
capitalised, acronyms and product names in their own spelling (the user,
2026-12-05)."""
import pytest

from app.services.skill_display import suggested_skill, tidy_skill_name
from app.services.tailoring import offered_skills, skill_candidates


@pytest.mark.parametrize("raw, shown", [
    ("data analysis", "Data Analysis"),
    ("stakeholder management", "Stakeholder Management"),
    ("data analysis and reporting", "Data Analysis and Reporting"),
    ("PROJECT MANAGEMENT", "Project Management"),
    ("e-commerce", "E-commerce"),
    ("Kpi tracking", "KPI Tracking"),
    # Acronyms and product names keep their own spelling.
    ("sql server", "SQL Server"),
    ("aws", "AWS"),
    ("power bi", "Power BI"),
    ("javascript", "JavaScript"),
    ("rest apis", "REST APIs"),
    ("ios development", "iOS Development"),
    ("ci/cd pipelines", "CI/CD Pipelines"),
    ("b2b saas sales", "B2B SaaS Sales"),
    ("ms office", "MS Office"),
    ("SQL", "SQL"),
    ("JavaScript", "JavaScript"),
    ("node.js", "Node.js"),
    ("c++", "C++"),
])
def test_each_word_is_capitalised_and_known_names_keep_their_spelling(raw, shown):
    assert suggested_skill(raw) == shown


@pytest.mark.parametrize("raw", [
    "data analysis and reporting tools",          # "and" is a word
    "Cross Functional Team Leadership Skills",
])
def test_more_than_four_words_is_not_offered(raw):
    assert suggested_skill(raw) is None


def test_a_symbol_between_names_is_not_a_word():
    assert suggested_skill("SIEM Monitoring & Log Analysis") == "SIEM Monitoring & Log Analysis"


def test_the_first_word_is_capitalised_even_when_minor():
    assert tidy_skill_name("the art of selling") == "The Art of Selling"


def test_the_review_offers_the_tidy_names_and_drops_the_long_ones():
    names = skill_candidates(
        missing=["data analysis", "budget planning and forecasting processes", "aws"],
        plausible=["power bi", "Data Analysis"],
        existing=["SQL"],
    )
    assert names == ["Data Analysis", "AWS", "Power BI"]


def test_a_skill_already_on_the_resume_is_not_offered_in_other_casing():
    assert skill_candidates(missing=["sql", "excel"], plausible=[], existing=["SQL"]) == ["Excel"]


def test_the_suggested_list_is_tidied_too():
    assert offered_skills(["machine learning", "kafka streams and spark jobs at scale", "Machine Learning"]) == [
        "Machine Learning",
    ]
