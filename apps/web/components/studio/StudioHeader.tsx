"use client";
import { ArrowLeft, CircleNotch, DownloadSimple } from "@phosphor-icons/react";
import { BTN_PRIMARY } from "@/components/ui/controls";
import { FOCUS_RING } from "@/lib/focus";
import { StudioControls } from "./StudioControls";
import { BetaBadge } from "@/components/ui/BetaBadge";
import { ResumeName } from "@/components/resume/ResumeName";

export type StudioMode = "edit" | "preview" | "ats";

const MODES = ["edit", "preview", "ats"] as const;

/** Full name, and the short one a phone's header has room for. */
const MODE_LABELS: Record<StudioMode, { full: string; short: string }> = {
  edit: { full: "Edit", short: "Edit" },
  preview: { full: "Preview", short: "Preview" },
  ats: { full: "ATS score", short: "ATS" },
};

/**
 * Minimal chrome for the Studio: back, the résumé's name, the modes, save and
 * export. Two rows until a laptop has room for one.
 *
 * The document is the interface, so nothing here competes with it. Edit,
 * Preview and ATS score are separate modes because they are different jobs —
 * changing copy, checking exactly what will export, and checking how well a
 * parser reads that export.
 */
export function StudioHeader({
  title,
  mode,
  onMode,
  onBack,
  backLabel,
  onExport,
  isExporting,
  saveSlot,
}: {
  title: string;
  mode: StudioMode;
  onMode: (m: StudioMode) => void;
  onBack: () => void;
  /** Path-specific: the JD path came through the review, not the Builder. */
  backLabel: string;
  onExport: () => void;
  isExporting: boolean;
  /** Save Resume, or the JD path's Save to JD, beside Export. */
  saveSlot: React.ReactNode;
}) {
  // The ARIA tablist pattern: arrows move between tabs and wrap, and only the
  // active tab sits in the tab order. Declaring role="tab" without this tells
  // a screen-reader user to reach for keys that do nothing.
  function handleKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (index + step + MODES.length) % MODES.length;
    onMode(MODES[next]);
    const sibling = event.currentTarget.parentElement?.children[next];
    if (sibling instanceof HTMLElement) sibling.focus();
  }

  return (
    <header className="flex shrink-0 flex-wrap items-center gap-x-xs gap-y-sm border-b border-line bg-surface px-sm py-sm sm:gap-x-sm sm:px-lg lg:flex-nowrap xl:gap-x-md">
      <button
        type="button"
        onClick={onBack}
        aria-label={backLabel}
        className={`flex shrink-0 items-center gap-xs rounded-lg p-sm text-label-md text-on-surface-variant transition-colors hover:text-on-surface ${FOCUS_RING}`}
      >
        <ArrowLeft size={16} />
        {/* One row holds everything from 1024px, with the labels that give
            way first coming back as there is room: the controls' at 1280px,
            this one at 1536px. Each keeps its name via aria. */}
        <span className="hidden 2xl:inline">{backLabel}</span>
      </button>

      <ResumeName name={title} className="max-lg:flex-1 lg:min-w-[96px]" />
      <BetaBadge className="max-[419px]:hidden" />

      {/* The second row, below a laptop: what is on screen, and how it looks. */}
      <div className="flex shrink-0 items-center justify-between gap-xs max-lg:order-last max-lg:basis-full sm:gap-sm lg:ml-auto">
        <div
          role="tablist"
          aria-label="Studio mode"
          className="flex shrink-0 items-center gap-xs rounded-full bg-surface-container-low p-0.5"
        >
          {MODES.map((m, index) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              tabIndex={mode === m ? 0 : -1}
              onClick={() => onMode(m)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              aria-label={MODE_LABELS[m].full}
              className={`rounded-full px-sm sm:px-md py-xs text-label-sm transition-colors ${FOCUS_RING} ${
                mode === m
                  ? "bg-surface text-on-surface shadow-sm"
                  : "text-on-surface-variant hover:text-on-surface"
              }`}
            >
              <span className="sm:hidden">{MODE_LABELS[m].short}</span>
              <span className="hidden sm:inline">{MODE_LABELS[m].full}</span>
            </button>
          ))}
        </div>

        <StudioControls />
      </div>

      {saveSlot}

      <button
        type="button"
        onClick={onExport}
        disabled={isExporting}
        aria-label={isExporting ? "Exporting PDF" : "Export PDF"}
        className={`${BTN_PRIMARY} h-9 gap-xs! px-sm text-label-md sm:px-md`}
      >
        {isExporting ? (
          <CircleNotch size={16} className="animate-spin" />
        ) : (
          <DownloadSimple size={16} />
        )}
        {/* Both labels hold the space, so nothing beside it moves. */}
        <span className="hidden sm:grid" aria-hidden>
          <span className={`col-start-1 row-start-1 ${isExporting ? "invisible" : ""}`}>Export PDF</span>
          <span className={`col-start-1 row-start-1 ${isExporting ? "" : "invisible"}`}>Exporting</span>
        </span>
        <span className="sm:hidden" aria-hidden>Export</span>
      </button>
    </header>
  );
}
