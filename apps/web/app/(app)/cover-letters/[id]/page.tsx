"use client";
import { use, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Check, Copy, DownloadSimple, FloppyDisk, WarningCircle } from "@phosphor-icons/react";
import { ApiError, apiClient, isLetterChanged } from "@/lib/api-client";
import { downloadFile } from "@/lib/download";
import { EmptyState, Page, PageHeader, Panel } from "@/components/ui/Page";
import { BTN_MD, BTN_PRIMARY, BTN_SECONDARY, BTN_SM } from "@/components/ui/controls";
import { DoneNotice } from "@/components/ui/DoneNotice";
import { SkeletonCard } from "@/components/ui/SkeletonCard";
import { authUserQuery, careerProfileQuery, settled, subscriptionQuery, usePageReady } from "@/lib/reveal";
import { CoverLetterWriting } from "@/components/cover-letter/CoverLetterWriting";
import { DeleteLetter } from "@/components/cover-letter/DeleteLetter";
import { LetterPage } from "@/components/cover-letter/LetterPage";
import { Wording } from "@/components/cover-letter/Wording";
import {
  forgetUnsavedLetter, letterFileName, printedName, useLetterCost, useWriteLetter, wordingOf,
} from "@/lib/cover-letter";
import { confirmLeave, releaseLeaveWarning, useLeaveWarning } from "@/lib/use-leave-warning";
import { useNotice } from "@/lib/use-notice";
import type { CoverLetter, Resume } from "@career-copilot/types";

const LETTER_LEAVE = "This cover letter has unsaved changes. Leave without saving?";

