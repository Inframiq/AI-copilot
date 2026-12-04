"use client";
import { Warning } from "@phosphor-icons/react";
import { ROLE_CHECK, ROLE_KEEP, ROLE_MISSING } from "@/lib/role-check";

/**
 * Under a job's Role box: a warning while it is empty, a check while the
 * role is one the upload read from the job's points (lib/role-check), and
 * nothing for a role the résumé printed in the job's heading.
 */
export function RoleNote({ title, check, onKeep }: {
  title: string | undefined;
  /** The role is marked to check. */
  check?: boolean;
  /** Keeps the role as it is; the mark goes. */
  onKeep?: () => void;
}) {
  const missing = !(title ?? "").trim();
  if (!missing && !check) return null;
  return (
    <p
      role="status"
      className={`flex flex-wrap items-center gap-x-sm gap-y-xs text-caption ${missing ? "text-error" : "text-tertiary"}`}
    >
      <Warning size={13} weight="bold" aria-hidden className="shrink-0" />
      <span>{missing ? ROLE_MISSING : ROLE_CHECK}</span>
      {!missing && onKeep && (
        <button
          type="button"
          onClick={onKeep}
          className="font-semibold underline underline-offset-2 hover:no-underline"
        >
          {ROLE_KEEP}
        </button>
      )}
    </p>
  );
}
