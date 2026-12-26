"use client";
import { useState } from "react";
import { Sheet, SheetBody } from "@/components/ui/Sheet";
import { BTN_MD, BTN_PRIMARY, BTN_SECONDARY, FIELD } from "@/components/ui/controls";

/** Asks for the line kept with a closed request, before it is closed. */
export function NoteSheet({ title, question, initial, action, busy, error, onSave, onClose }: {
  title: string;
  question: string;
  initial: string;
  action: string;
  busy: boolean;
  error: string | null;
  onSave: (note: string | null) => void;
  onClose: () => void;
}) {
  const [note, setNote] = useState(initial);
  return (
    <Sheet labelledBy="note-title" onClose={onClose} dismissible={!busy}>
      <SheetBody>
        <form
          className="flex flex-col gap-md"
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy) onSave(note.trim() || null);
          }}
        >
          <h2 id="note-title" className="pr-xl text-headline-md text-on-surface">{title}</h2>
          <label className="flex flex-col gap-xs text-body-sm text-on-surface-variant">
            {question}
            <textarea data-autofocus value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={2000} className={`${FIELD} w-full resize-y px-3 py-sm`} />
          </label>
          {error && <p role="alert" className="text-body-sm text-error">{error}</p>}
          <div className="flex justify-end gap-sm">
            <button type="button" onClick={onClose} disabled={busy} className={`${BTN_SECONDARY} ${BTN_MD}`}>Cancel</button>
            <button type="submit" disabled={busy} className={`${BTN_PRIMARY} ${BTN_MD}`}>{action}</button>
          </div>
        </form>
      </SheetBody>
    </Sheet>
  );
}
