"use client";
import { useEffect, useRef } from "react";
import { Plus, Trash, X } from "@phosphor-icons/react";
import { Sheet, SheetBody, SheetHeader } from "@/components/ui/Sheet";
import { SuggestInput } from "@/components/ui/SuggestInput";
import { repeatedAt } from "@/lib/duplicates";
import { wordCount } from "@/lib/misc-points";
import {
  PROFILE_LIMITS as L,
  SECTION_INFO,
  capEdit,
  summaryCapNote,
  wordCapNote,
  AWARD_SECTIONS,
  type LanguageEntry,
  type LineSection,
  type ProfileSections,
} from "@/lib/profile-sections";
import { SectionHeader, cardCls, inputCls, textareaCls } from "./ProfileFormParts";
import { SummaryWriter } from "@/components/resume/SummaryWriter";
import type { ResumeContent } from "@career-copilot/types";
import { OPTIONAL_INFO, type OptionalSection } from "@/lib/profile-layout";

const removeBtnCls =
  "w-8 h-8 shrink-0 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-error/10 hover:text-error transition-colors";
const addRowCls =
  "self-start flex items-center gap-xs px-md py-xs rounded-full text-label-sm font-semibold text-primary bg-primary/5 hover:bg-primary/10 transition-colors disabled:opacity-40 disabled:cursor-not-allowed";

/** A paragraph capped at `maxWords` (and the database's `maxChars`), with a
 * running count. Text over the cap from an upload stays whole and saves,
 * with a note (capEdit, wordCapNote). The summary (`summary`) takes any
 * number of words, typed or pasted, never cut: past the cap it shows a
 * warning, and the Profile's Save refuses it (summaryCapError) unless the
 * user keeps their own version with "Save my version" (`onSaveAsIs`). */
function CappedText({ id, value, onChange, maxWords, maxChars, rows, placeholder, summary = false, onSaveAsIs, saving = false, kept = false }: {
  id: string; value: string; onChange: (v: string) => void;
  maxWords: number; maxChars: number; rows: number; placeholder: string; summary?: boolean;
  onSaveAsIs?: () => void; saving?: boolean;
  /** The summary is saved as it is, past the cap: the user's own version. */
  kept?: boolean;
}) {
  const count = wordCount(value);
  return (
    <div className="flex flex-col gap-xs">
      <textarea
        id={id}
        value={value}
        onChange={(e) => onChange(summary ? e.target.value : capEdit(value, e.target.value, maxWords))}
        maxLength={maxChars}
        rows={rows}
        placeholder={placeholder}
        className={`${textareaCls} leading-relaxed`}
      />
      <span className={`self-end tabular-nums text-caption ${count > maxWords ? (summary ? "text-error" : "text-tertiary") + " font-semibold" : "text-on-surface-variant"}`}>
        {count} / {maxWords} words
      </span>
      {count > maxWords && (
        <p className={`text-caption ${summary && !kept ? "text-error" : "text-tertiary"}`}>
          {summary
            ? kept ? `Your version is kept: ${count} words, past the ${maxWords}-word standard.` : summaryCapNote(count)
            : wordCapNote(maxWords)}
        </p>
      )}
      {summary && onSaveAsIs && !kept && count > maxWords && (
        <button type="button" onClick={onSaveAsIs} disabled={saving}
          className="self-start rounded-full border border-error/40 px-md py-xs text-label-md font-semibold text-error hover:bg-error/10 transition-colors disabled:opacity-50">
          Save my version
        </button>
      )}
    </div>
  );
}

/** The always-shown Professional summary, after Contact, on every
 * Profile (lib/profile-layout). */
export function SummaryCard({ value, onChange, title = "Professional summary", onRemove, writeFrom, placeholder, onSaveAsIs, saving, kept }: {
  value: string;
  onChange: (v: string) => void;
  /** "Save my version": saves the profile with a summary past 100 words,
   * the user's own call. Shown only while it is past them. */
  onSaveAsIs?: () => void;
  saving?: boolean;
  /** The summary shown is the one saved: a long one was the user's call. */
  kept?: boolean;
  title?: string;
  /** The box's example; a student's Profile gives a student's. */
  placeholder?: string;
  /** Offered when the summary is an optional section. */
  onRemove?: () => void;
  /** The profile as a résumé, as the form holds it now (saved or not), for
   * "Generate / Regenerate with KripaX". */
  writeFrom?: () => ResumeContent;
}) {
  return (
    <section id="profile-section-summary" className={cardCls}>
      <SectionHeader
        title={title}
        info="Two or three sentences on who you are and what you do best. A résumé started from your profile opens with it."
        action={onRemove && (
          <button type="button" onClick={onRemove} aria-label={`Remove ${title} section`} title="Remove section"
            className="shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-error/10 hover:text-error transition-colors">
            <X size={16} />
          </button>
        )}
      />
      <CappedText
        id="profile-summary"
        value={value}
        onChange={onChange}
        maxWords={L.summaryWords}
        maxChars={L.summaryChars}
        summary
        onSaveAsIs={onSaveAsIs}
        saving={saving}
        kept={kept}
        rows={4}
        placeholder={placeholder ?? "Backend engineer with four years building payment APIs in Go and PostgreSQL…"}
      />
      {writeFrom && <SummaryWriter current={value} getContent={writeFrom} onUse={onChange} />}
    </section>
  );
}

