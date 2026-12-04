import type { ResumeContent } from "@career-copilot/types";

/**
 * A job's role, as the upload gave it. Printed in the job's heading, it is
 * taken as it is. Read from the job's points instead (or from nowhere), the
 * API's reader marks it `title_check` (resume_repair.mark_roles_to_check),
 * and it shows as a check until it is edited or kept. A job with no role
 * shows a warning to add one.
 */

/** "experience.2.title" → 2. */
export const ROLE_PATH = /^experience\.(\d+)\.title$/;

export const ROLE_MISSING = "No role given. Add it: it prints before the company.";
/** Where the role prints, on the Studio's page. */
export const ROLE_ADD = "Add the role";
export const ROLE_CHECK = "Role read from the job's points, not its heading. Check it.";
/** Above the role on the Studio's page. */
export const ROLE_CHECK_SHORT = "Read from the job's points. Check it.";
export const ROLE_KEEP = "Looks right";

/** The paths of the roles still to check: marked, and not since emptied. */
export function roleChecks(content: ResumeContent | null | undefined): string[] {
  return (content?.experience ?? []).flatMap((job, i) =>
    job?.title_check && (job.title ?? "").trim() ? [`experience.${i}.title`] : [],
  );
}

/** The résumé with the role at *path* checked: edited or kept as it is.
 *  Any other path, or a role with no mark, gives the same object back. */
export function roleChecked(content: ResumeContent, path: string): ResumeContent {
  const match = ROLE_PATH.exec(path);
  const index = match ? Number(match[1]) : -1;
  const job = content.experience?.[index];
  if (!job?.title_check) return content;
  const { title_check: _checked, ...rest } = job;
  const experience = [...content.experience];
  experience[index] = rest;
  return { ...content, experience };
}

/** A Profile entry with its role checked: edited or kept as it is. */
export function withoutRoleCheck<T extends { titleCheck?: boolean }>(entry: T): T {
  if (!entry.titleCheck) return entry;
  const { titleCheck: _checked, ...rest } = entry;
  return rest as T;
}
