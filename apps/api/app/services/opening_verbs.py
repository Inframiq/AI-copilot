"""Vary the opening verb of tailored points within one résumé entry.

The writer is asked to vary its opening verbs, but it often settles on one
("Built ... / Built ... / Built ...") inside a single job. Repeating a verb
across different jobs reads fine; repeating it inside one job reads as
machine-written. This pass runs on the writer's output, before the fact
check, and changes only the first word of a rewritten point:

- A point the user wrote and the writer left alone is never touched; its verb
  is fixed and the rewrites around it work around it.
- A rewrite is changed only when an earlier point in the same entry (the job
  with its projects, or a standalone project) already opens with that verb.
- The new verb comes from a short table of near-equivalents, so the sentence
  still says the same thing. No safe alternative, no change.
- A swap that would lose a job term the rewrite matched is refused.

Code, not prompt: the writer's instructions are unchanged.
"""

from __future__ import annotations

import re
from collections.abc import Callable

from app.services.resume_spec import BANNED_GENERIC_PHRASES

# Past-tense verb → near-equivalents, best first. Each alternative must read
# correctly in front of the same object ("Built the API" → "Developed the
# API"). Verbs whose meaning shifts with any swap (Worked, Maintained, Owned,
# Automated, Integrated) are deliberately absent.
ALTERNATIVES: dict[str, tuple[str, ...]] = {
    "built": ("Developed", "Created", "Engineered"),
    "developed": ("Built", "Created", "Engineered"),
    "created": ("Built", "Developed", "Produced"),
    "engineered": ("Built", "Developed"),
    "designed": ("Devised", "Planned", "Shaped"),
    "led": ("Directed", "Headed", "Ran"),
    "managed": ("Oversaw", "Ran", "Directed"),
    "directed": ("Led", "Oversaw"),
    "oversaw": ("Managed", "Directed", "Supervised"),
    "implemented": ("Delivered", "Introduced", "Rolled out"),
    "delivered": ("Shipped", "Completed", "Produced"),
    "shipped": ("Delivered", "Released", "Launched"),
    "launched": ("Introduced", "Rolled out", "Released"),
    "deployed": ("Released", "Rolled out", "Shipped"),
    "improved": ("Strengthened", "Upgraded", "Refined"),
    "reduced": ("Cut", "Lowered", "Decreased"),
    "cut": ("Reduced", "Lowered", "Trimmed"),
    "increased": ("Raised", "Grew", "Boosted"),
    "grew": ("Increased", "Expanded", "Raised"),
    "wrote": ("Authored", "Drafted", "Produced"),
    "authored": ("Wrote", "Drafted"),
    "drafted": ("Wrote", "Prepared"),
    "prepared": ("Produced", "Compiled", "Drafted"),
    "produced": ("Prepared", "Created", "Generated"),
    "analyzed": ("Examined", "Assessed", "Evaluated"),
    "analysed": ("Examined", "Assessed", "Evaluated"),
    "evaluated": ("Assessed", "Reviewed", "Examined"),
    "assessed": ("Evaluated", "Reviewed", "Examined"),
    "reviewed": ("Assessed", "Examined", "Audited"),
    "collaborated": ("Partnered", "Teamed up"),
    "partnered": ("Collaborated", "Teamed up"),
    "coordinated": ("Organized", "Arranged", "Ran"),
    "conducted": ("Ran", "Carried out", "Performed"),
    "performed": ("Carried out", "Conducted", "Ran"),
    "ran": ("Conducted", "Led", "Managed"),
    "handled": ("Managed", "Processed", "Dealt with"),
    "supported": ("Assisted", "Helped", "Backed"),
    "assisted": ("Supported", "Helped"),
    "trained": ("Coached", "Taught", "Instructed"),
    "mentored": ("Coached", "Guided", "Advised"),
    "coached": ("Mentored", "Guided", "Trained"),
    "monitored": ("Tracked", "Watched", "Observed"),
    "tracked": ("Monitored", "Followed", "Measured"),
    "resolved": ("Fixed", "Solved", "Settled"),
    "fixed": ("Resolved", "Repaired", "Corrected"),
    "migrated": ("Moved", "Transferred", "Ported"),
    "established": ("Set up", "Founded", "Instituted"),
    "optimized": ("Tuned", "Refined", "Streamlined"),
    "optimised": ("Tuned", "Refined", "Streamlined"),
    "streamlined": ("Simplified", "Refined", "Tightened"),
    "simplified": ("Streamlined", "Refined"),
    "presented": ("Delivered", "Pitched", "Showed"),
    "drove": ("Led", "Pushed", "Steered"),
    "executed": ("Carried out", "Delivered", "Completed"),
    "completed": ("Finished", "Delivered", "Carried out"),
    "planned": ("Mapped out", "Scheduled", "Organized"),
    "researched": ("Investigated", "Studied", "Explored"),
    "investigated": ("Researched", "Examined", "Looked into"),
    "tested": ("Validated", "Verified", "Checked"),
    "validated": ("Verified", "Tested", "Confirmed"),
    "documented": ("Recorded", "Wrote up", "Catalogued"),
    "configured": ("Set up", "Tuned"),
    "negotiated": ("Agreed", "Secured", "Brokered"),
    "secured": ("Won", "Obtained", "Gained"),
    "generated": ("Produced", "Created"),
    "achieved": ("Reached", "Attained", "Hit"),
    "enhanced": ("Improved", "Strengthened", "Upgraded"),
    "redesigned": ("Reworked", "Rebuilt", "Overhauled"),
    "rebuilt": ("Reworked", "Redesigned", "Overhauled"),
    "refactored": ("Restructured", "Reworked", "Rewrote"),
    "architected": ("Designed", "Planned", "Structured"),
    "facilitated": ("Ran", "Hosted", "Led"),
    "organized": ("Coordinated", "Arranged", "Ran"),
    "organised": ("Coordinated", "Arranged", "Ran"),
    "communicated": ("Shared", "Conveyed", "Reported"),
    "reported": ("Presented", "Communicated", "Shared"),
    "identified": ("Found", "Spotted", "Pinpointed"),
    "introduced": ("Launched", "Brought in", "Rolled out"),
    "expanded": ("Extended", "Grew", "Broadened"),
}

