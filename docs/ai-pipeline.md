# AI Agent Pipeline — Prompts, Model Config, and Known Limitations

Reference doc for every LLM call this app makes. Written after auditing
`apps/api/app/services/tailoring.py`, `apps/api/app/routers/ai.py`, and
`apps/api/app/services/ai_engine/*` against this repo's actual `.env`
configuration (not just the code's hardcoded defaults).

## Models (2026-12-17)

Every call runs on **`gpt-6.1-terra`** ($1 / $5 per 1M input / output
tokens), the user's choice on 2026-12-17 to try its cost and quality, with
credit prices unchanged. The models are the defaults in
`apps/api/app/core/config.py`; no deploy environment sets them. To go back,
set all four to `gpt-6-luna` ($0.10 / $0.50), used from 2026-12-09.

```
openai_model_light    = gpt-6.1-terra   # "fast" and "pro" tiers
openai_model_main     = gpt-6.1-terra   # "premium" tier
openai_model_standard = gpt-6.1-terra   # "standard" tier
openai_model_research = gpt-6.1-terra   # company research with web search
```

Each can be overridden with `OPENAI_MODEL_LIGHT`, `OPENAI_MODEL_MAIN`,
`OPENAI_MODEL_STANDARD` or `OPENAI_MODEL_RESEARCH`; leave them unset unless
an override is deliberate. Every model used must be listed in
`ai_budget._PRICES_PER_MILLION` (a test checks), and a model change means
re-timing a tailor, running `evals.runner` and `evals.prep_runner`, and
repricing `CREDIT_COSTS` in `app/core/credits.py`.

Measured on 2026-12-17, one tailor of a 21-point résumé with a fresh JD read:
`gpt-6.1-terra` $0.079-0.084 and 98-125s, `gpt-6-luna` $0.008 and 83s.

Measured on 2026-12-09, one tailor of the 23-point `long_backend` résumé
with a fresh JD read:

| Models | Cost | Time | Eval notes (vs gpt-6.2-sol) |
|---|---|---|---|
| gpt-6-luna, every step | $0.0096 | 46s | specificity 1.0, word growth 1.20, 4% of rewrites reverted |
| gpt-4.1-mini + gpt-4o-mini | $0.018 | 51s | specificity 0.96, word growth 1.45, 21% reverted |
| gpt-6.2-sol (main) + gpt-6-luna | ~$0.19 | 79-87s | baseline: 1.0, 1.19, 0% |
| gpt-5.6-sol (main) + gpt-5.6-luna | $0.54 | 77s | not run |

The tiers stay separate so one step can move to another model on its own
later.

### History

- Until 2026-12-07 the settings were `OPENAI_MODEL_FAST` /
  `OPENAI_MODEL_PREMIUM`. The code defaulted to `gpt-5.6-luna` /
  `gpt-5.6-sol`, but deploy environments set them to `gpt-4o-mini` /
  `gpt-4.1-mini` (copied from an old `.env.example`), so production ran those
  ("fast" and "pro" on the fast model, "premium" on the premium one).
  Sections below dated before 2026-12-07 describe that setup.
- 2026-12-07 (58bbb90): the settings were renamed so the old variables are
  ignored; `gpt-6.2-sol` for analysis, tailoring and interview prep,
  `gpt-6-luna` for reading uploads. JD analysis, the semantic check, the gap
  filler, number questions and point rewrites moved to the "premium" tier.
- 2026-12-09: `gpt-6-luna` for everything, credits back to their earlier
  prices (tailor 10, analyze 1, interview questions 5, follow-up 3). The old
  variables were deleted from Render.

OpenAI is the only provider. `apps/api/app/services/ai_engine/factory.py`
returns `OpenAIProvider` (`apps/api/app/services/ai_engine/openai_provider.py`)
for **every** agent call in the app. A Gemini provider existed until
2026-09-19 and was removed; the history below still mentions it.

### Cost bounds (2026-10-12)

`app/core/ai_budget.py`, enforced inside `OpenAIProvider` before every call:

- Job-description text in a prompt is trimmed to 12,000 characters at a
  paragraph break (`jd_for_model`) — above every real JD so far (max 9,165).
- A single call whose system + user text is over 60,000 characters is
  refused before it's sent (`AIInputTooLargeError` → 422 to the user).
- A site-wide ceiling pauses AI for the rest of the UTC day once that day's
  spend, priced from `ai_usage_events`, reaches `AI_DAILY_SPEND_LIMIT_USD`
  (`AIPausedError` → 503). Prices live in `_PRICES_PER_MILLION`; a model
  not listed there is priced as expensive, so add any new model to it.

Every charged endpoint refunds when its model call raises, so neither error
costs the user credits.

### Confirmed bug (2026-08-13): 4096 output tokens is too low, and it was silently killing entire tailoring runs

`GeminiProvider` deliberately sets `max_output_tokens=16384`
(`gemini_provider.py:20`), with a comment explaining Agent 3 (the bullet
rewriter) can legitimately need 8k–16k output tokens to rewrite a full
resume's worth of bullets. `OpenAIProvider` under this `.env` was capped at
**4096**. This was flagged below as a theoretical risk; it turned out to be
an active one. Reproduced directly against a real user's resume/JD: the
Prep Questions call's structured-output JSON was cut off mid-string by the
token cap (`gpt-5.6-luna` is a reasoning model — reasoning tokens share the
same `max_output_tokens` budget as the visible output, so the visible JSON
can run out of budget before it's complete), and the resulting
`pydantic.ValidationError` (`Invalid JSON: EOF while parsing a string`)
propagated out of `run_tailoring_pipeline`'s `asyncio.gather(...)` call and
discarded an already-successful Agent 3 bullet rewrite along with it —
every "Tailor Resume" click for that user was failing outright, not just
losing prep questions.

Fixed in two parts:
1. **`.env`**: `OPENAI_MAX_OUTPUT_TOKENS` raised to `16384` (matching
   Gemini's proven-safe cap) locally. This is a per-environment variable —
   the production value on Render must be updated separately; it is not
   controlled by this repo.
2. **Code (`tailoring.py`, `run_tailoring_pipeline`)**: the Agent 3 / Prep
   Questions `asyncio.gather` now uses `return_exceptions=True`. Agent 3
   failing is still fatal (re-raised — there's no tailored resume without
   it). Prep Questions failing is now non-fatal: it's logged and the
   pipeline returns with an empty `prep_questions` list instead of
   discarding a successful bullet rewrite. This is defense-in-depth on top
   of the token-cap fix, not a replacement for it — Agent 3 itself has no
   equivalent fallback (per rule 5 below, a partial rewrite is unacceptable,
   so raising the cap is the only real fix for Agent 3's exposure).

### Per-call output-token ceilings (2026-08-17)

`OpenAIProvider.complete()` / `complete_structured()` now accept an optional
`max_output_tokens` override per call (falling back to the provider's
`OPENAI_MAX_OUTPUT_TOKENS` default, 16384, when omitted) plus a `call_name`
label used only for logging. Every call site in `tailoring.py` and
`routers/ai.py` now passes both, replacing the single blanket 16384-token
ceiling every call used before.

The reasoning: `max_output_tokens` isn't a direct cost lever by itself —
billing is by tokens actually generated, not the ceiling — but the models
used (`gpt-5.6-luna` then, `gpt-6-luna` now) are reasoning models whose **invisible reasoning tokens share the same
output budget and are billed the same as visible output**. A call with a
small, fixed-shape output (a handful of keyword lists, 2-3 interview
questions, one rewritten bullet) gets no quality benefit from a 16384-token
ceiling, and a needlessly high ceiling only gives the model more room to
reason longer than the task needs. Agent 2 and Agent 3 are the exception —
their output is one JSON entry per resume bullet, so it genuinely scales
with resume size, and both keep the full 16384 ceiling (matching
`GeminiProvider`'s original Agent 3 reasoning). See the constants and
comment at the top of `tailoring.py` (`_MAX_TOKENS_*`) for the exact value
per call site. Every value keeps a wide safety margin over its realistic max
output specifically so this doesn't reintroduce the 4096-was-too-low
truncation bug above — this is a headroom trim, not a re-run of that mistake.

### Token-usage telemetry now exists

`OpenAIProvider` and `GeminiProvider` both capture `response.usage` /
`response.usage_metadata` after every call and log it at INFO level under
the `"app"` logger as `ai_usage call=<call_name> tier=<model_tier>
model=<model> input_tokens=... output_tokens=... reasoning_tokens=...
total_tokens=...` (Gemini's line omits `reasoning_tokens`, which OpenAI's
Responses API doesn't expose either unless the model actually used
reasoning tokens — logged as `None` when absent). This is the way to verify,
from real production data rather than the char-count estimates below,
whether the new per-call ceilings above are sized correctly — grep server
logs for `ai_usage call=agent2_semantic_map` etc. to see real per-call-site
consumption. Any token-count figures quoted below are still **estimates
from fixed system-prompt sizes** (measured directly, ~4 chars/token
heuristic), not observed data.

### Cost-reduction pass (2026-09-03): premium Agent 3, lazy prep questions, usage ledger + tailor quota

Driven by unit-economics for a paid plan (target: ~$0.02–0.04 per tailored
résumé). Four changes:

1. **`_agent3_write` moved from `"pro"` → `"premium"`.** With
   `OPENAI_MODEL_FAST` set to a small model, Agent 3 (fact-locked rewrite of
   every bullet in one call) is the call most prone to dropped bullets /
   fabricated metrics / truncated JSON. It now shares the premium model with
   Agent 2. Every other pipeline call still requests `"fast"`/`"pro"` and
   lands on the fast model.
2. **Prep questions are lazy.** `run_tailoring_pipeline` no longer calls
   `get_or_generate_prep_questions` (that was ~15–20% of a run's tokens and
   most tailors are never followed by interview prep). `GET
   /ai/sessions/{id}/questions` now generates + persists them on first view;
   subsequent reads are a plain query. `run_tailoring_pipeline`'s `db` param
   is now unused (kept for signature stability).
3. **`ai_usage_events` ledger.** `app/core/usage.py` provides
   `record_ai_usage(user_id, action)` — an async context manager that
   collects every `record_call(...)` the providers emit and writes one
   `ai_usage_events` row per LLM call (its own session; never raises into the
   caller). Wrapped around the tailor background task, `/ai/analyze`,
   `/ai/rewrite-bullet`, and the lazy prep-questions path. `cover_letter` /
   `parse_resume` / `create_jd` are not wrapped yet (one-line each).
4. **Credit metering** (`app/core/credits.py`, table `subscriptions`, migration
   017) — replaces the interim `TAILOR_MONTHLY_LIMIT` count check.
   `spend_credits(db, user_id, "tailor")` at the top of `POST /ai/tailor`
   resolves (lazily creates) the user's `subscriptions` row, deducts
   `CREDIT_COSTS["tailor"]` (10), or returns **402**. Free plan =
   `PLAN_CREDITS["free"]` (25 since 2026-12-18, 50 before), a one-time grant that never
   refills (`current_period_end` NULL); paid plans refill every 30 days once
   billing sets that column. Since 2026-10-09 every action that calls a
   model is priced and enforced: `tailor` 10, `generate_resume` 3,
   `cover_letter` 3, `prep_questions` 2, `rewrite_bullet` 1,
   `restructure_notes` 1, `analyze` 1, `parse_resume` 1. `analyze` and
   `prep_questions` can be served without a model (cached analysis, an
   existing question set), so they use `require_credits` up front and
   `charge_credits` only once a model actually ran (`record_ai_usage` yields
   the calls it saw). `GET /me/subscription` returns the balance + cost table. Payment-provider
   integration (Razorpay webhook → set plan/refill) is deferred until GST.

### Content-quality prompt upgrade (2026-08-17): responsibility-alignment, not just keyword injection

Three rounds of research (ATS mechanics, keyword-vs-responsibility alignment,
and higher-leverage LLM-quality techniques) drove a set of prompt/schema
changes aimed at two confirmed problems: (1) `pdf.py`'s keyword highlighter
had no word-boundary anchoring (`Java` falsely bolded inside `JavaScript`,
`React` truncated inside `ReactJS`) — fixed by porting `ats.py`'s
`_exact_pattern` alphanumeric-lookaround approach into
`_highlight_keywords`; and (2) tailored bullets read as keyword-stuffed
rather than genuinely tied to what the JD's role actually does.

**Reasoning-first structured output** (`BulletMapping` and `RewrittenBullet`
in `tailoring.py`): both models now declare a `reasoning: str = ""` field
*first*, before any other field. The Responses API generates structured
fields in schema-declaration order, so this forces Agent 2 to reason about
which JD responsibility a bullet serves (and Agent 3 to reason about
fact-lock/specificity) before committing to the rest of the entry — same API
call, no new cost, small output-token increase (well inside the existing
16384 ceiling on both calls, which was already sized for one full JSON entry
per resume bullet).

**New responsibility-alignment fields, threaded through all three agents:**
- Agent 1 (`_AGENT1_SYSTEM` / `JDAnalysis`) now extracts `core_responsibilities`
  — the JD's actual duty lines ("owns X", "partners with Y on Z"), distinct
  from the tool/theme/methodology lists it already pulled out.
- Agent 2 (`_AGENT2_SYSTEM` / `BulletMapping`) now names
  `jd_responsibility_addressed` per bullet — which specific responsibility
  (if any) the transformation serves — before choosing REINFORCE/REFRAME/
  INJECT/SKIP (rule 3, "RESPONSIBILITY-FIRST REASONING"). Rule 5,
  "SPECIFICITY OVER JD-MIRRORING", is the explicit anti-genericness guardrail:
  a bullet that becomes vaguer just to match the JD is a failure even if it
  scores better. INJECT also now carries a density cap (rule 4) — the same
  keyword can't be injected into more than 2-3 bullets unless the JD itself
  repeats it 3+ times, guarding against a term getting stuffed everywhere.
- Agent 2 also receives `jd_terms_only_in_skills` (2026-11-01): JD terms the
  résumé lists under Skills that no bullet shows in use — the same list the
  ATS check warns on (`ats_check.skills_only_terms`). `MappingPlan` opens with
  `listed_skill_placements` (term → bullet, with a ≤8-word quote of the work
  the skill does, or `""`); `apply_listed_skill_placements` adds each placed
  term to its bullet's keywords as spelled and strips any unplaced or
  badly-quoted term from every bullet. Eval results: `apps/api/evals/README.md`.
- Agent 3 (`_build_agent3_system`) rule 1 reframes keyword injection as a
  byproduct of demonstrating `jd_responsibility_addressed`, not the goal
  itself; rule 3, "PRESERVE SPECIFICS", is the last-line-of-defense version
  of the same anti-genericness guardrail, applied at final-text time.

**Other prompt additions to Agent 3, same call, no new cost:**
- Rule 4 adds action-verb variety (don't open more than one bullet with the
  same verb unless no synonym fits — a known LLM regression-to-a-few-verbs
  failure mode).
- Rule 5 adds acronym/full-form pairing on first use (e.g. "Search Engine
  Optimization (SEO)") — some ATS platforms index only the literal string
  present.
- Rule 6 adds tense consistency (past tense throughout, including the
  current role) — ATS itself barely cares which tense, but mixed tense
  across 40-80 independently-rewritten bullets is a real LLM risk.
- Rule 12, "SENIORITY-AWARE EMPHASIS", passes `seniority_indicators` (already
  extracted by Agent 1, previously unused beyond keyword injection) into
  Agent 3 so IC/management/executive bullets get different rhetorical
  emphasis (technical depth vs. team scope vs. strategic outcomes), not just
  different keywords. `run_tailoring_pipeline` threads
  `analysis.jd_analysis.seniority_indicators` into `_agent3_write` for this.
- A `<examples>` block gives Agent 3 one concrete bad (keyword-stuffed) and
  one good (specific + responsibility-demonstrating) bullet transformation —
  few-shot exemplars for single-turn stylistic control, evidenced as a strong
  complement to (not replacement for) rule-based instructions.

**Explicitly not implemented this round** (flagged as real gaps, deliberately
deferred — see git history / conversation record for the reasoning): embedding-based
semantic matching for `ats_score`/`missing_skills` (lowest ROI of the
research findings — `ats.py`'s existing 3-pass matcher already beats naive
keyword-only matching, and true embeddings would need a new API dependency
for a UI metric, not the bullet text users read); auto-tailoring the
Summary/Objective field inside `run_tailoring_pipeline` (needs a new agent
call, real added cost per run); and reintroducing a JD-title-matching
headline field (conflicts with an earlier explicit product decision to
remove it).

### ATS Checker (2026-12-13)

`POST /resumes/ats-check-upload` scores an uploaded PDF out of 100 with no
model call: `sandbox.read_pdf_with_layout` reads it, `upload_check.py` finds
the faults in the bare text, and `ats_report.py` turns them into a score: each
check is high, medium or low importance, something to improve loses its share
of the 100 points and something an ATS would lose loses double, and the five
areas add up to the score. No other numbers: the research gives none.
Nothing is stored and no credits are spent. A saved résumé gets the same
report from `/resumes/{id}/ats-check`. Every finding id has to belong to one
check in `ats_report.CHECKS` (a test fails otherwise), and every template
without a photo has to pass the checker. The job match score is separate.

### Document-level ATS parseability audit + fix (2026-08-17)

A follow-up deep-research pass (three parallel tracks: recruiter psychology,
document/template-level ATS parseability, and per-platform ATS behavior)
found a critical, previously-unknown bug via direct empirical testing —
rendering real resumes through the actual pipeline and extracting text with
pdfminer, the same way an ATS would, rather than trusting how the PDF looks
on screen.

**The bug:** every one of the 5 templates used `display:flex;
justify-content:space-between` (or, for `ats_sidebar`'s skills list, CSS
`columns: 2`) to lay out a title on the left and a date range / skill on the
right. WeasyPrint 68.0 emits PDF text content streams for anything visually
right-pushed or column-reflowed by *paint position*, not DOM order — so
every job/education date range was silently dumped at the very end of
ATS-extracted text, disconnected from the role it belongs to. This is
invisible on screen; it only shows up when the text layer is actually
extracted. Real impact: any ATS computing years-of-experience or associating
a date with a role got garbage, for every resume this tool ever generated.

**Why the fix took two attempts:** the first fix replaced the flex row with
a two-cell `<table>` (mirroring the technique already safely used for
bullets) and *appeared* to work — but only by luck of test data length.
Direct empirical bisection (see `tests/test_pdf_ats_text_order.py`'s
docstring) found the real root cause is broader: **any** mechanism that
visually right-aligns or right-pushes text with slack space — flex
`justify-content`, `float: right`, and even a plain table cell whose column
is wider than its content — makes WeasyPrint reorder that text's paint
position. It reproduces with short titles/companies and not with long ones,
so a spot-check with realistic sample data would not have caught it. The
only combination that stayed correct regardless of content length is **pure
inline normal-flow text** — no separate box/column for the date at all. All
5 templates now render title+dates as `<div>{{ title }} <span>| {{
dates }}</span></div>`, not a flex row or table. `ats_sidebar`'s skills list
also dropped `columns: 2` for the same class of reason (second-column items
extracted after the next section's heading).

`tests/test_pdf_ats_text_order.py` is a permanent regression test —
parametrized across all 5 templates, using deliberately SHORT title/company
content (the case that actually catches this bug class) — asserting every
date stays adjacent to its role in pdfminer-extracted text. Requires
`pdfminer.six` (dev-only, `requirements-dev.txt`) and the same system-level
WeasyPrint libraries `test_pdf.py` already needs; skips gracefully if either
is unavailable.

**Also fixed the same pass:** `BANNED_GENERIC_PHRASES`
(`resume_spec.py`) now bans "spearheaded", "leveraged", "orchestrated",
"pivotal", "delve" — independently cited across 5+ 2026 sources as the
most-flagged AI-generated-resume tells; "spearheaded" was previously an
example verb in Agent 3's own prompt (now swapped for "Launched"). Agent 3
rule 4 also now explicitly says quantification isn't mandatory on every
bullet — a specific, concrete bullet with no number is better than one that
forces or fabricates a weak metric to fit the `[Action Verb] + [Method] +
[Impact]` format.

## Every agent / prompt call site

| # | Agent | Trigger | `model_tier` requested | System prompt size | `max_output_tokens` (`call_name`) |
|---|-------|---------|------------------------|---------------------|-------------------------------------|
| 0 | Company Intel (`_agent0_company_intel`) | Optional, only when a company name is given to Analyze/Tailor; cached per company | research model, with web search | 1,866 chars (~466 tokens) | 3000 (`agent0_company_intel`) |
| 1 | JD Deconstructor (`_agent1_parse_jd`) | Every "Analyze Description" and every "Tailor Resume" (cached on the JD) | `"premium"` | 1,284 chars (~321 tokens) | 12000 (`agent1_parse_jd`) |
| 2 | Semantic Mapper / planner (`_agent2_semantic_map`) | Every "Tailor Resume" only; parallel parts on résumés over 10 points | `"premium"` | 3,288 chars (~822 tokens) | 16384 (`agent2_semantic_map`), scales with bullet count |
| 3 | Precision Writer (`_agent3_write`) | Every "Tailor Resume" only; parallel parts as above | `"premium"` | 2,302 chars (~575 tokens, varies slightly with humanize tone) | 16384 (`agent3_write`), scales with bullet count |
| — | Summary (`summary_writer.py`) | Tailor Resume and the Builder's "Write summary" | `"premium"` | — | see `summary_writer._MAX_TOKENS` |
| — | Number questions (`_agent_quantify_questions`) | Every "Tailor Resume" | `"premium"` | — | `_MAX_TOKENS_QUANTIFY` (`quantify_questions`) |
| — | Semantic presence verify (`_verify_semantic_presence`) | Twice per "Tailor Resume" (pre + post re-score); once per "Analyze" | `"premium"` | ~1,250 chars (~314 tokens) | 12000 (`verify_semantic_presence`) |
| — | Gap filler (`_agent_gap_filler`) | Every "Tailor Resume" only | `"premium"` | ~1,200 chars (~308 tokens) | 4000 (`agent_gap_filler`) |
| — | Rewrite/Humanize bullet (`/ai/rewrite-bullet`, `apps/api/app/routers/ai.py`) | Per-click "Rewrite"/"Humanize" in the tailoring review | `"premium"` | 250–350 chars (~70–90 tokens) | 1200 (`rewrite_bullet`) |
| — | Prep Questions (`_agent4_generate_interview_questions`) | Save to JD (`POST /jd/{id}/prep-questions`), NOT the tailoring pipeline; Premium accounts only | `"questions"` | ~4,000 chars (~1,000 tokens) | 12000 (`prep_questions_interview`) |
| — | Prep answers (`_agent4_write_answers`) | Same Save to JD, right after the questions | `"standard"` | ~3,000 chars (~750 tokens) | 10000 (`prep_questions_answers`) |
| — | Follow-up answer | On request, per question | `"standard"` | — | `prep_followup_answer` |
| — | Cover letter (`write_cover_letter`) | "Generate Cover Letter" action | `"pro"` | ~1,000 chars (~250 tokens) | 3000 (`cover_letter`) |
| — | Builder generator (`resume_generator.py`) | Builder "Generate" | `"pro"` (three calls) | — | — |
| — | Résumé parser (`resume_parser._read`) | Upload | `"fast"` | — | `parse_resume` |
| — | Notes tidy (`/ai/restructure-notes`) | Notes canvas | `"fast"` | — | 2000 (`restructure_notes`) |

Every tier is `gpt-6.1-terra` today (see "Models" at the top). `"fast"` and
`"pro"` use `openai_model_light`, `"premium"` `openai_model_main`,
`"standard"` `openai_model_standard` (`openai_provider._model_for`).

**Per "Tailor Resume" click:** Agent 1 (cached after a prior Analyze) →
semantic verify → Agent 2 → Agent 3 → semantic verify (on the tailored
résumé) → gap filler, plus optional Agent 0 if a company name was entered.
That's Agent 2 + Agent 3 (in parallel parts on longer résumés) plus the
summary, number questions, two semantic checks and the gap filler, all on
`gpt-6.1-terra`: about $0.03-0.08 a run. Prep questions are no longer part of this — they are made by Save to
JD.

**How answers read (2026-12-18, the user):** a question carries a short
guide to answering it (35-60 words, labelled lines, "you"; stored in
`likely_answer`). A follow-up's answer is the candidate speaking (60-100
words, "I"), with a `[blank]` for a detail the résumé does not give. Sets and
answers written before that stay as they are.

**Interview questions (2026-12-26, the user):** Premium accounts only
(`services/prep_access.py`), 10 credits a set. The questions are written by
`openai_model_questions` = `gpt-6.2-sol` (about $0.02 a set), the only call on
that model; answers and follow-ups stay on the "standard" tier. The prompt
asks for the questions most likely to come up, covering the 5-6 skills the
job depends on; before, it asked for hard ones and got contrived ones.

**Per question set (2026-10-27):** two calls. Written in one premium call,
the likely answers stated details the résumé never said as things the
candidate did ("you used dual writes", "Jenkins pipelines") and the
follow-up then probed them, whatever the prompt said. The answers and first
follow-ups now come from a second, focused call on the standard tier (the
one follow-up answers already used, honestly). The budget model was tried
for it and invented details again. Measured on `experienced_backend_ic`:
$0.0033 per set before, $0.0276 after, so a set then cost 5 credits (was 3; 10 since 2026-12-26;
≈ $0.042 on the $5 / 600 plan of that time). Checked by
`python -m evals.prep_runner run` (see `apps/api/evals/prep_runner.py`).

**Cost guardrail:** `POST /ai/tailor` calls `spend_credits(db, uid, "tailor")`
(`app/core/credits.py`) — deducts 10 credits from the user's `subscriptions`
row or returns 402. Every LLM call is also logged to the `ai_usage_events`
ledger via `app.core.usage.record_ai_usage` for per-user cost analytics. See
the 2026-09-03 section above for the credit model.

**Per "Analyze Description" click:** just Agent 1 (+ optional Agent 0) — no
resume rewriting, no pro-tier-in-name-only calls.
