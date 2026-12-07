"""Runs the tailoring pipeline over a set of fixtures and scores the output.

Why this exists: every prompt in services/tailoring.py has been tuned by
judgement, with no way to tell whether an edit helped. The ATS score alone
can't answer that — it actively rewards two of the things the prompts spend
paragraphs forbidding (keyword stuffing, bullets going generic). This harness
pairs the score with the metrics in services/eval_metrics.py, which measure
those rules directly, and writes a JSON record per run so two prompt revisions
can be diffed.

Running it against the real provider costs real money (three chained model
calls per fixture, two on the premium tier), so it is a deliberate command,
never part of the test suite. The suite instead drives this module with a
fake provider to prove the wiring — see tests/test_evals.py.

    python -m evals.runner run --out evals/results/before.json
    # ...edit a prompt...
    python -m evals.runner run --out evals/results/after.json
    python -m evals.runner compare evals/results/before.json evals/results/after.json
"""
import argparse
import asyncio
import json
import logging
import pathlib
import re
from dataclasses import dataclass
from datetime import datetime, timezone

from app.core import usage
from app.services.eval_metrics import build_report, compare_reports
from app.services.ats import build_resume_text, score_content
from app.services.tailoring import (
    JDAnalysis, _agent1_parse_jd, _collect_all_bullets, _verify_semantic_presence,
    run_tailoring_pipeline,
)

logger = logging.getLogger("app")

FIXTURE_DIR = pathlib.Path(__file__).parent / "fixtures"
# Agent 1's parse of each fixture's JD, frozen to a file.
#
# ats_before is computed before Agent 3 runs, so an Agent 3 prompt edit cannot
# change it — yet across two real runs it swung ±4 points per fixture, because
# Agent 1 re-parsed each JD and returned a slightly different keyword set,
# moving the scoring denominator under everything. That noise floor is bigger
# than most real effects, which makes an A/B comparison meaningless.
#
# Production already handles this: routers/ai.py stores the Agent 1 parse on
# jd_row.parsed so the same JD always yields the same skill list. The harness
# has no DB, so it pins to disk. Delete a pin (or the directory) to re-parse —
# necessary after editing a fixture's JD or the Agent 1 prompt.
PIN_DIR = pathlib.Path(__file__).parent / "pinned_analyses"
_REQUIRED_FIELDS = ("name", "jd_text", "resume_content")


@dataclass
class Fixture:
    name: str
    description: str
    jd_text: str
    resume_content: dict
    # Listed skills no bullet's work honestly used: tailoring must leave
    # them out of the bullets (a negative control for skills_only_shown).
    skills_not_evidenced: "list[str] | None" = None


def load_fixtures(directory: "str | pathlib.Path" = FIXTURE_DIR) -> list[Fixture]:
    """Every *.json fixture in *directory*, name-sorted so two runs line up."""
    out: list[Fixture] = []
    for path in sorted(pathlib.Path(directory).glob("*.json")):
        data = json.loads(path.read_text())
        missing = [f for f in _REQUIRED_FIELDS if not data.get(f)]
        if missing:
            raise ValueError(f"fixture {path.name} is missing: {', '.join(missing)}")
        out.append(Fixture(
            name=data["name"],
            description=data.get("description", ""),
            jd_text=data["jd_text"],
            resume_content=data["resume_content"],
            skills_not_evidenced=data.get("skills_not_evidenced") or [],
        ))
    return out


def pinned_analysis_path(fixture: Fixture, pin_dir: "str | pathlib.Path") -> pathlib.Path:
    safe = re.sub(r"[^A-Za-z0-9_.-]", "_", fixture.name)
    return pathlib.Path(pin_dir) / f"{safe}.analysis.json"


def load_pinned_analysis(
    fixture: Fixture, pin_dir: "str | pathlib.Path"
) -> "tuple[JDAnalysis, dict[str, str]] | None":
    """The pinned (JD analysis, semantic verdicts) pair, or None if unpinned.

    Both halves matter. Agent 1's parse fixes WHICH phrases are scored; the
    semantic verdicts fix which of them count as present on the original
    resume. Pinning only the first still left ats_before moving up to 10
    points between runs.
    """
    path = pinned_analysis_path(fixture, pin_dir)
    if not path.exists():
        return None
    try:
        data = json.loads(path.read_text())
        # Pins written before verdicts were included carry the analysis at the
        # top level; treat those as "no verdicts" rather than failing the run.
        verdicts = data.pop("semantic_verdicts", None) or {}
        return JDAnalysis(**data), verdicts
    except Exception:
        logger.warning("pinned analysis %s is unreadable — re-parsing", path, exc_info=True)
        return None


