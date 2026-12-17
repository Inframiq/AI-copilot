import type { JobDescription } from "@career-copilot/types";
import { ApiError, apiClient } from "@/lib/api-client";

/** The longest posting the server takes (JDCreate.raw_text). */
const POSTING_MAX = 50_000;

/** Why this posting can't be saved, or null. */
export function postingProblem(text: string): string | null {
  return text.trim().length > POSTING_MAX
    ? `The posting is over ${POSTING_MAX.toLocaleString("en-US")} characters. Paste only the job description.`
    : null;
}

/** The saved jobs whose name a new one would clash with. The same posting
 * saved before is that job again, not a clash: the server goes on with it,
 * its history kept. */
export function otherJobs(jds: JobDescription[], text: string): { id: string; title: string }[] {
  return jds
    .filter((jd) => jd.raw_text?.trim() !== text.trim())
    .map((jd) => ({ id: jd.id, title: jd.title }));
}

/** What goes with a job when it is deleted or replaced. */
export const GOES_WITH_JOB = "its cover letters, interview questions and tailoring history";

/**
 * Saves a posting as a job, in the place of `replaceId` when one is given.
 * The old job goes only once the new one is saved: deleted first, a save
 * that then failed lost it and everything made for it. It also stays when
 * the server answers with that same job, which it does for the same posting.
 */
export async function saveJob({ name, text, company, replaceId }: {
  name: string;
  text: string;
  company?: string;
  replaceId?: string;
}): Promise<JobDescription> {
  const problem = postingProblem(text);
  if (problem) throw new Error(problem);
  const jd = await apiClient.createJd({
    title: name, raw_text: text, ...(company?.trim() ? { company_name: company.trim() } : {}),
  });
  if (replaceId && replaceId !== jd.id) {
    await apiClient.deleteJd(replaceId).catch((e) => {
      // Both stay in the list then, with nothing lost.
      if (!(e instanceof ApiError && e.status === 404)) console.error("Failed to remove the replaced job:", e);
    });
  }
  return jd;
}
