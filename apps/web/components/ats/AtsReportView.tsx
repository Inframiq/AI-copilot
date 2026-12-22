"use client";
import { BTN_SECONDARY, BTN_SM, PANEL } from "@/components/ui/controls";
import { Check, CircleNotch, Info, LockSimple, WarningCircle } from "@phosphor-icons/react";
import type { AtsFinding, AtsReport, AtsScoreOut, Subscription } from "@career-copilot/types";
import { PremiumOffer } from "@/components/plans/PremiumOffer";
import { FOCUS_RING } from "@/lib/focus";
import { SCORE_NOTE, TONE_TEXT, areaTone, band, fixes, isUnreadable, toFix, type Fix } from "@/lib/ats-score";
import { ScoreRing } from "./ScoreRing";

export const CARD = `${PANEL} p-md sm:p-lg`;
/** The report's two columns: the verdict and its areas, then what to fix
 *  beside what passed. */
export const COLUMNS = "grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]";

/**
 * The ATS checker's report: the score and its five areas, what to fix with
 * what an ATS would lose first, what passed, and the text an ATS reads. A
 * locked result has the score alone: the rest is offered with Premium.
 */
export function AtsReportView({
  name,
  result,
  opening,
  openError,
  onOpen,
  subscription,
  onTailor,
  onAnother,
  onEdit,
  onImprove,
  improveCost,
  editCost,
  editing,
  editError,
}: {
  name: string;
  result: AtsScoreOut;
  /** Premium just bought: the full report is on its way, or failed to come. */
  opening: boolean;
  openError: string | null;
  onOpen: () => void;
  subscription?: Subscription;
  onTailor: () => void;
  onAnother: () => void;
  /** Opens the résumé in the Builder. */
  onEdit: () => void;
  /** Rewords it in Improve Resume, and the credits that takes. */
  onImprove: () => void;
  improveCost: number;
  /** What that costs, for an upload not read into KripaX yet. */
  editCost: string | null;
  editing: boolean;
  editError: string | null;
}) {
  const { report, text, page_count } = result;
  const { first, next, passed } = fixes(report);
  const unreadable = isUnreadable(report);
  const b = band(report);
  // On Free the report is the offer alone, and takes the width.
  const aside = !!report.tips?.length || passed.length > 0 || !!text;

  return (
    <div className="flex min-w-0 flex-col gap-section">
      <section aria-label="ATS score" className={COLUMNS}>
        {/* The verdict, and the two ways on. */}
        <div className="ats-stage flex min-w-0 flex-col gap-lg rounded-2xl p-md text-white sm:p-xl">
          <div className="flex items-start justify-between gap-md">
            <p className="min-w-0 text-label-md font-medium text-white/80">
              <span className="block truncate font-semibold text-white" title={name}>{name}</span>
              {page_count} {page_count === 1 ? "page" : "pages"}
            </p>
            <button
              type="button"
              onClick={onAnother}
              className={`-mr-sm -mt-xs h-9 shrink-0 rounded-lg px-3 text-label-sm font-medium text-white/85 transition-colors hover:bg-white/15 hover:text-white ${FOCUS_RING}`}
            >
              Check another
            </button>
          </div>
          <div className="my-auto flex items-center gap-md sm:gap-xl">
            <span className="shrink-0 rounded-full bg-white p-2.5 shadow-xl sm:p-3">
              <ScoreRing score={report.score} tone={b.tone} className="h-24 w-24 sm:h-36 sm:w-36" />
            </span>
            <div className="min-w-0">
              <p className="font-display text-[30px] font-semibold leading-[1.05] tracking-[-0.03em] sm:text-[44px]">{b.label}</p>
              <p className="mt-sm text-body-md text-white/85">{b.line}</p>
            </div>
          </div>
          {!unreadable && (
            <div className="flex flex-wrap gap-sm">
              <button
                type="button"
                onClick={onTailor}
                className={`inline-flex h-11 items-center justify-center whitespace-nowrap rounded-xl bg-white px-lg text-label-md font-semibold text-on-primary-fixed transition-colors hover:bg-primary-fixed max-sm:flex-1 max-sm:px-sm ${FOCUS_RING}`}
              >
                Tailor to a job
              </button>
              <button
                type="button"
                onClick={onImprove}
                disabled={editing}
                className={`inline-flex h-11 items-center justify-center whitespace-nowrap rounded-xl bg-white/15 px-lg text-label-md font-semibold text-white transition-colors hover:bg-white/25 disabled:opacity-60 max-sm:flex-1 max-sm:px-sm ${FOCUS_RING}`}
              >
                {editing ? "Opening…" : "Improve resume"}
              </button>
            </div>
          )}
          {!unreadable && (
            <p className="text-label-sm font-normal text-white/80">
              Improving rewords the weak points for review: {improveCost} credits. Or{" "}
              <button
                type="button"
                onClick={onEdit}
                disabled={editing}
                className={`tap rounded-sm font-medium text-white underline underline-offset-4 hover:no-underline disabled:opacity-60 ${FOCUS_RING}`}
              >
                fix it in the Builder
              </button>
              .{editCost && ` Either one reads the file into sections. ${editCost}`}
            </p>
          )}
          {editError && (
            <p role="alert" className="rounded-lg bg-white px-3 py-sm text-label-md text-error">{editError}</p>
          )}
        </div>
        {/* Where the marks went. */}
        <div className={`${PANEL} flex flex-col justify-between gap-lg p-md sm:p-xl`}>
          {!unreadable && <Areas report={report} />}
          <p className="text-caption font-normal text-on-surface-variant">{SCORE_NOTE}</p>
        </div>
      </section>

      <div className={aside ? `${COLUMNS} items-start` : "grid grid-cols-1"}>
      <div className="flex min-w-0 flex-col gap-3">
        {result.locked && (opening || openError || report.counts.first + report.counts.next > 0) && (
          <LockedReport
            summary={toFix(report)}
            opening={opening}
            error={openError}
            onOpen={onOpen}
            subscription={subscription}
          />
        )}
        {first.length > 0 && (
          <FixList id="fix-first" title="Fix first" lead="What an ATS would lose or misread." items={first} />
        )}
        {next.length > 0 && (
          <FixList id="improve" title="Improve" lead="What raises the score." items={next} />
        )}
        {report.counts.first + report.counts.next === 0 && (
          <section className={`${CARD} flex items-center gap-sm`}>
            <Check size={20} weight="bold" className="shrink-0 text-success" />
            <p className="text-body-md text-on-surface">Nothing to fix. Every check passed.</p>
          </section>
        )}

      </div>
      {aside && (
      <div className="flex min-w-0 flex-col gap-3">
        {!!report.tips?.length && (
          <FixList id="tips" title="Worth a look" lead="Not part of the score." items={report.tips} />
        )}

        {passed.length > 0 && (
          <section aria-labelledby="passed" className={CARD}>
            <h2 id="passed" className="text-headline-md text-on-surface">Passed · {passed.length}</h2>
            <ul className="mt-sm grid grid-cols-2 gap-x-md gap-y-xs">
              {passed.map((c) => (
                <li key={c.key} className="flex gap-xs text-caption text-on-surface-variant sm:text-body-sm">
                  <Check size={14} weight="bold" className="mt-0.5 shrink-0 text-success sm:mt-1" aria-hidden />
                  {c.label}
                </li>
              ))}
            </ul>
          </section>
        )}

        {text && <AtsText text={text} />}
      </div>
      )}
      </div>
    </div>
  );
}

