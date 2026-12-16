"use client";
import { FIELD } from "@/components/ui/controls";
import { useEffect, useRef } from "react";
import { SuggestInput } from "@/components/ui/SuggestInput";
import { DegreeFullName } from "@/components/profile/DegreeFullName";
import { useResumeStore } from "@/stores/resume-store";
import { Trash } from "@phosphor-icons/react";

// Ported from EditorPanel's "Education Tab" — same store calls.
export function EducationSection({ focusIndex }: { focusIndex?: number }) {
  const content = useResumeStore((s) => s.content);
  const updateContent = useResumeStore((s) => s.updateContent);
  const entryRefs = useRef<Array<HTMLDivElement | null>>([]);

  useEffect(() => {
    if (focusIndex === undefined) return;
    const el = entryRefs.current[focusIndex];
    if (el) el.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [focusIndex]);

  if (!content) return null;

  return (
    <section className="flex flex-col gap-lg">
      <h2 className="text-label-caps text-on-surface-variant">Education</h2>

      {content.education.map((edu, i) => (
        <div
          key={i}
          ref={(el) => { entryRefs.current[i] = el; }}
          className="bg-surface-container-lowest border border-line rounded-xl p-lg flex flex-col gap-md"
        >
          <div className="flex items-center justify-between mb-xs">
            <span className="text-label-sm text-on-surface-variant font-bold">
              Education {i + 1}
            </span>
            <button
              onClick={() => {
                const updated = content.education.filter((_, idx) => idx !== i);
                updateContent({ education: updated });
              }}
              className="flex items-center gap-xs text-label-sm text-error px-sm py-xs rounded-lg hover:bg-error-container/30 transition-colors"
            >
              <Trash size={14} />
              Remove
            </button>
          </div>

          <div className="flex flex-col gap-xs">
            <label className="text-label-sm text-on-surface-variant">Institution</label>
            <SuggestInput
              kind="college"
              value={edu.institution}
              onValueChange={(institution) => {
                const updated = [...content.education];
                updated[i] = { ...updated[i], institution };
                updateContent({ education: updated });
              }}
              placeholder="University name"
              className={`${FIELD} h-10 w-full px-3`}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-md">
            <div className="flex flex-col gap-xs">
              <label className="text-label-sm text-on-surface-variant">Degree</label>
              <SuggestInput
                kind="degree"
                value={edu.degree}
                onValueChange={(degree) => {
                  const updated = [...content.education];
                  updated[i] = { ...updated[i], degree };
                  updateContent({ education: updated });
                }}
                placeholder="e.g. Bachelor of Technology (B.Tech) in CSE"
                className={`${FIELD} h-10 w-full px-3`}
              />
              <DegreeFullName
                value={edu.degree ?? ""}
                onUse={(degree) => {
                  const updated = [...content.education];
                  updated[i] = { ...updated[i], degree };
                  updateContent({ education: updated });
                }}
              />
            </div>
            <div className="flex flex-col gap-xs">
              <label className="text-label-sm text-on-surface-variant">Year</label>
              <input
                type="text"
                value={edu.year}
                onChange={(e) => {
                  const updated = [...content.education];
                  updated[i] = { ...updated[i], year: e.target.value };
                  updateContent({ education: updated });
                }}
                placeholder="e.g. 2020"
                className={`${FIELD} h-10 px-3 w-full`}
              />
            </div>
            {/* Printed after the year ("· GPA 8.6/10 · First Class with
                Distinction"), as a standard résumé shows them. */}
            <div className="flex flex-col gap-xs">
              <label htmlFor={`builder-edu-gpa-${i}`} className="text-label-sm text-on-surface-variant">GPA / CGPA / %</label>
              <input
                id={`builder-edu-gpa-${i}`}
                type="text"
                value={edu.gpa ?? ""}
                onChange={(e) => {
                  const updated = [...content.education];
                  updated[i] = { ...updated[i], gpa: e.target.value };
                  updateContent({ education: updated });
                }}
                placeholder="e.g. 8.6/10 or 3.8/4.0"
                className={`${FIELD} h-10 px-3 w-full`}
              />
            </div>
            <div className="flex flex-col gap-xs">
              <label htmlFor={`builder-edu-honors-${i}`} className="text-label-sm text-on-surface-variant">Honors</label>
              <input
                id={`builder-edu-honors-${i}`}
                type="text"
                value={edu.honors ?? ""}
                onChange={(e) => {
                  const updated = [...content.education];
                  updated[i] = { ...updated[i], honors: e.target.value };
                  updateContent({ education: updated });
                }}
                placeholder="e.g. First Class with Distinction"
                className={`${FIELD} h-10 px-3 w-full`}
              />
            </div>
          </div>
        </div>
      ))}

      <button
        onClick={() =>
          updateContent({
            education: [
              ...content.education,
              { institution: "", degree: "", year: "" },
            ],
          })
        }
        className="flex items-center justify-center gap-sm px-md py-sm rounded-lg border border-dashed border-outline-variant text-primary text-label-md hover:bg-surface-container-low transition-colors"
      >
        + Add Education
      </button>
    </section>
  );
}
