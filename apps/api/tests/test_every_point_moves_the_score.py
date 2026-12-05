"""Every kept point moves the JD match score, and by its weight.

The review's score was coverage only: a JD item is matched or not, so a
second point for an item already matched moved it by nothing, and a point
aimed at what the job leans on could show the same change as a side
mention. The user's rule: a high-impact point must raise the score more
than a low-impact one, however small the difference, and removing any point
must lower it. ats.with_evidence is what keeps that true.
"""
import itertools

from app.services.ats import (
    AtsFix, apply_fixes, bullet_deltas, fix_deltas, review_score, score_content,
)
from app.services.tailoring import JDAnalysis, _with_bullet

JD = JDAnalysis(
    job_title="Data Engineer",
    exact_technical_tools=["Spark", "Airflow", "Excel"],
    methodologies_and_frameworks=[], domain_expertise_themes=[], seniority_indicators=[],
    ats_filter_phrases=[], nice_to_have_skills=["Tableau"],
    core_responsibilities=["build batch pipelines"],
    importance={"spark": "high", "airflow": "high", "excel": "low", "tableau": "low",
                "build batch pipelines": "high"},
)
ORIGINAL = {
    "contact": {"name": "D"}, "summary": "", "education": [], "skills": ["Python"],
    "experience": [{"title": "Analyst", "company": "X", "bullets": [
        "Wrote reports.", "Cleaned data.", "Fixed queries.", "Kept dashboards."]}],
}
ORIGINALS = {f"exp0_b{i}": b for i, b in enumerate(ORIGINAL["experience"][0]["bullets"])}
TAILORED = {
    "exp0_b0": "Built batch pipelines in Spark.",         # high: responsibility + Spark
    "exp0_b1": "Wrote Excel reports.",                    # low: Excel
    "exp0_b2": "Fixed Spark queries.",                    # Spark again: overlap
    "exp0_b3": "Kept Tableau dashboards.",                # low nice-to-have
}
RATIONALE = {
    "exp0_b0": {"responsibility": "build batch pipelines", "keywords": ["Spark"]},
    "exp0_b1": {"responsibility": "", "keywords": ["Excel"]},
    "exp0_b2": {"responsibility": "", "keywords": ["Spark"]},
    "exp0_b3": {"responsibility": "", "keywords": ["Tableau"]},
}
BEFORE = {k: "missing" for k in JD.importance}
AFTER = {k: "matched" for k in JD.importance}


def content(kept):
    out = ORIGINAL
    for bid in kept:
        out = _with_bullet(out, bid, TAILORED[bid])
    return out


def score(kept, fixes=()):
    fixes = list(fixes)
    return review_score(apply_fixes(content(kept), fixes), JD, BEFORE, AFTER, RATIONALE, list(kept), fixes)


def test_nothing_kept_is_plain_coverage():
    plain = score_content(ORIGINAL, JD, BEFORE).exact
    assert score([]) == round(plain, 1)


def test_a_high_impact_point_adds_more_than_a_low_impact_one():
    base = score([])
    assert score(["exp0_b0"]) - base > score(["exp0_b1"]) - base > 0


def test_the_same_holds_once_the_items_are_already_covered():
    """Overlap: Spark is matched by b0 already, so b2 closes nothing — it
    still adds, and less than a point that closes a gap."""
    with_b0 = score(["exp0_b0"])
    assert 0 < score(["exp0_b0", "exp0_b2"]) - with_b0 < score(["exp0_b0", "exp0_b1"]) - with_b0


def test_removing_any_kept_point_lowers_the_score_in_every_combination():
    ids = list(TAILORED)
    for n in range(1, len(ids) + 1):
        for kept in itertools.combinations(ids, n):
            full = score(kept)
            for bid in kept:
                rest = [b for b in kept if b != bid]
                assert score(rest) < full, (kept, bid)


def test_the_score_never_passes_100():
    assert score(list(TAILORED)) <= 100


def test_the_live_deltas_are_never_zero_and_say_what_each_point_is_worth():
    kept = ["exp0_b0"]
    d = bullet_deltas(content(kept), JD, BEFORE, AFTER, RATIONALE, kept, TAILORED, ORIGINALS, [])
    assert all(v > 0 for v in d.values()), d
    # b2 only adds evidence for Spark (already covered); b1 closes Excel.
    assert 0 < d["exp0_b2"] < d["exp0_b1"]
    assert d["exp0_b0"] == round(score(kept) - score([]), 1)


def _fix(fid, gap, importance):
    return AtsFix(id=fid, type="skill", text=gap, gap=gap, importance=importance, grounded=True)


def test_ai_points_follow_the_same_rule():
    airflow, tableau = _fix("a", "Airflow", "high"), _fix("t", "Tableau", "low")
    base = score([])
    assert score([], [airflow]) - base > score([], [tableau]) - base > 0
    d = fix_deltas(ORIGINAL, JD, BEFORE, [airflow, tableau], [], RATIONALE, [])
    assert d["a"] > d["t"] > 0
    # Accepted, each reports a non-zero cost of removing it.
    both = [airflow, tableau]
    d_on = fix_deltas(apply_fixes(ORIGINAL, both), JD, BEFORE, both, both, RATIONALE, [])
    assert d_on["a"] > d_on["t"] > 0


def test_each_point_names_its_jd_items_with_importance_and_weight():
    from app.services.ats import point_targets

    t = point_targets(JD, RATIONALE, list(TAILORED), [_fix("a", "Airflow", "high")])
    assert [(c["term"], c["importance"], c["weight"]) for c in t["exp0_b0"]] == [
        ("build batch pipelines", "high", 0.75), ("Spark", "high", 1.5)]
    assert [(c["term"], c["importance"]) for c in t["exp0_b3"]] == [("Tableau", "low")]
    assert [c["term"] for c in t["fix:a"]] == ["Airflow"]
    # What the score weighs a point by is what its chips add up to.
    from app.services.ats import point_weights
    w = point_weights(JD, RATIONALE, list(TAILORED), [])
    assert w["exp0_b0"] == sum(c["weight"] for c in t["exp0_b0"])