function LanguagesEditor({ value, onChange }: { value: LanguageEntry[]; onChange: (v: LanguageEntry[]) => void }) {
  const set = (i: number, patch: Partial<LanguageEntry>) =>
    onChange(value.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  // A language listed twice is flagged here and dropped when the profile is
  // saved (fitProfileSections).
  const repeated = repeatedAt(value.map((l) => l.name));
  return (
    <div className="flex flex-col gap-sm">
      {value.map((lang, i) => (
        <div key={i} className="flex flex-col gap-xs">
        <div className="flex items-center gap-xs sm:gap-sm">
          <SuggestInput
            kind="language"
            aria-label={`Language ${i + 1}`}
            value={lang.name}
            onValueChange={(name) => set(i, { name })}
            exclude={value.filter((_, idx) => idx !== i).map((l) => l.name)}
            aria-invalid={repeated.has(i) || undefined}
            maxLength={L.languageChars}
            placeholder={SECTION_INFO.languages.placeholder}
            className={`${inputCls} min-w-0 flex-1 ${repeated.has(i) ? "border-error!" : ""}`}
          />
          <input
            aria-label={`Language ${i + 1} level`}
            value={lang.level}
            onChange={(e) => set(i, { level: e.target.value })}
            maxLength={L.languageChars}
            placeholder="Native, B2…"
            className={`${inputCls} min-w-0 flex-1`}
          />
          <button type="button" onClick={() => onChange(value.filter((_, idx) => idx !== i))}
            aria-label={`Remove language ${i + 1}`} className={removeBtnCls}>
            <Trash size={14} />
          </button>
        </div>
        {repeated.has(i) && <p className="text-caption text-error">Already listed.</p>}
        </div>
      ))}
      <button type="button" disabled={value.length >= L.languages}
        onClick={() => onChange([...value, { name: "", level: "" }])} className={addRowCls}>
        <Plus size={14} weight="bold" /> Add language
      </button>
    </div>
  );
}

function LinesEditor({ section, value, onChange }: {
  section: LineSection; value: string[]; onChange: (v: string[]) => void;
}) {
  const { label, placeholder, item } = SECTION_INFO[section];
  const listRef = useRef<HTMLDivElement>(null);
  const focusLast = useRef(false);
  useEffect(() => {
    if (!focusLast.current) return;
    focusLast.current = false;
    [...(listRef.current?.querySelectorAll("input") ?? [])].at(-1)?.focus();
  }, [value.length]);
  // A line listed twice is flagged here and dropped when the profile is
  // saved (fitProfileSections).
  const repeated = repeatedAt(value);
  return (
    <div ref={listRef} className="flex flex-col gap-sm">
      {value.map((line, i) => (
        <div key={i} className="flex flex-col gap-xs">
        <div className="flex items-center gap-xs sm:gap-sm">
          <input
            aria-label={`${label} ${i + 1}`}
            aria-invalid={repeated.has(i) || undefined}
            value={line}
            onChange={(e) => onChange(value.map((l, idx) => (idx === i ? e.target.value : l)))}
            onKeyDown={(e) => {
              // Enter starts the next one, as in a list.
              if (e.key === "Enter" && line.trim() && i === value.length - 1 && value.length < L.items) {
                e.preventDefault();
                focusLast.current = true;
                onChange([...value, ""]);
              }
            }}
            maxLength={L.itemChars}
            placeholder={i === 0 ? placeholder : undefined}
            className={`${inputCls} min-w-0 flex-1 ${repeated.has(i) ? "border-error!" : ""}`}
          />
          <button type="button" onClick={() => onChange(value.filter((_, idx) => idx !== i))}
            aria-label={`Remove ${item} ${i + 1}`} className={removeBtnCls}>
            <Trash size={14} />
          </button>
        </div>
        {repeated.has(i) && <p className="text-caption text-error">Already listed.</p>}
        </div>
      ))}
      <button type="button" disabled={value.length >= L.items}
        onClick={() => { focusLast.current = true; onChange([...value, ""]); }} className={addRowCls}>
        <Plus size={14} weight="bold" /> Add {item}
      </button>
    </div>
  );
}

/** One added section: its editor, and Remove to take it off the Profile.
 * Without onRemove it is pinned. */
export function ExtraSectionCard({ section, sections, onChange, onRemove, title }: {
  section: OptionalSection;
  sections: ProfileSections;
  onChange: (patch: Partial<ProfileSections>) => void;
  onRemove?: () => void;
  /** The heading, when the Profile names the section its own way. */
  title?: string;
}) {
  const { hint } = OPTIONAL_INFO[section];
  const label = title ?? OPTIONAL_INFO[section].label;
  return (
    <section id={`profile-section-${section}`} className={cardCls}>
      <SectionHeader
        title={label}
        info={hint}
        action={onRemove && (
          <button type="button" onClick={onRemove} aria-label={`Remove ${label} section`} title="Remove section"
            className="shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-error/10 hover:text-error transition-colors">
            <X size={16} />
          </button>
        )}
      />
      {section === "objective" ? (
        <CappedText
          id="profile-objective"
          value={sections.objective ?? ""}
          onChange={(v) => onChange({ objective: v })}
          maxWords={L.objectiveWords}
          maxChars={L.objectiveChars}
          rows={3}
          placeholder={SECTION_INFO.objective.placeholder}
        />
      ) : section === "awards_achievements" ? (
        <div className="flex flex-col gap-lg">
          {AWARD_SECTIONS.map((key) => (
            <div key={key} role="group" aria-labelledby={`profile-${key}-label`} className="flex flex-col gap-sm">
              <div>
                <h3 id={`profile-${key}-label`} className="text-label-md font-semibold text-on-surface">{SECTION_INFO[key].label}</h3>
                <p className="text-caption text-on-surface-variant">{SECTION_INFO[key].hint}</p>
              </div>
              <LinesEditor section={key} value={sections[key]} onChange={(v) => onChange({ [key]: v })} />
            </div>
          ))}
        </div>
      ) : section === "languages" ? (
        <LanguagesEditor value={sections.languages} onChange={(languages) => onChange({ languages })} />
      ) : (
        <LinesEditor section={section} value={sections[section]} onChange={(v) => onChange({ [section]: v })} />
      )}
    </section>
  );
}

/** "+ Add section": a full-width button, and the sheet of what's left. */
export function AddSectionButton({ options, onPick, open, setOpen }: {
  /** What's not on the Profile yet, most relevant first (lib/profile-layout:
   * a student is offered Coursework and Leadership before Languages). */
  options: readonly OptionalSection[];
  onPick: (s: OptionalSection) => void;
  open: boolean;
  setOpen: (open: boolean) => void;
}) {
  const left = options;
  if (left.length === 0) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className="w-full py-lg flex items-center justify-center gap-sm rounded-2xl border-2 border-dashed border-outline-variant/50 text-label-md font-semibold text-primary hover:border-primary/50 hover:bg-primary/5 transition-colors"
      >
        <Plus size={18} weight="bold" /> Add section
      </button>
      {open && (
        <Sheet labelledBy="add-section-title" describedBy="add-section-help" onClose={() => setOpen(false)}>
          <SheetBody>
            <SheetHeader eyebrow="My Profile" titleId="add-section-title" title="Add a section" descriptionId="add-section-help">
              Each section is printed on résumés made from your profile.
            </SheetHeader>
            <ul className="flex flex-col gap-xs">
              {left.map((s, i) => (
                <li key={s}>
                  <button
                    type="button"
                    data-autofocus={i === 0 ? true : undefined}
                    onClick={() => { onPick(s); setOpen(false); }}
                    className="w-full text-left flex items-start gap-sm rounded-xl px-md py-sm border border-outline-variant/30 hover:border-primary/40 hover:bg-primary/5 focus-visible:border-primary transition-colors outline-none"
                  >
                    <Plus size={16} weight="bold" className="mt-0.5 shrink-0 text-primary" />
                    <span className="min-w-0">
                      <span className="block text-label-md font-semibold text-on-surface">{OPTIONAL_INFO[s].label}</span>
                      <span className="block text-body-sm text-on-surface-variant">{OPTIONAL_INFO[s].hint}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </SheetBody>
        </Sheet>
      )}
    </>
  );
}
