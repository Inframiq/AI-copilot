import type { ResumeContent } from "@career-copilot/types";
import { apiClient } from "@/lib/api-client";

/** CREDIT_COSTS["write_summary"] in apps/api/app/core/credits.py. */
export const WRITE_SUMMARY_CREDITS = 3;

/** CREDIT_COSTS["parse_resume"]: reading an uploaded résumé. */
export const READ_RESUME_CREDITS = 1;

/** Beside every upload: whether the file has a summary is known only once
 * it is read. */
export const UPLOAD_COST = `Reading uses ${READ_RESUME_CREDITS} credit. Writing a missing summary uses ${WRITE_SUMMARY_CREDITS} more.`;

/** Asked once per résumé (or profile) while the app is open: a summary the
 * user then clears is theirs to leave out. */
const asked = new Set<string>();

/** Whether writeMissingSummary would write (and charge for) one: what each
 * page shows its <SummaryCostNote> on, before the click that does it. */
export function summaryWillBeWritten(key: string, content: ResumeContent): boolean {
  if (content.summary?.trim() || asked.has(key)) return false;
  return [content.experience, content.projects, content.education].some((list) => (list?.length ?? 0) > 0);
}

/**
 * Every résumé has a professional summary: one for a résumé or profile that
 * has none, written by the same writer as "Generate with KripaX" (3 credits,
 * shown beforehand and charged only when one comes back). Null when there is a summary already,
 * nothing to write one from, no credits, or the writer failed — never an
 * error, so what the user was doing goes on.
 */
export async function writeMissingSummary(key: string, content: ResumeContent): Promise<string | null> {
  if (!summaryWillBeWritten(key, content)) return null;
  asked.add(key);
  try {
    const { summary } = await apiClient.writeSummary(content, undefined, undefined, true);
    return summary.trim() || null;
  } catch {
    return null;
  }
}