def save_pinned_analysis(
    fixture: Fixture,
    analysis: JDAnalysis,
    pin_dir: "str | pathlib.Path",
    semantic_verdicts: "dict[str, str] | None" = None,
) -> None:
    path = pinned_analysis_path(fixture, pin_dir)
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = analysis.model_dump()
    payload["semantic_verdicts"] = semantic_verdicts or {}
    path.write_text(json.dumps(payload, indent=2))


_STOP = set("""a an the and or of to in on for with by at from into over across per via as
its their our my this that these those was were is are be been using used all each
every both more most other new""".split())


def repeated_phrases(bullets: list[str], threshold: int = 3) -> list[str]:
    """Two-word phrases used in *threshold*+ bullets — the same check the
    review screen runs (apps/web/lib/wording-checks.ts), so a prompt edit's
    effect on repetition shows up here."""
    counts: dict[str, int] = {}
    for text in bullets:
        ws = [w.rstrip(".,/'-") for w in re.findall(r"[a-z][a-z'+#./-]*", text.lower())]
        seen = {
            f"{ws[i]} {ws[i + 1]}" for i in range(1, len(ws) - 1)
            if ws[i] not in _STOP and ws[i + 1] not in _STOP and len(ws[i]) > 2 and len(ws[i + 1]) > 2
        }
        for p in seen:
            counts[p] = counts.get(p, 0) + 1
    return sorted(p for p, n in counts.items() if n >= threshold)


def token_totals(calls: list[dict]) -> dict:
    """Summed token counts for one fixture's pipeline calls."""
    out = {f"tokens_{k}": sum(c.get(f"{k}_tokens", 0) for c in calls)
           for k in ("input", "output", "reasoning", "total")}
    # Per agent, summed: a split or retried call appears more than once.
    per_call: dict[str, int] = {}
    for c in calls:
        per_call[c["call_name"]] = per_call.get(c["call_name"], 0) + c.get("total_tokens", 0)
    out["token_calls"] = per_call
    return out


async def evaluate_fixture(
    fixture: Fixture,
    provider,
    humanize_level: int = 50,
    pin_dir: "str | pathlib.Path | None" = None,
) -> dict:
    """One fixture through the pipeline, scored. Never raises: a fixture that
    blows up is recorded with its error so one bad case doesn't discard the
    rest of a run that has already been paid for."""
    try:
        cached, verdicts = None, None
        if pin_dir is not None:
            pinned = load_pinned_analysis(fixture, pin_dir)
            if pinned is None:
                cached = await _agent1_parse_jd(fixture.jd_text, provider)
                # Reproduce exactly the verification the pipeline would do on
                # the untouched resume, then freeze it, so every later run
                # starts from the same "before" picture.
                resume_text, _ = build_resume_text(fixture.resume_content)
                probe = score_content(fixture.resume_content, cached, {})
                to_verify = list(probe.missing) + [
                    r.strip() for r in (cached.core_responsibilities or []) if r and r.strip()
                ]
                verdicts = (
                    await _verify_semantic_presence(to_verify, resume_text, provider)
                    if to_verify else {}
                )
                save_pinned_analysis(fixture, cached, pin_dir, verdicts)
            else:
                cached, verdicts = pinned
        # Token cost of the tailoring run itself (the one-off pinning calls
        # above are excluded): prompt edits trade quality against spend, so a
        # run records both. Same sink the routers persist from.
        sink_token = usage._sink.set([])
        try:
            result = await run_tailoring_pipeline(
                fixture.resume_content, fixture.jd_text, humanize_level, provider, db=None,
                cached_jd_analysis=cached,
                cached_semantic_verdicts=verdicts,
            )
            calls = usage._sink.get() or []
        finally:
            usage._sink.reset(sink_token)
    except Exception as exc:  # noqa: BLE001 - recorded, not swallowed
        logger.warning("eval fixture %s failed", fixture.name, exc_info=True)
        return {"name": fixture.name, "description": fixture.description, "error": str(exc)}

    original_bullets = _collect_all_bullets(fixture.resume_content)
    tailored_bullets = _collect_all_bullets(result.tailored_content)

    report = build_report(
        original_bullets=original_bullets,
        tailored_bullets=tailored_bullets,
        # matched + missing is exactly the JD's required and nice-to-have
        # phrase set, which is what the concentration rule is about.
        jd_keywords=list(result.matched_skills) + list(result.missing_skills),
        ats_before=result.ats_score_before,
        ats_after=result.ats_score,
        reverted_bullets=result.reverted_bullets,
    )
    report.update(token_totals(calls))
    # Checker-style signals the ATS score does not see.
    report["quantify_questions"] = len(result.quantify_prompts)
    report["repeated_phrase_count"] = len(repeated_phrases(tailored_bullets))
    report["repeated_phrases"] = repeated_phrases(tailored_bullets)
    report["questions"] = result.quantify_prompts
    report["name"] = fixture.name
    report["description"] = fixture.description
    # The numbers can't tell you a rewrite reads badly. Keep the text so a
    # human can skim what actually changed.
    report["bullets"] = [
        {"original": o, "tailored": t}
        for o, t in zip(original_bullets, tailored_bullets)
    ]
    report["reverted"] = result.reverted_bullets
    report.update(skills_only_metrics(fixture, result))
    report.update(placement_metrics(original_bullets, tailored_bullets, result))
    return report


