/**
 * The line under the Dashboard's greeting: the one thing to do next, read
 * from the jobs and questions that are there. Null when nothing stands out.
 *
 * A job being interviewed for comes first. After that only the newest job
 * still open is looked at, so a job set aside months ago doesn't ask for
 * attention on every visit.
 */
import type { JDStatus, JobDescription, PrepQuestionWithJdOut } from "@career-copilot/types";

export interface NextStep {
  /** Follows "Next up:". */
  text: string;
  href: string;
}

/** Sent and still undecided, which is what "active" means to the person. */
const ACTIVE: JDStatus[] = ["applied", "interview", "final_round", "offer"];
export const isActive = (jd: Pick<JobDescription, "status">) => ACTIVE.includes(jd.status);

export function nextStep(jds: JobDescription[], questions: PrepQuestionWithJdOut[]): NextStep | null {
  if (jds.length === 0) return { text: "analyze a job to see how a résumé fits it", href: "/jd" };

  const newest = [...jds].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const left = (jd: JobDescription) => questions.filter((q) => q.jd_id === jd.id && !q.practiced_at).length;
  const practice = (jd: JobDescription): NextStep => {
    const n = left(jd);
    return {
      text: `${n} interview ${n === 1 ? "question" : "questions"} to practice for ${jd.title}`,
      href: `/interview?jd=${encodeURIComponent(jd.id)}`,
    };
  };

  const interviewing = newest.find((jd) => (jd.status === "interview" || jd.status === "final_round") && left(jd) > 0);
  if (interviewing) return practice(interviewing);

  const job = newest.find((jd) => jd.status === "not_applied" || jd.status === "applied");
  if (!job) return null;
  if (job.status === "not_applied" && !job.tailored_resume_id) {
    return { text: `tailor a résumé for ${job.title}`, href: `/jd/${job.id}` };
  }
  if (left(job) > 0) return practice(job);
  if (job.status === "not_applied")
    return { text: `apply for ${job.title}, its résumé is ready`, href: `/jd/${job.id}` };
  return null;
}
