"use client";
import { useEffect, useRef, useState } from "react";
import { CircleNotch, EyeSlash, Warning } from "@phosphor-icons/react";
import type { LeftOutText } from "@career-copilot/types";
import { apiClient } from "@/lib/api-client";
import { FOCUS_RING } from "@/lib/focus";
import { Sheet, SheetBody, SheetHeader } from "@/components/ui/Sheet";
import { useHeadlineConfirmStore, type HeadlineSubject } from "@/stores/headline-confirm-store";

const MAX_LENGTH = 120;

/**
 * Right after a résumé upload: "is this your headline?" — the line under the
 * name, which the parser misreads most often. The person keeps it, fixes it
 * or adds one; Skip (or closing) leaves the résumé exactly as it was read.
 * Mounted once, app-wide, in app/providers.tsx.
 */
export function HeadlineConfirmModal() {
  const resume = useHeadlineConfirmStore((s) => s.resume);
  const resolve = useHeadlineConfirmStore((s) => s.resolve);

  useEffect(() => {
    useHeadlineConfirmStore.setState((s) => ({ mounted: s.mounted + 1 }));
    return () => useHeadlineConfirmStore.setState((s) => ({ mounted: s.mounted - 1 }));
  }, []);

  if (!resume || !resolve) return null;
  return <HeadlineDialog key={resume.id} resume={resume} resolve={resolve} />;
}

function HeadlineDialog({ resume, resolve }: { resume: HeadlineSubject; resolve: (resume: HeadlineSubject) => void }) {
  const read = (resume.content.headline ?? "").trim();
  const [value, setValue] = useState(read);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const found = read.length > 0;
  const next = value.trim();
  // An upload not saved yet: the headline goes back with it, saved later.
  const draft = !resume.id;

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  async function confirm() {
    if (next === read) return resolve(resume);
    if (draft) return resolve({ ...resume, content: { ...resume.content, headline: next || undefined } });
    setSaving(true);
    setError(null);
    try {
      const saved = await apiClient.updateResume(resume.id, {
        content: { ...resume.content, headline: next || undefined },
        expected_updated_at: resume.updated_at,
      });
      resolve(saved);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save it. Try again.");
      setSaving(false);
    }
  }

  // Skip, the X, Escape or a click outside all leave the résumé as it was
  // read; not while a save is on its way.
  return (
    <Sheet
      labelledBy="headline-confirm-title"
      describedBy="headline-confirm-help"
      onClose={() => resolve(resume)}
      dismissible={!saving}
    >
      <form onSubmit={(e) => { e.preventDefault(); if (!saving) void confirm(); }}>
        <SheetBody>
          <SheetHeader
            eyebrow="Uploaded résumé"
            titleId="headline-confirm-title"
            title={found ? "Is this your headline?" : "Add a headline?"}
            descriptionId="headline-confirm-help"
          >
            {found
              ? "It's the line under your name, as read from your résumé. Fix it if it's off."
              : "None was found on your résumé. It's the line under your name: your role and what you focus on."}
          </SheetHeader>

          {resume.other_person && <OtherPersonNote resume={resume} />}
          {(resume.left_out?.length ?? 0) > 0 && <LeftOutNote items={resume.left_out!} />}

          <div>
            <label htmlFor="headline-confirm-input" className="sr-only">Headline</label>
            <input
              id="headline-confirm-input"
              ref={inputRef}
              value={value}
              onChange={(e) => { setValue(e.target.value); setError(null); }}
              maxLength={MAX_LENGTH}
              disabled={saving}
              placeholder="e.g. Supply Chain Analyst | SAP · Power BI"
              className="w-full rounded-lg border border-outline-variant/60 bg-surface px-md py-sm text-body-md text-on-surface placeholder:text-on-surface-variant/60 focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary disabled:opacity-60"
            />
            {error && <p role="alert" className="text-caption text-error pt-xs">{error}</p>}
          </div>

          <div className="flex gap-sm">
            <button
              type="button"
              onClick={() => resolve(resume)}
              disabled={saving}
              className={`flex-1 py-sm rounded-lg border border-outline-variant/50 text-label-md text-on-surface hover:bg-surface-container disabled:opacity-50 ${FOCUS_RING}`}
            >
              Skip
            </button>
            <button
              type="submit"
              disabled={saving || (!found && !next)}
              className={`flex-[1.4] inline-flex items-center justify-center gap-xs py-sm rounded-lg bg-primary text-on-primary text-label-md font-semibold hover:bg-primary-container disabled:opacity-50 ${FOCUS_RING}`}
            >
              {saving && <CircleNotch size={16} className="animate-spin motion-reduce:animate-none" />}
              {saving ? "Saving…" : next === read ? "Looks right" : draft ? "Use headline" : "Save headline"}
            </button>
          </div>
        </SheetBody>
      </form>
    </Sheet>
  );
}

const LEFT_OUT_SHOWN = 4;

/** Text the upload carried that was kept out of the read (POST parse/read-
 * upload left_out): drawn where no reader sees it, or written to an AI.
 * Listed so nothing goes missing unexplained; real content can be added
 * back by hand. */
export function LeftOutNote({ items }: { items: LeftOutText[] }) {
  const hidden = items.some((i) => i.kind === "hidden");
  const instruction = items.some((i) => i.kind === "instruction");
  const reason = [
    hidden && "text no reader can see (white, invisible, tiny or off the page)",
    instruction && "text addressed to an AI",
  ].filter(Boolean).join(" and ");
  return (
    <div role="note" aria-label="Left out of the read"
      className="flex items-start gap-sm rounded-lg border border-outline-variant/50 bg-surface-container px-md py-sm text-body-sm text-on-surface">
      <EyeSlash size={16} className="mt-[2px] shrink-0 text-on-surface-variant" aria-hidden />
      <div className="min-w-0">
        <p>This PDF had {reason}. It was left out of the read:</p>
        <ul className="mt-xs flex flex-col gap-0.5 text-caption text-on-surface-variant">
          {items.slice(0, LEFT_OUT_SHOWN).map((item, i) => (
            <li key={i} className="truncate">“{item.text}”</li>
          ))}
          {items.length > LEFT_OUT_SHOWN && <li>and {items.length - LEFT_OUT_SHOWN} more</li>}
        </ul>
      </div>
    </div>
  );
}

/** The upload looks like someone else's résumé (POST parse/read-upload
 * other_person). Said once, here; the résumé already carries the account's
 * name, email and phone either way. */
function OtherPersonNote({ resume }: { resume: HeadlineSubject }) {
  const other = resume.other_person!;
  const account = (resume.content.contact?.name ?? "").trim();
  return (
    <div role="note" aria-label="Someone else's résumé?"
      className="flex items-start gap-sm rounded-lg border border-error/30 bg-error-container/40 px-md py-sm text-body-sm text-on-surface">
      <Warning size={16} className="mt-[2px] shrink-0 text-error" aria-hidden />
      <p>
        {other.reason === "name" && other.printed_name
          ? <>Printed under another name: <strong>{other.printed_name}</strong>. </>
          : "Shares no employer or school with your profile. "}
        Each account is for one person, so this résumé uses the account&apos;s name, email and phone
        {account ? <> ({account})</> : null}.
      </p>
    </div>
  );
}
