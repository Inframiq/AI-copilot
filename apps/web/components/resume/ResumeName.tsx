"use client";
import { useEffect, useRef, useState } from "react";
import { PencilSimple } from "@phosphor-icons/react";
import { FIELD } from "@/components/ui/controls";
import { FOCUS_RING } from "@/lib/focus";
import { useResumeStore } from "@/stores/resume-store";

/**
 * The résumé's name as the page's title, and where it is changed: press it,
 * type, then Enter or click away. Escape, or an empty name, leaves it as it
 * was. Saved with the résumé's other edits (an unsaved tailored draft keeps
 * it until Save to JD).
 */
export function ResumeName({ name, className = "" }: { name: string; className?: string }) {
  const setTitle = useResumeStore((s) => s.setTitle);
  const [draft, setDraft] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const editing = draft !== null;

  useEffect(() => {
    if (editing) input.current?.select();
  }, [editing]);

  function finish(keep: boolean, refocus: boolean) {
    if (draft === null) return;
    if (keep && draft.trim() !== name) {
      setTitle(draft);
      useResumeStore.getState().saveNow().catch(() => {});
    }
    setDraft(null);
    if (refocus) requestAnimationFrame(() => opener.current?.focus());
  }

  if (editing) {
    return (
      <input
        ref={input}
        autoFocus
        aria-label="Resume name"
        value={draft}
        maxLength={255}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => finish(true, false)}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); finish(true, true); }
          if (e.key === "Escape") { e.stopPropagation(); finish(false, true); }
        }}
        className={`${FIELD} h-9 w-full min-w-0 max-w-[26rem] px-sm ${className}`}
      />
    );
  }

  return (
    <h1 className={`min-w-0 ${className}`}>
      <button
        ref={opener}
        type="button"
        onClick={() => setDraft(name)}
        title={`${name} - rename`}
        className={`group flex h-9 max-w-full items-center gap-xs rounded-lg px-sm text-label-md font-semibold text-on-surface transition-colors hover:bg-surface-container-low ${FOCUS_RING}`}
      >
        <span className="truncate">{name}</span>
        <PencilSimple size={14} className="shrink-0 text-outline group-hover:text-primary" />
        <span className="sr-only">Rename</span>
      </button>
    </h1>
  );
}
