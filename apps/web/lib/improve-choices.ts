import type { ImproveChoices, ImprovedPoint, Improvement } from "@career-copilot/types";

/** What the person decided on one point. */
export interface PointChoice {
  /** Use the new wording, or their own. */
  use: boolean;
  /** The wording with their figure in it, once they gave one. */
  text?: string;
  /** What the check said about that wording. */
  reasons?: string[];
}

/** Decisions made so far; a point not in it is as the run left it. */
export interface Decisions {
  points: Record<string, PointChoice>;
  summary?: boolean;
}

/** The wording on offer for a point, or null: nothing but their own. */
export const offered = (p: ImprovedPoint, d: Decisions): string | null => d.points[p.id]?.text ?? p.after;

/** New wording is on from the start, except where a check wants it read first. */
export const using = (p: ImprovedPoint, d: Decisions): boolean =>
  offered(p, d) !== null && (d.points[p.id]?.use ?? p.reasons.length === 0);

export const usingSummary = (run: Improvement, d: Decisions): boolean => !!run.summary && (d.summary ?? true);

/** What the server is told: only the points whose wording changes. */
export function toChoices(run: Improvement, d: Decisions): ImproveChoices {
  return {
    points: Object.fromEntries(run.points.filter((p) => using(p, d)).map((p) => [p.id, offered(p, d)!])),
    use_summary: usingSummary(run, d),
  };
}

/** Points under the job or project they belong to, in the résumé's order. */
export function byPlace(points: ImprovedPoint[]): { place: string; points: ImprovedPoint[] }[] {
  const out: { key: string; place: string; points: ImprovedPoint[] }[] = [];
  for (const p of points) {
    // Two jobs can read the same: the id says which one it is.
    const key = p.id.replace(/_b\d+$/, "");
    const last = out[out.length - 1];
    if (last?.key === key) last.points.push(p);
    else out.push({ key, place: p.place, points: [p] });
  }
  return out;
}

// Kept for this tab: a figure added cost a credit, and a refresh would lose it.
const keyOf = (runId: string) => `kripax:improve:${runId}`;

export function loadDecisions(runId: string): Decisions {
  try {
    const saved = JSON.parse(sessionStorage.getItem(keyOf(runId)) ?? "null");
    if (saved && typeof saved.points === "object" && saved.points) return saved;
  } catch {
    // Unreadable or blocked storage: start from the run.
  }
  return { points: {} };
}

export function keepDecisions(runId: string, d: Decisions): void {
  try {
    sessionStorage.setItem(keyOf(runId), JSON.stringify(d));
  } catch {
    // Private browsing: the choices last until the page closes.
  }
}
