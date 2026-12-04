"use client";
import { useCallback, useEffect } from "react";
import { Check } from "@phosphor-icons/react";
import { useResumeStore } from "@/stores/resume-store";
import { RESUME_FONT_STACKS, ensureResumeFonts } from "@/lib/resume-fonts";
import { accentReadsOnWhite, accentShowsOnWhite } from "@/lib/accent-contrast";
import { useAtRest } from "@/lib/use-at-rest";
import { FOCUS_RING } from "@/lib/focus";

// Keys must match FONT_STACKS in apps/api/app/services/pdf.py; each draws
// with the font bundled for the PDF (lib/resume-fonts). Named after the font
// it stands in for (the user, 2026-12-05): the licensed ones can't be
// embedded, so each is a free face made to its widths. `face` says which.
export const FONT_CHOICES = [
  { value: "sans", label: "Arial", face: "Liberation Sans" },
  { value: "helvetica", label: "Helvetica", face: "TeX Gyre Heros" },
  { value: "calibri", label: "Calibri", face: "Carlito" },
  // Aptos has no free equivalent, so this one is named for its look.
  { value: "aptos", label: "Aptos-style", face: "Inter" },
  { value: "modern_sans", label: "Modern Sans", face: "Lato" },
  { value: "serif", label: "Georgia", face: "Gelasio" },
  { value: "cambria", label: "Cambria", face: "Caladea" },
  { value: "garamond", label: "Garamond", face: "EB Garamond" },
  { value: "classic_serif", label: "Times New Roman", face: "Liberation Serif" },
] as const;

// Mirrors TEMPLATE_DEFAULT_ACCENT in apps/api/app/services/pdf.py — only
// used so the color picker shows the template's actual current accent
// instead of an arbitrary color when the user hasn't overridden it yet.
export const TEMPLATE_DEFAULT_ACCENT: Record<string, string> = {
  ats_clean: "#111111",
  ats_modern: "#5c6bc0",
  ats_sidebar: "#4c6178",
  ats_professional: "#1f5fbf",
  ats_minimal: "#1a1a1a",
  ats_executive: "#2f4858",
  ats_compact: "#37474f",
  ats_banner: "#1f3b73",
  ats_portrait: "#6d4c41",
  ats_technical: "#00695c",
  student_collegiate: "#1f2a44",
  student_placement: "#0b5c8a",
  ats_corporate: "#1d3a5f",
  ats_standard: "#111111",
  ats_impact: "#8a2a3b",
  student_clean: "#111111",
  student_modern: "#5c6bc0",
  student_minimal: "#1a1a1a",
  student_technical: "#00695c",
};


// Font and accent for the document on screen, read and written straight
// through resume-store. The panel body only: StudioControls owns the trigger
// and the popover around it, so this is the same content wherever it sits.
export function TypePanel() {
  const templateId = useResumeStore((s) => s.templateId);
  const fontChoice = useResumeStore((s) => s.fontChoice);
  const resumeId = useResumeStore((s) => s.resumeId);
  const savedAccent = useResumeStore((s) => s.accentColor);
  const setFontChoice = useResumeStore((s) => s.setFontChoice);
  const setAccentColor = useResumeStore((s) => s.setAccentColor);
  // The picker reports every pixel of a drag, and each colour the résumé is
  // given is a render on the server: it gets the one the picker stops on.
  const applyAccent = useCallback(
    (next: string | null) => {
      // Never onto another résumé opened meanwhile.
      if (useResumeStore.getState().resumeId === resumeId) setAccentColor(next);
    },
    [resumeId, setAccentColor],
  );
  const [accentColor, moveAccent, settleAccent] = useAtRest(savedAccent, applyAccent);
  // The specimens draw in the résumé's own fonts.
  useEffect(ensureResumeFonts, []);
  // Kept for this résumé and this colour: another light one asks again.
  const accepted = useResumeStore((s) => s.acceptedAccent);
  const choice = `${resumeId}:${accentColor}`;
  const unseen = accentColor !== null && !accentShowsOnWhite(accentColor);
  const tooLight = accentColor !== null && !accentReadsOnWhite(accentColor) && (unseen || accepted !== choice);

  return (
    <div className="flex flex-col gap-xs">

    <ul className="flex flex-col gap-xs">
      {FONT_CHOICES.map((f) => {
        const selected = f.value === fontChoice;
        return (
          <li key={f.value}>
            <button
              type="button"
              aria-pressed={selected}
              onClick={() => setFontChoice(f.value)}
              title={`Set in ${f.face}`}
              className={`flex w-full items-center justify-between rounded-xl px-sm py-sm transition-colors ${
                selected ? "bg-primary/20 text-primary" : "text-on-surface-variant hover:bg-surface-container-low"
              }`}
            >
              <span className="text-body-md" style={{ fontFamily: RESUME_FONT_STACKS[f.value] }}>
                {f.label}
              </span>
              {selected && <Check size={14} weight="bold" />}
            </button>
          </li>
        );
      })}
    </ul>

    <div className="my-xs h-px bg-outline-variant/40" />

    <label className="flex items-center justify-between gap-sm px-sm">
      <span className="text-label-sm text-on-surface-variant">Accent color</span>
      <input
        aria-label="Accent color"
        type="color"
        value={accentColor ?? TEMPLATE_DEFAULT_ACCENT[templateId] ?? "#111111"}
        onChange={(e) => moveAccent(e.target.value)}
        onBlur={settleAccent}
        className="h-8 w-8 cursor-pointer rounded-md border border-outline-variant/40 bg-transparent p-0"
      />
    </label>
    {tooLight && (
      <div role="status" className="flex flex-col gap-xs px-sm text-caption text-on-surface-variant">
        <p>
          {unseen
            ? "Too light to see on the page. The template's colour is used instead."
            : "This colour is light and may be hard to read. The template's colour is recommended."}
        </p>
        <div className="flex flex-wrap gap-xs">
          <button
            type="button"
            onClick={() => {
              moveAccent(null);
              settleAccent();
            }}
            className={`rounded-lg bg-primary px-xs py-xs text-label-sm text-on-primary hover:opacity-90 ${FOCUS_RING}`}
          >
            Use template colour
          </button>
          {!unseen && (
            <button
              type="button"
              onClick={() => {
                settleAccent();
                useResumeStore.getState().acceptAccent(choice);
              }}
              className={`rounded-lg border border-outline-variant/60 px-xs py-xs text-label-sm text-on-surface hover:bg-surface-container-low ${FOCUS_RING}`}
            >
              Use this colour
            </button>
          )}
        </div>
      </div>
    )}
    </div>
  );
}