def placement_metrics(original_bullets: list[str], tailored_bullets: list[str], result) -> dict:
    """The user's tailoring brief (2026-12-07), measured.

    repeat_injections: a JD term written into a bullet that did not have it
    while another of the candidate's bullets already showed it - the brief's
    "if a keyword already exists naturally... do not insert it again". 0 is
    the goal.
    new_term_spread: JD terms the résumé's bullets lacked that now sit in
    more than one bullet. 0 is the goal: one natural home is enough.
    new_points: the points written from nothing ("Written by AI"), with the
    role each was placed under, for a human to read for context and sense.
    """
    from app.services.ats import _exact_pattern

    if result.jd_analysis is None:
        return {}
    from app.services.ats import _scored_terms

    terms = _scored_terms(result.jd_analysis)
    pats = {t: _exact_pattern(t) for t in terms}
    def has(text: str, t: str) -> bool:
        return bool(pats[t].search(text or ""))
    repeats: list[str] = []
    for i, (o, t) in enumerate(zip(original_bullets, tailored_bullets)):
        for term in terms:
            if has(t, term) and not has(o, term) and any(
                has(other, term) for j, other in enumerate(original_bullets) if j != i
            ):
                repeats.append(f"{term} -> {t[:70]}")
    spread = [
        term for term in terms
        if not any(has(o, term) for o in original_bullets)
        and sum(1 for t in tailored_bullets if has(t, term)) > 1
    ]
    points = [
        {"gap": f.gap, "text": f.text, "experience_index": f.experience_index}
        for f in result.ats_fixes if f.type == "bullet"
    ]
    return {
        "repeat_injections": len(repeats), "repeat_injection_terms": repeats,
        "new_term_spread": len(spread), "new_term_spread_terms": spread,
        "new_points": len(points), "new_point_texts": points,
    }


def skills_only_metrics(fixture: Fixture, result) -> dict:
    """The ATS reference's rule 3 — each important skill in Skills AND in a
    bullet that shows it in use. skills_only_shown is the share of JD terms
    the résumé listed only under Skills that a bullet shows after tailoring
    (absent when there were none); forced_skills counts listed skills the
    fixture says no bullet honestly evidences that still landed in one."""
    from app.services.ats import _exact_pattern
    from app.services.ats_check import jd_hard_terms, skills_only_terms

    if result.jd_analysis is None:
        return {}
    terms = skills_only_terms(fixture.resume_content, jd_hard_terms(result.jd_analysis))
    left = set(skills_only_terms(result.tailored_content, terms))
    shown = [t for t in terms if t not in left]
    out: dict = {"skills_only_terms": terms, "skills_only_shown_terms": shown}
    if terms:
        out["skills_only_shown"] = round(len(shown) / len(terms), 4)
    bullets = " | ".join(_collect_all_bullets(result.tailored_content))
    forced = [t for t in fixture.skills_not_evidenced or [] if _exact_pattern(t).search(bullets)]
    out["forced_skills_terms"] = forced
    out["forced_skills"] = len(forced)
    return out


