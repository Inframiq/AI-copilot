"use client";
import { useEffect, useMemo, useState } from "react";
import { Certificate, Plus } from "@phosphor-icons/react";
import { BTN_QUIET, BTN_SM } from "@/components/ui/controls";
import { dismissedSkills, dismissSkills, skillsInCertifications } from "@/lib/cert-skills";
import { isListed } from "@/lib/duplicates";
import type { CertEntry } from "@/lib/career-profile-client";
import { FOCUS_RING, PRESS } from "@/lib/focus";
import { fold } from "@/lib/suggest";

/**
 * Skills the certifications name and Skills doesn't have, each a tap to add
 * (lib/cert-skills). Nothing changes without one; like every other edit
 * here, it is saved with Save Profile.
 */
export function CertSkillOffers({ certifications, skills, onAdd }: {
  certifications: readonly CertEntry[];
  skills: readonly string[];
  onAdd: (picked: string[]) => void;
}) {
  const [found, setFound] = useState<string[]>([]);
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set());
  // Read after mount: the server render has no storage.
  useEffect(() => setDismissed(dismissedSkills()), []);

  const names = useMemo(() => certifications.map((c) => c.name ?? ""), [certifications]);
  useEffect(() => {
    let current = true;
    skillsInCertifications(names, skills)
      .then((next) => { if (current) setFound((was) => (was.length === 0 && next.length === 0 ? was : next)); })
      .catch(() => {});
    return () => { current = false; };
  }, [names, skills]);

  const shown = found.filter((s) => !dismissed.has(fold(s)) && !isListed(s, skills));
  if (shown.length === 0) return null;

  return (
    <div role="group" aria-label="Skills found in certifications"
      className="flex flex-col gap-sm rounded-xl border border-line bg-surface-container-low px-sm py-sm">
      <div className="flex items-start gap-xs">
        <Certificate size={16} className="mt-[2px] shrink-0 text-primary" aria-hidden />
        <p className="min-w-0 flex-1 text-caption text-on-surface">
          <span className="font-semibold">Found in your certifications.</span> Tap a skill to add it.
        </p>
      </div>
      <div className="flex flex-wrap gap-xs">
        {shown.map((skill) => (
          <button key={skill} type="button" onClick={() => onAdd([skill])} aria-label={`Add ${skill} to skills`}
            className={`tap flex min-h-8 items-center gap-xs rounded-md border border-primary/40 bg-surface-container-lowest px-sm py-1 text-left text-label-sm font-medium text-primary transition-colors hover:bg-primary/5 ${PRESS} ${FOCUS_RING}`}>
            <Plus size={12} weight="bold" className="shrink-0" aria-hidden />
            {skill}
          </button>
        ))}
      </div>
      <div className="flex justify-end gap-xs">
        <button type="button" className={`${BTN_QUIET} ${BTN_SM}`}
          onClick={() => { dismissSkills(shown); setDismissed(dismissedSkills()); setFound([]); }}>
          Dismiss
        </button>
        {shown.length > 1 && (
          <button type="button" onClick={() => onAdd(shown)} className={`${BTN_QUIET} ${BTN_SM}`}>
            Add all
          </button>
        )}
      </div>
    </div>
  );
}
