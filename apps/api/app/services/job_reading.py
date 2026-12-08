"""One reading of each job post (the user's rule, 2026-12-08).

Agent 1's parse of a post, and the semantic verdicts measured against it,
are cached on the job (JobDescription.parsed): the plain reading under
"agent1"/"semantic", a reading made with a company's research under
"by_company"[company key].

A job used to carry both, picked per request: the job page analyzed without
a company, the Studio with whatever was in the box. The two readings are
different term lists (14 of 30 terms shared on one job), so the same résumé
showed 50 on the job page and 57 in tailoring, and a review scored against
the wrong one opened at 31.6 for a résumé that started at 61.

So the company belongs to the job: every analysis, tailor and display of a
job uses the reading for the job's own saved company, or the plain reading
when it has none. A company typed for a run is saved onto the job first.
"""
from __future__ import annotations


def company_slot(company_name: str | None) -> str | None:
    from app.services.tailoring import company_key

    return company_key(company_name) if company_name and company_name.strip() else None


def job_company(requested: str | None, saved: str | None) -> str | None:
    """The company a run on this job reads the post with: the one typed for
    the run, else the job's saved one, else none."""
    typed = (requested or "").strip()
    if typed:
        return typed[:200]
    kept = (saved or "").strip()
    return kept or None


def reading(parsed: dict | None, company_name: str | None) -> tuple[dict | None, dict | None]:
    """(agent1, semantic) cached for this job read with *company_name*, or
    (None, None). Exact: a model-running caller that finds nothing reads the
    post afresh with that company, as before."""
    parsed = parsed or {}
    slot = company_slot(company_name)
    if slot is None:
        return parsed.get("agent1"), parsed.get("semantic")
    entry = (parsed.get("by_company") or {}).get(slot) or {}
    return entry.get("agent1"), entry.get("semantic")


def shown_reading(parsed: dict | None, company_name: str | None) -> dict | None:
    """The job's Agent 1 parse for display and model-free checks: its
    company's reading, else the plain one until that company's analysis has
    run (never nothing, while a parse exists)."""
    agent1, _ = reading(parsed, company_name)
    return agent1 or (parsed or {}).get("agent1")
