"use client";
import { ArrowClockwise, ArrowLeft, CircleNotch, DownloadSimple } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/lib/focus";
import { StudioControls } from "./StudioControls";
import { BetaBadge } from "@/components/ui/BetaBadge";

export type StudioMode = "edit" | "preview" | "ats";

const MODES = ["edit", "preview", "ats"] as const;

/** Full name, and the short one a phone's header has room for. */
const MODE_LABELS: Record<StudioMode, { full: string; short: string }> = {
  edit: { full: "Edit", short: "Edit" },
  preview: { full: "Preview", short: "Preview" },
  ats: { full: "ATS score", short: "ATS" },
};

/**
 * Minimal chrome for the Studio: back, the modes, export.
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
  onRefresh,
  isRefreshing,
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
  /** Re-render the document from the server. The preview already refetches
   *  on every change that affects it, so this is for the times the user
   *  wants to see the new template land rather than trust that it did —
   *  most of all right after switching templates. */
  onRefresh?: () => void;
  isRefreshing?: boolean;
  /** The JD path's "Save to JD" control, beside Export. */
  saveSlot?: React.ReactNode;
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
    <header className="flex shrink-0 items-center gap-sm lg:gap-md xl:gap-lg border-b border-outline-variant/30 bg-surface px-sm sm:px-lg py-sm">
      <button
        type="button"
        onClick={onBack}
        aria-label={backLabel}
        className={`flex shrink-0 items-center gap-xs rounded-lg p-sm -m-sm text-label-md text-on-surface-variant transition-colors hover:text-on-surface ${FOCUS_RING}`}
      >
        <ArrowLeft size={16} />
        {/* Back, the modes, the controls, Save to JD and Export fit a laptop
            only from 1280px with every label; below that the labels collapse
            to their icons (Back first, then Save and Export below 1024px)
            and keep their names via aria. They used to run past a 1024px
            screen, Export half off it. */}
        <span className="hidden xl:inline">{backLabel}</span>
      </button>

      <h1 className="hidden sm:block lg:hidden xl:block truncate text-label-md font-semibold text-on-surface">{title}</h1>
      <BetaBadge className="max-[419px]:hidden" />

      <div
        role="tablist"
        aria-label="Studio mode"
        className="ml-auto flex shrink-0 items-center gap-xs rounded-full bg-surface-container-low p-0.5"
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

      {onRefresh && (
        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          aria-label="Refresh preview"
          title="Refresh preview"
          className={`flex h-9 shrink-0 items-center gap-xs rounded-xl px-xs sm:px-sm max-[359px]:hidden text-label-sm text-on-surface-variant transition-colors hover:bg-surface-container-low hover:text-on-surface disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`}
        >
          <ArrowClockwise size={16} className={isRefreshing ? "animate-spin" : undefined} />
          <span className="hidden xl:inline">Refresh</span>
        </button>
      )}

      {saveSlot}

      <button
        type="button"
        onClick={onExport}
        disabled={isExporting}
        aria-label="Export PDF"
        className={`flex shrink-0 items-center gap-xs rounded-xl bg-primary px-sm sm:px-md py-sm text-label-md text-on-primary transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`}
      >
        {isExporting ? (
          <CircleNotch size={16} className="animate-spin" />
        ) : (
          <DownloadSimple size={16} />
        )}
        <span className="hidden lg:inline">Export PDF</span>
      </button>
    </header>
  );
}
