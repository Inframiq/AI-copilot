import type { ResumeContent } from "@career-copilot/types";
import { apiClient } from "@/lib/api-client";

/** Asked once per résumé (or profile) while the app is open: a summary the
 * user then clears is theirs to leave out. */
const asked = new Set<string>();

/**
 * Every résumé has a professional summary: one for a résumé or profile that
 * has none, written by the same writer as "Generate with KripaX" (3 credits,
 * charged only when one comes back). Null when there is a summary already,
 * nothing to write one from, no credits, or the writer failed — never an
 * error, so what the user was doing goes on.
 */
export async function writeMissingSummary(key: string, content: ResumeContent): Promise<string | null> {
  if (content.summary?.trim() || asked.has(key)) return null;
  if (![content.experience, content.projects, content.education].some((list) => (list?.length ?? 0) > 0)) return null;
  asked.add(key);
  try {
    const { summary } = await apiClient.writeSummary(content, undefined, undefined, true);
    return summary.trim() || null;
  } catch {
    return null;
  }
}