export default function CoverLetterEditorPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [level, setLevel] = useState<number | null>(null);
  const { write, writing, error: writeError } = useWriteLetter();
  const cost = useLetterCost();
  const { notice, say } = useNotice();
  // The letter this one was written beside ("Write again").
  const other = useSearchParams().get("from");

  const letterQuery = useQuery<CoverLetter>({
    queryKey: ["coverLetter", id],
    queryFn: () => apiClient.getCoverLetter(id),
    // Poll while generation is in flight; stop once it lands on a terminal status.
    refetchInterval: (query) => (query.state.data?.status === "pending" ? 3000 : false),
    // Without this, TanStack Query pauses the interval whenever the tab
    // isn't focused/visible — generation can finish server-side while the
    // user's tabbed away, and the UI never picks it up until something else
    // (a manual reload) triggers a fresh fetch. Confirmed live: a letter sat
    // on "Generating…" for 90+ seconds while the DB already had it at
    // status=completed; a reload showed it instantly.
    refetchIntervalInBackground: true,
  });
  const { data: letter, refetch } = letterQuery;
  // Only a letter that never loaded: one dropped request behind an open
  // letter used to take the page, and the edits on it, off the screen.
  const isError = letterQuery.isError && !letter;
  const gone = letterQuery.error instanceof ApiError && letterQuery.error.status === 404;
  const status = letter?.status;
  const keptOnServer = !!letter?.saved_at;
  useEffect(() => {
    if (keptOnServer || gone) forgetUnsavedLetter(id);
  }, [keptOnServer, gone, id]);
  // A letter that couldn't be written gave its credits back.
  useEffect(() => {
    if (status === "failed") void queryClient.invalidateQueries({ queryKey: subscriptionQuery.queryKey });
  }, [status, queryClient]);

  // What the PDF heads the letter with (the API's account_contact): the
  // account's name, email and phone, and the résumé's location.
  const profileQuery = useQuery(careerProfileQuery);
  const authQuery = useQuery(authUserQuery);
  const resumesQuery = useQuery<Resume[]>({ queryKey: ["resumes"], queryFn: () => apiClient.getResumes() });
  const account = profileQuery.data?.contact;
  const onResume = resumesQuery.data?.find((r) => r.id === letter?.resume_id)?.content?.contact;
  const head = {
    name: account?.name || onResume?.name || null,
    email: authQuery.data?.email || onResume?.email || null,
    phone: account?.phone || onResume?.phone || null,
    location: onResume?.location || null,
  };

  // Seed the draft from the fetched content exactly once it arrives — never
  // re-seed on a later refetch (that would blow away unsaved edits). Tracks
  // by id so navigating from one letter to another does re-seed.
  const [seededFor, setSeededFor] = useState<string | null>(null);
  // What the server holds — the Save button reads "Saved" while the draft
  // matches it, so a click visibly lands instead of flashing back to "Save".
  const [savedContent, setSavedContent] = useState("");
  // The letter's name: after its JD, renamed in place in the heading.
  const [title, setTitle] = useState("");
  const [savedTitle, setSavedTitle] = useState("");
  // The saved_at of the version on screen: a save from it is refused when the
  // letter has been saved since in another tab or device (two tabs used to
  // overwrite each other silently, the last save winning).
  const [version, setVersion] = useState<string | null>(null);
  // That refusal: the newer save's saved_at, for "keep mine".
  const [conflict, setConflict] = useState<{ saved_at: string } | null>(null);
  useEffect(() => {
    if (letter?.status === "completed" && letter.content !== null && seededFor !== id) {
      setDraft(letter.content);
      setSavedContent(letter.content);
      setTitle(letter.title ?? "");
      setSavedTitle(letter.title ?? "");
      setVersion(letter.saved_at ?? null);
      setSeededFor(id);
    }
  }, [letter, id, seededFor]);

  // The letter — already in its editor — and the shell appear together
  // (lib/reveal). Loading a finished letter used to show the "writing"
  // animation until it arrived.
  const ready = usePageReady(
    settled(letterQuery, profileQuery, authQuery, resumesQuery) && !(letter?.status === "completed" && letter.content !== null && seededFor !== id),
  );
  const isDirty = draft !== savedContent || title.trim() !== savedTitle;
  // A generated letter is a draft: nothing keeps it but the Save button.
  const [savedNow, setSavedNow] = useState(false);
  const isSaved = !!letter?.saved_at || savedNow;

  // Leaving an unsaved draft (or unsaved edits) loses it: ask first.
  const unsaved = letter?.status === "completed" && (!isSaved || isDirty);
  // Every way out asks: refresh, closing the tab, a link (the sidebar, the
  // back link) and the browser's Back. Only refresh and close used to.
  useLeaveWarning(unsaved, LETTER_LEAVE);

  /** Writes the draft to the server; false (with the error shown) on failure. */
  async function persistDraft(over?: string): Promise<boolean> {
    const content = draft;
    const sent = title.trim();
    try {
      const saved = await apiClient.updateCoverLetter(id, content, sent || undefined, over ?? version);
      setConflict(null);
      setVersion(saved?.saved_at ?? null);
      setSavedContent(content);
      // The server may number it ("… (2)") beside the job's other letters.
      const name = saved?.title ?? sent;
      // Unless it was renamed again while this save was on its way.
      setTitle((now) => (now.trim() === sent ? name : now));
      setSavedTitle(name);
      setSavedNow(true);
      forgetUnsavedLetter(id);
      // On the list at once, not after it is fetched again.
      if (saved?.id) {
        queryClient.setQueryData<CoverLetter[]>(["coverLetters"], (list) =>
          list?.some((l) => l.id === id) ? list.map((l) => (l.id === id ? saved : l)) : list && [saved, ...list],
        );
      }
      queryClient.invalidateQueries({ queryKey: ["coverLetters"] });
      queryClient.invalidateQueries({ queryKey: ["jdCoverLetter", letter?.jd_id] });
      queryClient.invalidateQueries({ queryKey: ["coverLetter", id] });
      return true;
    } catch (e: unknown) {
      const changed = isLetterChanged(e);
      if (changed) setConflict(changed);
      else setError(e instanceof Error ? e.message : "Failed to save");
      return false;
    }
  }

  async function handleSave(over?: string) {
    setIsSaving(true);
    setError(null);
    if (await persistDraft(over)) say("Cover letter saved successfully");
    setIsSaving(false);
  }

  /** Drops this editor's changes for the version saved elsewhere. */
  async function loadSavedVersion() {
    setConflict(null);
    await queryClient.refetchQueries({ queryKey: ["coverLetter", id] });
    setSeededFor(null);
  }

  /** Writes another letter beside this one (nothing here is replaced). */
  async function handleWriteAgain(nextLevel: number) {
    if (!letter?.resume_id) return;
    if (!confirmLeave(isDirty, LETTER_LEAVE)) return;
    const next = await write({
      resumeId: letter.resume_id, jdId: letter.jd_id, level: nextLevel, sessionId: letter.tailoring_session_id,
    });
    if (!next) return;
    await releaseLeaveWarning();
    // A failed letter is nothing to come back to.
    if (letter.status === "failed") router.replace(`/cover-letters/${next}`);
    else router.push(`/cover-letters/${next}?from=${id}`);
  }

  /** The server holds both, so only edits made here are asked about. */
  async function openOther() {
    if (!other || !confirmLeave(isDirty, LETTER_LEAVE)) return;
    await releaseLeaveWarning();
    router.push(`/cover-letters/${encodeURIComponent(other)}?from=${id}`);
  }

  async function handleExportPdf() {
    setIsExporting(true);
    setError(null);
    try {
      // Rendered from the text on screen, and nothing is saved: downloading
      // is not keeping. Only Save does that.
      const { signed_url } = await apiClient.generateCoverLetterPdf(id, draft);
      // signed_url is a data: URI; fetch() on it is blocked by the CSP's
      // connect-src, so it must be decoded in place (downloadFile does).
      const fileName = letterFileName(head.name && printedName(head.name));
      await downloadFile(signed_url, fileName);
      say(`Exported as ${fileName}`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to export PDF");
    } finally {
      setIsExporting(false);
    }
  }

  async function handleDelete() {
    await apiClient.deleteCoverLetter(id);
    // Deleted on purpose: nothing left to warn about on the way out.
    forgetUnsavedLetter(id);
    queryClient.setQueryData<CoverLetter[]>(["coverLetters"], (list) => list?.filter((l) => l.id !== id));
    setSavedNow(true);
    setSavedContent(draft);
    setSavedTitle(title.trim());
    queryClient.invalidateQueries({ queryKey: ["coverLetters"] });
    queryClient.invalidateQueries({ queryKey: ["jdCoverLetter", letter?.jd_id] });
    await releaseLeaveWarning();
    router.push("/cover-letters");
  }

  async function handleCopy() {
    setError(null);
    try {
      await navigator.clipboard.writeText(draft);
      say("Letter copied");
    } catch {
      setError("The browser blocked copying. Select the text and copy it instead.");
    }
  }

  const back = { label: "Cover Letters", href: "/cover-letters" };

  if (!ready && !isError) {
    return (
      <Page>
        <PageHeader
          back={back}
          title={<span aria-hidden className="skeleton inline-block h-[0.8em] w-72 max-w-full rounded-md" />}
        />
        <SkeletonCard lines={10} />
      </Page>
    );
  }

  if (!letter) {
    return (
      <Page>
        <PageHeader back={back} title="Cover letter" />
        <Panel>
          <EmptyState
            icon={<WarningCircle size={20} />}
            title="Could not load this cover letter"
            action={
              gone ? (
                <Link href="/cover-letters" className={`${BTN_SECONDARY} ${BTN_MD}`}>
                  Back to Cover Letters
                </Link>
              ) : (
                <button type="button" onClick={() => void refetch()} disabled={letterQuery.isFetching} className={`${BTN_PRIMARY} ${BTN_MD}`}>
                  {letterQuery.isFetching ? "Loading…" : "Try again"}
                </button>
              )
            }
          >
            {gone
              ? "It may have been deleted. A letter that isn't saved is kept for a day."
              : "The connection may have dropped."}
          </EmptyState>
        </Panel>
      </Page>
    );
  }

  if (letter.status !== "completed") {
    return (
      <Page>
        <PageHeader back={back} title="Cover letter" />
        <CoverLetterWriting
          key={letter.status}
          name={letter.title ?? "Cover letter"}
          failed={letter.status === "failed"}
          retry={
            letter.resume_id
              ? { cost, busy: writing, error: writeError, onClick: () => void handleWriteAgain(letter.humanize_level) }
              : null
          }
        />
      </Page>
    );
  }

  const blank = !draft.trim();

  return (
    <Page>
      <PageHeader
        back={back}
        title={
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
            placeholder="Cover letter"
            maxLength={255}
            aria-label="Letter name"
            title="Rename this letter"
            className="-mx-2 w-[46rem] max-w-[calc(100%+1rem)] truncate rounded-lg border border-transparent bg-transparent px-[7px] font-display text-headline-xl! text-on-surface outline-none transition-colors hover:border-outline-variant focus:border-primary focus:ring-3 focus:ring-primary/15"
          />
        }
      />

      {!isSaved && (
        <p
          role="status"
          className="flex items-start gap-sm rounded-xl border border-primary/20 bg-primary-fixed/50 px-md py-sm text-body-sm text-on-surface"
        >
          <WarningCircle size={18} weight="fill" className="mt-px shrink-0 text-primary" />
          Draft, not saved. Read it through, then save it to keep it with this job.
        </p>
      )}
      {conflict && (
        <div role="alert" className="flex flex-col gap-sm rounded-xl border border-error/25 bg-error-container/50 px-md py-sm text-body-sm text-on-surface sm:flex-row sm:items-center">
          <span className="min-w-0 flex-1">
            This letter was saved in another tab or device. Saving here would replace that version.
          </span>
          <div className="flex shrink-0 gap-sm">
            <button type="button" onClick={() => void loadSavedVersion()} className={`${BTN_SECONDARY} ${BTN_SM}`}>
              Load the saved version
            </button>
            <button type="button" onClick={() => void handleSave(conflict.saved_at)} disabled={isSaving} className={`${BTN_PRIMARY} ${BTN_SM}`}>
              Keep this version
            </button>
          </div>
        </div>
      )}

      {/* The letter, with what can be done to it beside it: on a laptop the
          actions stay in view however far down the letter the reading is. On
          a phone they are one row, held at the top while the letter scrolls. */}
      <div className="cl-arrive grid grid-cols-1 items-start gap-section lg:grid-cols-[minmax(0,1fr)_312px] lg:gap-lg">
        <div className="min-w-0 max-lg:order-2">
          <LetterPage head={head} value={draft} onChange={setDraft} />
        </div>

        <div className="max-lg:contents lg:sticky lg:top-[72px] lg:flex lg:flex-col lg:gap-3">
          <div className="z-10 flex flex-col gap-sm max-lg:sticky max-lg:top-12 max-lg:order-1 max-lg:-mx-gutter max-lg:border-b max-lg:border-line max-lg:bg-surface max-lg:px-gutter max-lg:py-sm md:max-lg:top-14 lg:rounded-2xl lg:border lg:border-line lg:p-lg">
            <div className="grid grid-cols-3 gap-sm lg:grid-cols-2">
              <button
                onClick={() => void handleSave()}
                disabled={isSaving || blank || (isSaved && !isDirty)}
                aria-label={!isSaved && !isSaving ? "Save letter" : undefined}
                className={`${BTN_PRIMARY} ${BTN_MD} px-sm lg:col-span-2`}
              >
                {isSaved && !isDirty && !isSaving ? <Check size={18} /> : <FloppyDisk size={18} />}
                {isSaving ? "Saving…" : !isSaved ? <span>Save<span className="max-2xs:hidden"> letter</span></span> : isDirty ? "Save" : "Saved"}
              </button>
              <button onClick={handleExportPdf} disabled={isExporting || blank} aria-label={isExporting ? undefined : "Export PDF"} className={`${BTN_SECONDARY} ${BTN_MD} px-sm`}>
                <DownloadSimple size={16} className="shrink-0" />
                {isExporting ? "Exporting…" : <span><span className="max-sm:hidden">Export </span>PDF</span>}
              </button>
              <button onClick={handleCopy} disabled={blank} aria-label="Copy text" className={`${BTN_SECONDARY} ${BTN_MD} px-sm`}>
                <Copy size={16} className="shrink-0" />
                <span>Copy<span className="max-sm:hidden"> text</span></span>
              </button>
            </div>
            {error && <p role="alert" className="text-body-sm text-error">{error}</p>}
          </div>

          <div className="flex flex-col gap-md rounded-2xl border border-line p-md max-lg:order-3 sm:p-lg">
            <Wording value={level ?? wordingOf(letter.humanize_level)} onChange={setLevel} />
            <button
              onClick={() => void handleWriteAgain(level ?? wordingOf(letter.humanize_level))}
              disabled={writing || !letter.resume_id}
              className={`${BTN_SECONDARY} ${BTN_MD} w-full`}
            >
              {writing ? "Starting…" : `Write again · ${cost}`}
            </button>
            <p className="text-body-sm text-on-surface-variant">
              {letter.resume_id
                ? "Another version. This one isn't replaced."
                : "The resume this letter was written from has been deleted."}
            </p>
            {writeError && <p role="alert" className="text-body-sm text-error">{writeError}</p>}
            {other && (
              <button type="button" onClick={() => void openOther()} className={`${BTN_SECONDARY} ${BTN_MD} w-full`}>
                Open the other version
              </button>
            )}
          </div>

          <div className="max-lg:order-4">
            <DeleteLetter onDelete={handleDelete} />
          </div>
        </div>
      </div>
      <DoneNotice text={notice} />
    </Page>
  );
}
