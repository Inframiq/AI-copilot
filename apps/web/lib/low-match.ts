import type { AnalyzeOut, AtsFix, ResumeContent, Subscription } from "@career-copilot/types";
import { analyzeJob } from "@/lib/analyze";
import { apiClient } from "@/lib/api-client";
import type { MiscDestination } from "@/lib/misc-points";
import { PRICING } from "@/lib/pricing";
import { queryClient } from "@/lib/query-client";
import { reportCreditRefusal } from "@/stores/credits-store";

/** A job the résumé matches less than this is outside the person's field:
 * it is not reworded for it, only offered skills, a headline and new points
 * (the user, 2026-12-17). */
export const LOW_MATCH = 30;

/** A point written for a job outside the field: it goes nowhere until the
 * person picks where (`destination`). */
export const needsPlace = (f: AtsFix) => f.type === "bullet" && !!f.section;

export const placeOf = (f: AtsFix) => (f.destination ?? "") as MiscDestination;

/** The roles and projects with no room for another point. */
export function fullPlaces(content: ResumeContent, max: number): ReadonlySet<MiscDestination> {
  const full = new Set<MiscDestination>();
  content.experience.forEach((e, i) => e.bullets.length >= max && full.add(`exp:${i}`));
  content.projects?.forEach((p, i) => p.bullets.length >= max && full.add(`proj:${i}`));
  return full;
}

export interface MatchCheck {
  /** How well the résumé, as it is, matches the job. Null when there is
   * nothing to check: a run for it is on its way, to be joined. */
  score: number | null;
  /** The analysis just paid for. */
  analysis?: AnalyzeOut;
}

/** The résumé's match with a job before it is tailored. Free when the job
 * was analyzed, or tailored, with this résumé as it stands; otherwise one
 * analysis, announced by `onPaid` and paid only when the tailoring after it
 * can be paid for too. */
export async function checkMatch(
  resumeId: string,
  jdId: string,
  { company, humanizeLevel, onPaid }: { company?: string; humanizeLevel: number; onPaid: () => void },
): Promise<MatchCheck> {
  const saved = await apiClient.getSavedAnalysis(resumeId, jdId);
  if (saved) return { score: saved.ats_score };

  const run = await apiClient.tailorResume(resumeId, jdId, humanizeLevel, company, false, false);
  if (run) {
    const before = run.status === "completed" ? (await apiClient.getSession(run.session_id)).ats_score_before : null;
    return { score: before ?? null };
  }

  const sub = queryClient.getQueryData<Subscription>(["subscription"]);
  const cost = (sub?.costs?.analyze ?? PRICING.costs.analyze) + (sub?.costs?.tailor ?? PRICING.costs.tailor);
  if (sub && sub.credits_remaining < cost) {
    const detail = `Out of credits: Tailoring with a match check costs ${cost} credits and you have ${sub.credits_remaining}.`;
    reportCreditRefusal(detail);
    throw new Error(detail);
  }
  onPaid();
  try {
    const analysis = await analyzeJob(resumeId, jdId, company);
    return { score: analysis.ats_score, analysis };
  } finally {
    void queryClient.invalidateQueries({ queryKey: ["subscription"] });
    void queryClient.invalidateQueries({ queryKey: ["jdAnalysis", jdId] });
  }
}
