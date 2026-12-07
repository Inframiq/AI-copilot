"""Repeated opening verbs inside one job are varied; across jobs they stay."""

from app.services.opening_verbs import ALTERNATIVES, opener, vary_entry
from app.services.resume_spec import BANNED_GENERIC_PHRASES
from app.services.tailoring import (
    BulletMapping, JDAnalysis, MappingPlan, RewrittenBullet, WriterOutput,
    _index_bullets, _vary_opening_verbs,
)


def test_second_and_third_repeat_in_one_entry_are_varied():
    out = vary_entry([
        ("Built the order API in Python", True),
        ("Built CI/CD pipelines for releases", True),
        ("Built dashboards for the ops team", True),
    ])
    assert out[0] == "Built the order API in Python"
    openers = [opener(t) for t in out]
    assert len(set(openers)) == 3
    assert out[1].endswith(" CI/CD pipelines for releases")
    assert out[2].endswith(" dashboards for the ops team")


def test_untouched_points_keep_their_verb_and_the_rewrite_moves():
    out = vary_entry([
        ("Built the order API", True),
        ("Built the billing service", False),  # the user's own, unchanged
    ])
    assert out[1] == "Built the billing service"
    assert opener(out[0]) != "built"


def test_no_repeat_no_change():
    pts = [("Built the API", True), ("Led a team of 4", True), ("Cut costs 20%", True)]
    assert vary_entry(pts) == [t for t, _ in pts]


def test_unknown_verb_or_phrasal_verb_is_left_alone():
    pts = [("Owned the roadmap", True), ("Owned the backlog", True)]
    assert vary_entry(pts) == [t for t, _ in pts]
    pts = [("Built out the data team", True), ("Built out the platform", True)]
    assert vary_entry([pts[0], pts[1]])[1] == "Built out the platform"


def test_swap_refused_when_it_loses_a_job_term():
    out = vary_entry(
        [("Designed the schema", True), ("Designed APIs", True)],
        keeps_terms=lambda old, new: False,
    )
    assert out == ["Designed the schema", "Designed APIs"]


def test_a_swap_never_creates_a_new_repeat():
    out = vary_entry([
        ("Built the API", True),
        ("Developed the app", True),
        ("Built the admin tool", True),
    ])
    assert len({opener(t) for t in out}) == 3


def test_alternatives_are_not_banned_and_not_self():
    banned = {p.lower() for p in BANNED_GENERIC_PHRASES}
    for verb, alts in ALTERNATIVES.items():
        for alt in alts:
            assert alt.lower() not in banned
            assert alt.split()[0].lower() != verb
            assert "—" not in alt


def _jd(**kw) -> JDAnalysis:
    base = dict(
        exact_technical_tools=[], methodologies_and_frameworks=[], domain_expertise_themes=[],
        seniority_indicators=[], ats_filter_phrases=[],
    )
    base.update(kw)
    return JDAnalysis(**base)


def _resume() -> dict:
    return {
        "experience": [
            {"title": "Engineer", "bullets": [
                "Made the order API", "Made release scripts", "Made dashboards",
            ], "projects": [{"name": "Portal", "bullets": ["Made the portal"]}]},
            {"title": "Intern", "bullets": ["Made a tool"]},
        ],
    }


def _writer(texts: dict[str, str]) -> WriterOutput:
    return WriterOutput(
        rewritten_bullets=[RewrittenBullet(bullet_id=k, rewritten_text=v) for k, v in texts.items()],
        updated_skills=[],
    )


def test_pipeline_varies_within_a_job_and_its_projects_not_across_jobs():
    indexed, _ = _index_bullets(_resume())
    writer = _writer({
        "exp0_b0": "Built the order API",
        "exp0_b1": "Built release scripts",
        "exp0_b2": "Built dashboards",
        "exp0_p0_b0": "Built the portal",
        "exp1_b0": "Built a tool",
    })
    out = {rb.bullet_id: rb.rewritten_text for rb in _vary_opening_verbs(indexed, writer).rewritten_bullets}
    job0 = [out[k] for k in ("exp0_b0", "exp0_b1", "exp0_b2", "exp0_p0_b0")]
    assert job0[0] == "Built the order API"
    assert len({opener(t) for t in job0}) == 4
    assert out["exp1_b0"] == "Built a tool"  # another job: a repeat is fine


def test_pipeline_leaves_skipped_points_alone():
    indexed, _ = _index_bullets(_resume())
    plan = MappingPlan(mapping_plan=[
        BulletMapping(original_bullet_id="exp0_b1", original_text="Made release scripts",
                      transformation="SKIP", target_jd_keywords_to_inject=[],
                      preserved_metrics=[], strategic_instruction=""),
    ], plausible_skills_to_add=[])
    writer = _writer({"exp0_b0": "Built the order API", "exp0_b1": "Built release scripts"})
    out = {rb.bullet_id: rb.rewritten_text for rb in _vary_opening_verbs(indexed, writer, plan).rewritten_bullets}
    assert out == {"exp0_b0": "Built the order API", "exp0_b1": "Built release scripts"}


def test_pipeline_keeps_a_verb_the_job_asks_for():
    indexed, _ = _index_bullets(_resume())
    # A job term the scorer matches in the opening verb: swapping it away
    # would lower the score, so the repeat stays.
    # (Built unvalidated: the JD parser's filter drops verb-led terms.)
    jd = JDAnalysis.model_construct(
        exact_technical_tools=["designed"], methodologies_and_frameworks=[],
        ats_filter_phrases=[], nice_to_have_skills=[],
    )
    writer = _writer({"exp0_b0": "Designed the order API", "exp0_b1": "Designed APIs for partners"})
    out = {rb.bullet_id: rb.rewritten_text for rb in _vary_opening_verbs(indexed, writer, None, jd).rewritten_bullets}
    assert out["exp0_b1"] == "Designed APIs for partners"
