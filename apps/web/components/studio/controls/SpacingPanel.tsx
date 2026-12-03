"use client";
import { useCallback, useState } from "react";
import { CaretDown, CaretRight } from "@phosphor-icons/react";
import type { PageSize } from "@career-copilot/types";
import { useResumeStore } from "@/stores/resume-store";
import { useAtRest } from "@/lib/use-at-rest";

// A4 for India and Europe, Letter for the US — the ATS reference's rule.
export const PAGE_SIZES: { value: PageSize; label: string; hint: string }[] = [
  { value: "A4", label: "A4", hint: "India, Europe" },
  { value: "Letter", label: "Letter", hint: "US" },
];

// Real resume-formatting guidance (Teal, WashU Career Engagement, Hireflow —
// see the commit that introduced this) converges on: 1.0-1.15 line spacing
// within bullets/body text, 8-12pt after each section, and section-to-
// section separation running 1.5-2x that. These three presets are single
// values within (Compact, Standard) or just past (Spacious) that range,
// snapped to the sliders' step sizes (0.05 / 2px) so picking one lands
// exactly on a reachable slider position, not an in-between value the
// slider itself could never produce.
export const SPACING_PRESETS = [
  { label: "Compact", lineSpacing: 1.0, paragraphSpacing: 8 },
  { label: "Standard", lineSpacing: 1.15, paragraphSpacing: 12 },
  { label: "Spacious", lineSpacing: 1.4, paragraphSpacing: 18 },
] as const;

// A density card is judged by eye, not by its numbers — three bars drawn at
// the preset's actual line-height ratio let "Compact" vs. "Spacious" read as
// a visibly different rhythm before either is ever applied to the resume.
function DensityGlyph({ lineSpacing }: { lineSpacing: number }) {
  return (
    <span
      className="flex w-full flex-col"
      style={{ gap: `${Math.round((lineSpacing - 1) * 12 + 2)}px` }}
    >
      <span className="h-0.5 w-full rounded-full bg-on-desk/70" />
      <span className="h-0.5 w-full rounded-full bg-on-desk/70" />
      <span className="h-0.5 w-3/4 rounded-full bg-on-desk/70" />
    </span>
  );
}

// Line and paragraph spacing for the document on screen, read and written
// straight through resume-store. The panel body only: StudioControls owns the
// trigger and the popover around it.
export function SpacingPanel() {
  const resumeId = useResumeStore((s) => s.resumeId);
  const savedLine = useResumeStore((s) => s.lineSpacing);
  const savedParagraph = useResumeStore((s) => s.paragraphSpacing);
  const setSpacing = useResumeStore((s) => s.setSpacing);
  // Each spacing the résumé is given is a render on the server: a drag gives
  // it the position it stops on. The two go together, so moving one slider
  // and then the other never drops the first.
  const applySpacing = useCallback(
    (next: { line: number; paragraph: number }) => {
      // Never onto another résumé opened meanwhile.
      if (useResumeStore.getState().resumeId === resumeId) setSpacing(next.line, next.paragraph);
    },
    [resumeId, setSpacing],
  );
  const [{ line: lineSpacing, paragraph: paragraphSpacing }, moveSpacing, settleSpacing] = useAtRest(
    { line: savedLine, paragraph: savedParagraph },
    applySpacing,
  );
  const pageSize = useResumeStore((s) => s.pageSize);
  const setPageSize = useResumeStore((s) => s.setPageSize);
  const [customOpen, setCustomOpen] = useState(false);

  const activePreset = SPACING_PRESETS.find(
    (p) => p.lineSpacing === lineSpacing && p.paragraphSpacing === paragraphSpacing
  );

  return (
    <div className="flex flex-col gap-sm">

    <div className="grid grid-cols-3 gap-xs">
      {SPACING_PRESETS.map((p) => {
        const selected = p.label === activePreset?.label;
        return (
          <button
            key={p.label}
            type="button"
            onClick={() => {
              // In place of a slider's waiting position, and at once.
              moveSpacing({ line: p.lineSpacing, paragraph: p.paragraphSpacing });
              settleSpacing();
            }}
            className={`flex flex-col items-center gap-xs rounded-xl border p-sm transition-colors ${
              selected ? "border-primary bg-primary/10" : "border-outline-variant/40 hover:border-primary/40"
            }`}
          >
            <DensityGlyph lineSpacing={p.lineSpacing} />
            <span className={`text-caption ${selected ? "text-primary" : "text-on-surface-variant"}`}>
              {p.label}
            </span>
          </button>
        );
      })}
    </div>

    <button
      type="button"
      onClick={() => setCustomOpen((o) => !o)}
      aria-expanded={customOpen}
      className="flex items-center gap-xs text-label-sm text-on-surface-variant transition-colors hover:text-on-surface"
    >
      {customOpen ? <CaretDown size={12} /> : <CaretRight size={12} />}
      Custom
    </button>

    {customOpen && (
      <div className="flex flex-col gap-sm">
        <label className="flex flex-col gap-xs text-label-sm text-on-surface-variant">
          <span className="flex items-center justify-between">
            Line spacing
            <span className="tabular">{lineSpacing.toFixed(2)}</span>
          </span>
          <input
            aria-label="Line spacing"
            type="range"
            min={1}
            max={1.6}
            step={0.05}
            value={lineSpacing}
            onChange={(e) => moveSpacing({ line: parseFloat(e.target.value), paragraph: paragraphSpacing })}
            onPointerUp={settleSpacing}
            onBlur={settleSpacing}
            className="w-full accent-primary"
          />
        </label>
        <label className="flex flex-col gap-xs text-label-sm text-on-surface-variant">
          <span className="flex items-center justify-between">
            Paragraph spacing
            <span className="tabular">{paragraphSpacing}px</span>
          </span>
          <input
            aria-label="Paragraph spacing"
            type="range"
            min={0}
            max={24}
            step={2}
            value={paragraphSpacing}
            onChange={(e) => moveSpacing({ line: lineSpacing, paragraph: parseInt(e.target.value, 10) })}
            onPointerUp={settleSpacing}
            onBlur={settleSpacing}
            className="w-full accent-primary"
          />
        </label>
      </div>
    )}

    <div className="my-xs h-px bg-outline-variant/40" />

    <div role="radiogroup" aria-label="Paper size" className="flex flex-col gap-xs">
      <span className="px-xs text-label-sm text-on-surface-variant">Paper</span>
      <div className="grid grid-cols-2 gap-xs">
        {PAGE_SIZES.map((p) => {
          const selected = p.value === pageSize;
          return (
            <button
              key={p.value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => setPageSize(p.value)}
              className={`flex flex-col items-center rounded-xl border px-sm py-xs transition-colors ${
                selected ? "border-primary bg-primary/10" : "border-outline-variant/40 hover:border-primary/40"
              }`}
            >
              <span className={`text-label-sm ${selected ? "text-primary" : "text-on-surface"}`}>{p.label}</span>
              <span className="text-caption text-on-surface-variant">{p.hint}</span>
            </button>
          );
        })}
      </div>
    </div>
    </div>
  );
}
