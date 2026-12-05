import type { PointTarget } from "@/lib/api-client";

/**
 * How the review shows what a point is worth, now that cards carry no
 * "+N pts". A point's own number was what turning only it off changed, so
 * points sharing a job term all showed ±0 and the numbers never added up.
 *
 * Instead each card shows the job items it targets (with how much the job
 * weighs each) and an impact level from their combined weight — the same
 * weight the JD match score credits every kept point by
 * (apps/api services/ats.with_evidence). Every kept point raises the score;
 * a higher-impact one raises it more.
 */

export type Impact = 1 | 2 | 3;

export const IMPACT_LABEL: Record<Impact, string> = { 3: "High impact", 2: "Medium impact", 1: "Low impact" };

/** A point's weight: what its job items weigh together. */
export function pointWeight(targets: readonly PointTarget[] | undefined): number {
  return (targets ?? []).reduce((sum, t) => sum + t.weight, 0);
}

/** Impact per point, against the strongest point of this run: High from 60%
 * of it, Medium from 30%, else Low. A point naming no scored item is Low. */
export function impactTiers(targets: Readonly<Record<string, readonly PointTarget[]>>): Record<string, Impact> {
  const weights = Object.fromEntries(Object.entries(targets).map(([k, t]) => [k, pointWeight(t)]));
  const max = Math.max(0, ...Object.values(weights));
  const out: Record<string, Impact> = {};
  for (const [k, w] of Object.entries(weights)) {
    out[k] = max > 0 && w >= 0.6 * max ? 3 : max > 0 && w >= 0.3 * max ? 2 : 1;
  }
  return out;
}

/** `items` strongest first, by their points' weight; ties keep the order
 * given (the run's own). The weights depend only on the run, so the order
 * never moves while points are switched on and off. */
export function strongestFirst<T>(
  items: readonly T[],
  keyOf: (item: T) => string,
  targets: Readonly<Record<string, readonly PointTarget[]>>,
): T[] {
  return items
    .map((item, i) => ({ item, i, w: pointWeight(targets[keyOf(item)]) }))
    .sort((a, b) => b.w - a.w || a.i - b.i)
    .map(({ item }) => item);
}

/**
 * For each point, the job items another kept point already covers, and by
 * which: `{ pointKey: { itemKey: coveringPointKey } }`. Read in the fixed
 * order: an item belongs to the first kept point that targets it, so a kept
 * point lower down shows it struck through, and so does any point that is
 * off. Its own share then is only extra evidence — still a step up, smaller.
 */
export function coveredItems(
  order: readonly string[],
  targets: Readonly<Record<string, readonly PointTarget[]>>,
  isOn: (key: string) => boolean,
): Record<string, Record<string, string>> {
  const owner: Record<string, string> = {};
  for (const key of order) {
    if (!isOn(key)) continue;
    for (const t of targets[key] ?? []) owner[t.key] ??= key;
  }
  const out: Record<string, Record<string, string>> = {};
  for (const key of order) {
    const mine: Record<string, string> = {};
    for (const t of targets[key] ?? []) {
      const by = owner[t.key];
      if (by !== undefined && by !== key) mine[t.key] = by;
    }
    out[key] = mine;
  }
  return out;
}

/** The first few words of a point, for "Already covered by “…”". */
export function shortLabel(text: string, words = 6): string {
  const parts = text.trim().split(/\s+/);
  return parts.length <= words ? text.trim() : `${parts.slice(0, words).join(" ")}…`;
}

/** Why Auto-select left an AI-written point unticked. */
export type SkipReason = "low_impact" | "role_full";

export const SKIP_LABEL: Record<SkipReason, string> = {
  low_impact: "Low impact for this job",
  role_full: "Its role already has the most points it can hold",
};

/**
 * The AI-written points Auto-select suggests: the strong ones, strongest
 * first, while each one's role has room. Strong is High or Medium impact
 * (impactTiers); before the re-score has named their items, it is the
 * gap's own importance (high or medium). A headline needs no room.
 */
export function bestAiPicks(
  fixes: readonly { id: string; type: string; importance: string }[],
  targets: Readonly<Record<string, readonly PointTarget[]>>,
  impact: Readonly<Record<string, Impact>>,
  roleOf: (id: string) => number,
  room: Readonly<Record<number, number>>,
): { picked: string[]; skipped: Record<string, SkipReason> } {
  const left = { ...room };
  const picked: string[] = [];
  const skipped: Record<string, SkipReason> = {};
  for (const f of strongestFirst(fixes, (x) => `fix:${x.id}`, targets)) {
    const tier = impact[`fix:${f.id}`];
    const strong = tier !== undefined ? tier >= 2 : f.importance !== "low";
    if (!strong) {
      skipped[f.id] = "low_impact";
      continue;
    }
    if (f.type === "bullet") {
      const role = roleOf(f.id);
      if ((left[role] ?? 0) <= 0) {
        skipped[f.id] = "role_full";
        continue;
      }
      left[role] = (left[role] ?? 0) - 1;
    }
    picked.push(f.id);
  }
  return { picked, skipped };
}