/** The five areas, each as far as it got. */
function Areas({ report }: { report: AtsReport }) {
  return (
    <ul aria-label="Score by area" className="flex flex-col gap-md">
      {report.areas.map((a) => (
        <li key={a.key}>
          <div className="flex items-baseline justify-between gap-sm text-label-md">
            <span className="min-w-0 truncate font-medium text-on-surface">{a.label}</span>
            <span className="shrink-0 tabular-nums font-normal text-on-surface-variant">
              <span className="font-semibold text-on-surface">{a.points}</span>/{a.max}
            </span>
          </div>
          <div aria-hidden className={`mt-1.5 h-2 overflow-hidden rounded-full bg-surface-container ${TONE_TEXT[areaTone(report, a.key)]}`}>
            <div className="h-full rounded-full bg-current" style={{ width: `${a.score}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** The Studio's ATS tab: the score, its areas and what it means. Ring and areas side by side at
 * every width. */
export function ScoreSummary({ report }: { report: AtsReport }) {
  const b = band(report);
  const meaning = (
    <div className="min-w-0">
      <p className={`text-headline-md font-semibold ${TONE_TEXT[b.tone]}`}>{b.label}</p>
      <p className="mt-xs text-body-sm text-on-surface-variant">{b.line}</p>
    </div>
  );
  const ring = <ScoreRing score={report.score} tone={b.tone} className="h-28 w-28 sm:h-32 sm:w-32" />;
  if (isUnreadable(report)) return <div className="flex items-center gap-md sm:gap-lg">{ring}{meaning}</div>;
  return (
    <>
      <div className="flex items-center gap-md sm:gap-lg">
        {ring}
        <ul aria-label="Score by area" className="flex min-w-0 flex-1 flex-col gap-sm">
          {report.areas.map((a) => (
            <li key={a.key}>
              <div className="flex items-baseline justify-between gap-xs text-caption">
                <span className="truncate text-on-surface">{a.label}</span>
                <span className="shrink-0 tabular-nums text-on-surface-variant">
                  <span className="font-semibold text-on-surface">{a.points}</span>/{a.max}
                </span>
              </div>
              <div aria-hidden className={`mt-1 h-1.5 overflow-hidden rounded-full bg-surface-container-high ${TONE_TEXT[areaTone(report, a.key)]}`}>
                <div className="h-full rounded-full bg-current" style={{ width: `${a.score}%` }} />
              </div>
            </li>
          ))}
        </ul>
      </div>
      {meaning}
    </>
  );
}

/** The text an ATS reads, folded away until asked for. */
export function AtsText({ text }: { text: string }) {
  return (
    <details className={`${CARD} group`}>
      <summary className={`flex cursor-pointer items-center justify-between gap-sm text-headline-md text-on-surface ${FOCUS_RING}`}>
        What an ATS reads
        <span className="text-label-sm font-normal text-primary group-open:hidden">Show the text</span>
        <span className="hidden text-label-sm font-normal text-primary group-open:inline">Hide</span>
      </summary>
      <p className="mt-xs text-body-sm text-on-surface-variant">
        The text in the file, in the order software reads it. It should read top to bottom like the page.
      </p>
      <pre className="mt-sm max-h-[28rem] overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-line bg-surface-container-low p-3 font-mono text-caption leading-relaxed text-on-surface">
        {text}
      </pre>
    </details>
  );
}

/** In place of the report on Free: how much is in it, and the way to it. */
function LockedReport({ summary, opening, error, onOpen, subscription }: {
  summary: string;
  opening: boolean;
  error: string | null;
  onOpen: () => void;
  subscription?: Subscription;
}) {
  return (
    <section aria-labelledby="full-report" className={`${CARD} flex flex-col gap-md`}>
      <div className="flex items-start gap-sm">
        <LockSimple size={20} className="mt-0.5 shrink-0 text-primary" aria-hidden />
        <div className="min-w-0">
          <h2 id="full-report" className="text-headline-md text-on-surface">Full report: {summary}</h2>
          <p className="mt-xs text-body-sm text-on-surface-variant">
            Each fix with the line it is on, every check that passed, and the text an ATS reads.
          </p>
        </div>
      </div>
      {opening ? (
        <p role="status" className="flex items-center gap-sm text-body-sm text-on-surface">
          <CircleNotch size={18} className="shrink-0 animate-spin text-primary" aria-hidden />
          Opening the full report
        </p>
      ) : error ? (
        <div className="flex items-center justify-between gap-sm">
          <p role="alert" className="text-body-sm text-error">{error}</p>
          <button type="button" onClick={onOpen} className={`${BTN_SECONDARY} ${BTN_SM}`}>
            Try again
          </button>
        </div>
      ) : (
        <>
          <PremiumOffer subscription={subscription} />
          <p className="text-caption text-on-surface-variant">Opens right after the upgrade. No extra credits.</p>
        </>
      )}
    </section>
  );
}

/** "experience.1.start" → "Experience 2"; "contact.email" → "Contact". */
function place(field?: string): string | null {
  if (!field) return null;
  const [section, index] = field.split(".");
  const name = section.charAt(0).toUpperCase() + section.slice(1);
  return /^\d+$/.test(index ?? "") ? `${name} ${Number(index) + 1}` : name;
}

export function FixList({ id, title, lead, items }: {
  id: string;
  title: string;
  lead: string;
  /** `check` is the name of the check, where the list comes from a report. */
  items: (AtsFinding & Partial<Pick<Fix, "check">>)[];
}) {
  return (
    <section aria-labelledby={id} className={CARD}>
      <h2 id={id} className="text-headline-md text-on-surface">{title} · {items.length}</h2>
      <p className="text-body-sm text-on-surface-variant">{lead}</p>
      <ul className="mt-sm divide-y divide-line">
        {items.map((f, i) => {
          const error = f.level === "error";
          const label = [f.check?.label, place(f.field)].filter(Boolean).join(" · ");
          return (
            <li key={`${f.id}-${i}`} className="flex gap-sm py-sm">
              <span className={`mt-0.5 shrink-0 ${error ? "text-error" : "text-tertiary"}`} aria-hidden>
                {error ? <WarningCircle size={18} weight="fill" /> : <Info size={18} />}
              </span>
              <div className="min-w-0">
                {label && <p className="text-caption text-on-surface-variant">{label}</p>}
                <p className="text-body-sm text-on-surface sm:text-body-md">{f.message}</p>
                {f.quote && (
                  <p className="mt-xs break-words border-l-2 border-outline-variant pl-sm text-body-sm text-on-surface-variant">
                    {f.quote}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
