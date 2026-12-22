"use client";
import { useState } from "react";
import { Hash } from "@phosphor-icons/react";
import { BTN_PRIMARY, BTN_SM, FIELD } from "@/components/ui/controls";

/**
 * The question for a point with no number, and a box for the candidate's
 * real figure. "Add to point" fits that figure in (a credit); a number never
 * reaches a point any other way.
 */
export function NumberAsk({
  id,
  question,
  busy,
  disabled,
  onSubmit,
}: {
  id: string;
  question: string;
  busy: boolean;
  disabled: boolean;
  onSubmit: (figure: string) => void;
}) {
  const [figure, setFigure] = useState("");
  const ready = figure.trim().length > 0 && !disabled;
  return (
    <form
      data-testid={id}
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) onSubmit(figure.trim());
      }}
      className="flex flex-col gap-xs rounded-2xl bg-primary/5 px-sm py-sm sm:px-md"
    >
      <label htmlFor={`${id}-input`} className="flex items-start gap-xs text-body-sm font-medium text-primary">
        <Hash size={14} weight="bold" className="mt-0.5 shrink-0" />
        {question}
      </label>
      <div className="flex gap-xs">
        <input
          id={`${id}-input`}
          value={figure}
          onChange={(e) => setFigure(e.target.value)}
          maxLength={120}
          autoComplete="off"
          placeholder="Your real figure"
          className={`${FIELD} h-10 px-3 min-w-0 flex-1`}
        />
        <button
          type="submit"
          disabled={!ready}
          title="Fits your figure into this point. Uses a credit."
          className={`${BTN_PRIMARY} ${BTN_SM}`}
        >
          {busy ? "Adding…" : "Add to point"}
        </button>
      </div>
      <p className="text-caption text-on-surface-variant">
        Numbers are never assumed. Leave it empty if the real figure is not known.
      </p>
    </form>
  );
}