# Keys that are per-fixture context, not metrics to average.
_NON_METRIC_KEYS = {
    "name", "description", "bullets", "reverted", "error", "keyword_overuse", "token_calls",
    "repeated_phrases", "questions", "skills_only_terms", "skills_only_shown_terms", "forced_skills_terms",
    "repeat_injection_terms", "new_term_spread_terms", "new_point_texts",
}


def aggregate(reports: list[dict]) -> dict:
    """Mean of each numeric metric across the fixtures that ran clean."""
    ok = [r for r in reports if not r.get("error")]
    out: dict = {"fixtures_ok": len(ok), "fixtures_failed": len(reports) - len(ok)}
    if not ok:
        return out
    for key in sorted({k for r in ok for k in r} - _NON_METRIC_KEYS):
        values = [r[key] for r in ok if isinstance(r.get(key), (int, float))
                  and not isinstance(r.get(key), bool)]
        if values:
            out[key] = round(sum(values) / len(values), 4)
    return out


async def run_all(
    fixtures: list[Fixture],
    provider,
    humanize_level: int = 50,
    pin_dir: "str | pathlib.Path | None" = None,
) -> dict:
    reports = [await evaluate_fixture(f, provider, humanize_level, pin_dir) for f in fixtures]
    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "aggregate": aggregate(reports),
        "fixtures": reports,
    }


def _cmd_run(args) -> int:
    from app.services.ai_engine.factory import get_ai_provider

    fixtures = load_fixtures(args.fixtures)
    if not fixtures:
        print(f"No fixtures found in {args.fixtures}")
        return 1
    print(f"Running {len(fixtures)} fixture(s) against the live provider — this costs money.")
    pin_dir = None if args.no_pin else args.pin_dir
    out = asyncio.run(run_all(fixtures, get_ai_provider(), args.humanize, pin_dir))

    path = pathlib.Path(args.out)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(out, indent=2))
    print(f"\nWrote {path}")
    for row in out["fixtures"]:
        if row.get("error"):
            print(f"  {row['name']:<28} ERROR: {row['error']}")
        else:
            print(
                f"  {row['name']:<28} ats {row['ats_before']:>3} -> {row['ats_after']:>3}"
                f"  spec {row['specificity_retention']:.2f}"
                f"  verbs {row['verb_diversity']:.2f}"
                f"  reverts {row['revert_rate']:.2f}"
                f"  skills-only shown {row.get('skills_only_shown', '-')} forced {row.get('forced_skills', 0)}"
                f"  tokens in/out {row.get('tokens_input', 0)}/{row.get('tokens_output', 0)}"
            )
    print("\naggregate:", json.dumps(out["aggregate"], indent=2))
    return 0


def _cmd_compare(args) -> int:
    before = json.loads(pathlib.Path(args.before).read_text())
    after = json.loads(pathlib.Path(args.after).read_text())
    diff = compare_reports(before["aggregate"], after["aggregate"])
    if not diff:
        print("No metric moved.")
        return 0
    print(f"{'metric':<26} {'before':>10} {'after':>10} {'delta':>10}")
    for key, row in diff.items():
        delta = row.get("delta")
        print(f"{key:<26} {str(row['before']):>10} {str(row['after']):>10} "
              f"{('+' if isinstance(delta, (int, float)) and delta > 0 else '') + str(delta):>10}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)

    run = sub.add_parser("run", help="run every fixture against the live provider (costs money)")
    run.add_argument("--fixtures", default=str(FIXTURE_DIR))
    run.add_argument("--out", default=str(pathlib.Path(__file__).parent / "results" / "latest.json"))
    run.add_argument("--humanize", type=int, default=50)
    run.add_argument("--pin-dir", default=str(PIN_DIR),
                     help="where Agent 1's per-fixture JD parse is frozen (see PIN_DIR)")
    run.add_argument("--no-pin", action="store_true",
                     help="re-parse every JD instead of reusing the pin — reintroduces "
                          "run-to-run score noise; use after changing a JD or the Agent 1 prompt")
    run.set_defaults(func=_cmd_run)

    cmp_ = sub.add_parser("compare", help="diff two result files (offline, free)")
    cmp_.add_argument("before")
    cmp_.add_argument("after")
    cmp_.set_defaults(func=_cmd_compare)

    args = parser.parse_args()
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