_WORD_RE = re.compile(r"[A-Za-z][A-Za-z'-]*")
# "Built out", "Set up": the verb and its particle are one meaning, so the
# verb alone cannot be swapped.
_PARTICLE_RE = re.compile(r"\s+(up|out|on|off|over|into|with|in|down|through|back)\b", re.I)
_BANNED = {p.lower() for p in BANNED_GENERIC_PHRASES}


def opener(text: str) -> str:
    """The point's first word, lowercased ("" when it has none)."""
    m = _WORD_RE.match((text or "").lstrip())
    return m.group(0).lower() if m else ""


def _swap_opener(text: str, new_verb: str) -> str:
    stripped = text.lstrip()
    lead = text[: len(text) - len(stripped)]
    m = _WORD_RE.match(stripped)
    return lead + new_verb + stripped[m.end():] if m else text


def vary_entry(
    points: list[tuple[str, bool]],
    keeps_terms: Callable[[str, str], bool] = lambda _old, _new: True,
) -> list[str]:
    """Points of one entry, in order, as (text, rewritten). Returns the texts
    with repeated opening verbs varied on rewritten points only.

    *keeps_terms(old, new)* says whether *new* still carries every job term
    *old* matched; a swap it refuses is not made.
    """
    texts = [t for t, _ in points]
    # Verbs the user's untouched points use are fixed: the rewrites move.
    taken = {opener(t) for t, rewritten in points if not rewritten and opener(t)}
    # Every verb the entry already shows, so a swap never makes a new repeat.
    shown = {opener(t) for t in texts if opener(t)}

    for i, (text, rewritten) in enumerate(points):
        verb = opener(text)
        if not rewritten or not verb:
            continue
        if verb not in taken:
            taken.add(verb)
            continue
        if _PARTICLE_RE.match(text.lstrip()[len(verb):]):
            continue
        for alt in ALTERNATIVES.get(verb, ()):
            alt_key = alt.split()[0].lower()
            if alt_key in taken or alt_key in shown or alt.lower() in _BANNED:
                continue
            candidate = _swap_opener(text, alt)
            if not keeps_terms(text, candidate):
                continue
            texts[i] = candidate
            taken.add(alt_key)
            shown.add(alt_key)
            break
        # No safe alternative: the repeat stays rather than a wrong word.
    return texts
