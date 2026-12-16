"use client";
import { useState } from "react";
import Image from "next/image";
import { CheckCircle, MagnifyingGlassPlus } from "@phosphor-icons/react";
import { BTN_SECONDARY, BTN_SM, SEGMENTS, segment } from "@/components/ui/controls";
import { TemplatePreviewSheet } from "@/components/studio/TemplatePreviewSheet";
import { FOCUS_RING } from "@/lib/focus";
import { TEMPLATE_SET_LABELS, setOfTemplate, templatesInSet, type TemplateSet } from "@/lib/resume-templates";

const SETS: TemplateSet[] = ["student", "professional"];

/** Every template as a picture, in its two sets. The tab follows the
 *  template picked, so the one in use is always on screen. */
export function TemplatePicker({ selected, onSelect }: { selected: string; onSelect: (id: string) => void }) {
  const templateSet = setOfTemplate(selected);
  const pickerTemplates = templatesInSet(templateSet);
  // Index into pickerTemplates of the template open full size, or null.
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);

  function chooseSet(next: TemplateSet) {
    if (next === templateSet) return;
    setPreviewIndex(null);
    onSelect(templatesInSet(next)[0].id);
  }

  return (
    <>
      <section className="flex min-w-0 flex-col gap-md" aria-labelledby="template-heading">
        <div className="flex flex-wrap items-end justify-between gap-sm">
          <div>
            <h2 id="template-heading" className="text-headline-md text-on-surface">Choose a template</h2>
            <p className="text-body-sm text-on-surface-variant">Can be changed later in the Studio.</p>
          </div>
          <div role="tablist" aria-label="Template set" className={`${SEGMENTS} max-sm:w-full`}>
            {SETS.map((s) => (
              <button
                key={s}
                type="button"
                role="tab"
                aria-selected={templateSet === s}
                onClick={() => chooseSet(s)}
                className={segment(templateSet === s)}
              >
                {TEMPLATE_SET_LABELS[s]}
              </button>
            ))}
          </div>
        </div>

        <div role="tabpanel" aria-label={TEMPLATE_SET_LABELS[templateSet]} className="grid grid-cols-2 gap-x-3 gap-y-md md:grid-cols-3 md:gap-x-md xl:grid-cols-4">
          {pickerTemplates.map((t, i) => {
            const isSelected = selected === t.id;
            return (
              // The Preview button sits beside the card's own button, not
              // inside it — a button can't hold another button.
              <div key={t.id} className="group/card relative">
                <button
                  type="button"
                  onClick={() => onSelect(t.id)}
                  aria-pressed={isSelected}
                  title={t.description}
                  className={`group flex h-full w-full flex-col rounded-2xl text-left ${FOCUS_RING}`}
                >
                  <div
                    className={`relative aspect-[3/4] w-full overflow-hidden rounded-xl border bg-white transition-[border-color,box-shadow] duration-200 ${
                      isSelected
                        ? "border-primary shadow-lg ring-2 ring-primary"
                        : "border-line group-hover:border-outline group-hover:shadow-md"
                    }`}
                  >
                    <Image
                      src={`/resume-templates/${t.id}.png`}
                      alt={`${t.label} template preview`}
                      fill
                      className="object-cover object-top"
                      sizes="(max-width: 768px) 50vw, 25vw"
                    />
                    {isSelected && (
                      <CheckCircle
                        size={26}
                        weight="fill"
                        className="absolute right-2 top-2 rounded-full bg-white text-primary"
                      />
                    )}
                  </div>
                  <span
                    className={`min-w-0 truncate px-0.5 pt-sm text-label-md font-semibold ${isSelected ? "text-primary" : "text-on-surface"}`}
                  >
                    {t.label}
                  </span>
                </button>
                <div className="pointer-events-none absolute inset-x-0 top-0 flex aspect-[3/4] items-end justify-center p-sm opacity-100 transition-opacity duration-200 focus-within:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:focus-within:opacity-100 [@media(hover:hover)]:group-hover/card:opacity-100">
                  <button
                    type="button"
                    onClick={() => setPreviewIndex(i)}
                    aria-label={`Preview ${t.label} template`}
                    className={`${BTN_SECONDARY} ${BTN_SM} pointer-events-auto shadow-sm`}
                  >
                    <MagnifyingGlassPlus size={14} />
                    Preview
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {previewIndex !== null && (
        <TemplatePreviewSheet
          templates={pickerTemplates}
          index={previewIndex}
          selectedId={selected}
          onIndexChange={setPreviewIndex}
          onUse={(id) => {
            onSelect(id);
            setPreviewIndex(null);
          }}
          onClose={() => setPreviewIndex(null)}
        />
      )}
    </>
  );
}
