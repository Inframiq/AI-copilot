"use client";
import { useCallback, useEffect, useState } from "react";
import { ArrowsLeftRight, ListChecks, TextB, TextItalic, TextUnderline } from "@phosphor-icons/react";
import { RICH_COMMANDS } from "@/lib/rich-text";
import { FOCUS_RING } from "@/lib/focus";

const ICON = {
  bold: TextB,
  italic: TextItalic,
  underline: TextUnderline,
} as const;

/**
 * Bold / italic / underline for the document being edited.
 *
 * Built on execCommand, which is deprecated and still the only thing that
 * applies formatting to an arbitrary selection inside contenteditable — and,
 * verified in Chromium, the only part of it we need works on a selection
 * inside a shadow root, which is where the résumé lives.
 *
 * Each button reflects queryCommandState, so a caret inside bold text shows
 * Bold pressed and clicking it removes the bold rather than adding more.
 */
export function FormatToolbar({
  className = "",
  orientation = "vertical",
  onReplacePoint,
  onChoosePoints,
}: {
  className?: string;
  /** The caret is in a point: Replace it (Choose points with it unticked). */
  onReplacePoint?: () => void;
  /** The caret is in a job or a project: Choose its points. */
  onChoosePoints?: () => void;
  /** Vertical in the page's side gutter; horizontal above the page where
   * there is no gutter (below xl, phones included). */
  orientation?: "vertical" | "horizontal";
}) {
  const [active, setActive] = useState<Record<string, boolean>>({});

  const refresh = useCallback(() => {
    if (typeof document.queryCommandState !== "function") return;
    const next: Record<string, boolean> = {};
    for (const { command } of RICH_COMMANDS) {
      try {
        next[command] = document.queryCommandState(command);
      } catch {
        // Firefox throws rather than returning false when there is no
        // editable selection; an unset button is the honest answer.
        next[command] = false;
      }
    }
    setActive(next);
  }, []);

  useEffect(() => {
    document.addEventListener("selectionchange", refresh);
    return () => document.removeEventListener("selectionchange", refresh);
  }, [refresh]);

  function apply(command: string) {
    document.execCommand(command);
    // The selection has not moved, so no selectionchange fires — without this
    // the button would not show the state it just produced.
    refresh();
  }

  return (
    <div
      role="toolbar"
      aria-label="Text formatting"
      aria-orientation={orientation}
      className={`flex ${orientation === "vertical" ? "flex-col" : "flex-row"} gap-xs rounded-2xl border border-outline-variant/30 bg-surface p-xs ${className}`}
    >
      {RICH_COMMANDS.map(({ command, label, shortcut }) => {
        const Icon = ICON[command];
        const pressed = !!active[command];
        return (
          <button
            key={command}
            type="button"
            aria-label={`${label} (${shortcut})`}
            title={`${label} · ${shortcut}`}
            aria-pressed={pressed}
            // The caret must survive the click, or there is no selection left
            // for execCommand to act on.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => apply(command)}
            className={`flex h-8 w-8 items-center justify-center rounded-xl transition-colors ${FOCUS_RING} ${
              pressed
                ? "bg-primary text-on-primary"
                : "text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface"
            }`}
          >
            <Icon size={16} weight={pressed ? "bold" : "regular"} />
          </button>
        );
      })}
      {(onReplacePoint || onChoosePoints) && (
        <>
          <span
            aria-hidden
            className={orientation === "vertical" ? "mx-auto my-0.5 h-px w-5 bg-outline-variant/60" : "mx-0.5 my-auto h-5 w-px bg-outline-variant/60"}
          />
          {onReplacePoint && (
            <PointAction orientation={orientation} label="Replace" title="Replace this point" onClick={onReplacePoint}>
              <ArrowsLeftRight size={16} />
            </PointAction>
          )}
          {onChoosePoints && (
            <PointAction orientation={orientation} label="Choose points" title="Choose this entry's points" onClick={onChoosePoints}>
              <ListChecks size={16} />
            </PointAction>
          )}
        </>
      )}
    </div>
  );
}

/** Replace / Choose points beside the formatting: an icon in the gutter's
 * vertical bar, icon and label in the bar above the page. */
function PointAction({
  orientation,
  label,
  title,
  onClick,
  children,
}: {
  orientation: "vertical" | "horizontal";
  label: string;
  title: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  const vertical = orientation === "vertical";
  return (
    <button
      type="button"
      aria-label={title}
      title={title}
      // The caret stays in the point, so the edit in it is committed by the
      // handler rather than lost to a blur mid-click.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={`flex h-8 items-center justify-center gap-1.5 rounded-xl text-primary transition-colors hover:bg-primary-fixed ${FOCUS_RING} ${
        vertical ? "w-8" : "px-2.5 text-label-sm font-semibold"
      }`}
    >
      {children}
      {!vertical && <span>{label}</span>}
    </button>
  );
}
