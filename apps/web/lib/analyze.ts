import type { AnalyzeOut } from "@career-copilot/types";
import { apiClient } from "@/lib/api-client";
import { lostReply } from "@/lib/lost-reply";

const TRIES = 3;
const AGAIN_AFTER_MS = 2500;

/** Scores a saved résumé against a saved job. When the reply is lost it is
 * asked for again: the server joins the analysis still running, or hands
 * back the finished one, without charging twice. */
export async function analyzeJob(resumeId: string, jdId: string, company?: string): Promise<AnalyzeOut> {
  for (let tries = 1; ; tries++) {
    try {
      return await apiClient.analyzeJd(resumeId, jdId, company);
    } catch (err) {
      if (!lostReply(err) || tries === TRIES) throw err;
      await new Promise((resolve) => setTimeout(resolve, AGAIN_AFTER_MS));
    }
  }
}
