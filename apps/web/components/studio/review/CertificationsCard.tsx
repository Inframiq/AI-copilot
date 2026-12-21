"use client";
import { Check, Plus } from "@phosphor-icons/react";
import { FOCUS_RING, PRESS } from "@/lib/focus";
import { certKey } from "@/lib/job-certifications";

/**
 * The certifications the job asks for, apart from its skills. One already on
 * the résumé is shown as held; any other starts off, and turned on it goes
 * under Certifications, never Skills. Nothing for a job that asks for none.
 */
export function CertificationsCard({
  held,
  missing,
  decisions,
  onDecide,
}: {
  held: string[];
  missing: string[];
  decisions: Record<string, string>;
  onDecide: (key: string, d: "accept" | "reject") => void;
}) {
  if (held.length + missing.length === 0) return null;
  return (
    <article aria-label="Certifications" className="flex flex-col gap-md rounded-2xl border border-line bg-surface-container-lowest p-lg">
      <header>
        <h3 className="text-body-lg font-semibold text-on-surface">Certifications this job asks for</h3>
        <p className="text-caption text-on-surface-variant">
          {missing.length > 0
            ? "Add only the ones you hold. Each goes under Certifications on the résumé, not Skills."
            : "All on your résumé."}
        </p>
      </header>
      <ul aria-label="Certifications this job asks for" className="flex flex-wrap gap-xs">
        {held.map((name) => (
          <li
            key={name}
            className="flex items-center gap-xs rounded-full border border-success/40 bg-success-container/40 px-sm py-xs text-label-sm text-on-surface"
          >
            <Check aria-hidden size={11} weight="bold" className="text-success" />
            {name}
            <span className="sr-only">- on your résumé</span>
          </li>
        ))}
        {missing.map((name) => {
          const on = decisions[certKey(name)] === "accept";
          return (
            <li key={name}>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-label={`Add ${name}, a certification I hold`}
                title={on ? "Tap to leave it off" : "Only if you hold it"}
                onClick={() => onDecide(certKey(name), on ? "reject" : "accept")}
                className={`flex items-center gap-xs rounded-full border px-sm py-xs text-label-sm ${PRESS} ${FOCUS_RING} ${
                  on ? "border-primary/50 bg-primary/10 text-on-surface" : "border-dashed border-outline-variant text-on-surface-variant"
                }`}
              >
                {on ? <Check size={11} weight="bold" className="text-primary" /> : <Plus size={11} weight="bold" />}
                {name}
              </button>
            </li>
          );
        })}
      </ul>
    </article>
  );
}
