"use client";
import { use, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { DownloadSimple, Copy, FloppyDisk, Sparkle, Check, WarningCircle } from "@phosphor-icons/react";
import { apiClient, isLetterChanged } from "@/lib/api-client";
import { downloadFile } from "@/lib/download";
import { EmptyState, Page, PageHeader, Panel } from "@/components/ui/Page";
import { BTN_MD, BTN_PRIMARY, BTN_SECONDARY, BTN_SM, PANEL } from "@/components/ui/controls";
import { SkeletonCard } from "@/components/ui/SkeletonCard";
import { usePageReady } from "@/lib/reveal";
import { HumanizeSlider } from "@/components/resume/HumanizeSlider";
import { CoverLetterWriting } from "@/components/cover-letter/CoverLetterWriting";
import { DeleteLetter } from "@/components/cover-letter/DeleteLetter";
import { confirmLeave, releaseLeaveWarning, useLeaveWarning } from "@/lib/use-leave-warning";

const LETTER_LEAVE = "This cover letter has unsaved changes. Leave without saving?";
import type { CoverLetter } from "@career-copilot/types";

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
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sliderValue, setSliderValue] = useState<number | null>(null);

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
  const { data: letter, isError, refetch } = letterQuery;

  // Defense in depth on top of refetchIntervalInBackground above — if
  // polling ever stalls for any other reason, don't leave the user staring
  // at a spinner with no way out.
  const [pollingStalled, setPollingStalled] = useState(false);
  useEffect(() => {
    setPollingStalled(false);
    if (letter?.status !== "pending") return;
    const timer = setTimeout(() => setPollingStalled(true), 20_000);
    return () => clearTimeout(timer);
  }, [letter?.status, id]);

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
    !letterQuery.isPending && !(letter?.status === "completed" && letter.content !== null && seededFor !== id),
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
    try {
      const saved = await apiClient.updateCoverLetter(id, content, title.trim() || undefined, over ?? version);
      setConflict(null);
      setVersion(saved?.saved_at ?? null);
      setSavedContent(content);
      // The server may number it ("… (2)") beside the job's other letters.
      const name = saved?.title ?? title.trim();
      setTitle(name);
      setSavedTitle(name);
      setSavedNow(true);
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
    await persistDraft(over);
    setIsSaving(false);
  }

  /** Drops this editor's changes for the version saved elsewhere. */
  async function loadSavedVersion() {
    setConflict(null);
    await queryClient.refetchQueries({ queryKey: ["coverLetter", id] });
    setSeededFor(null);
  }

  async function handleRegenerate(nextHumanizeLevel: number) {
    if (!letter || isRegenerating) return;
    if (!confirmLeave(isDirty, LETTER_LEAVE)) return;
    // The resume this letter was generated from has since been deleted —
    // regenerating needs a real resume to run the AI against, unlike
    // viewing/editing/exporting the existing letter, which only needs its
    // own already-saved content.
    if (!letter.resume_id) {
      setError("Can't regenerate - the resume this letter was written from has been deleted.");
      return;
    }
    setIsRegenerating(true);
    setError(null);
    try {
      // The backend always creates a brand-new CoverLetter row rather than
      // mutating this one, so re-fetching this id would just show the same
      // stale content. Navigate to the new letter's page instead — it
      // already handles the "pending" status with a spinner + polling.
      const { cover_letter_id } = await apiClient.generateCoverLetter(
        letter.resume_id, letter.jd_id, nextHumanizeLevel, letter.tailoring_session_id ?? undefined
      );
      await releaseLeaveWarning();
      router.push(`/cover-letters/${cover_letter_id}`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to regenerate");
    } finally {
      setIsRegenerating(false);
    }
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
      await downloadFile(signed_url, "Cover Letter.pdf");
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to export PDF");
    } finally {
      setIsExporting(false);
    }
  }

  async function handleDelete() {
    await apiClient.deleteCoverLetter(id);
    // Deleted on purpose: nothing left to warn about on the way out.
    setSavedNow(true);
    setSavedContent(draft);
    setSavedTitle(title.trim());
    queryClient.invalidateQueries({ queryKey: ["coverLetters"] });
    queryClient.invalidateQueries({ queryKey: ["jdCoverLetter", letter?.jd_id] });
    await releaseLeaveWarning();
    router.push("/cover-letters");
  }

  async function handleCopy() {
    await navigator.clipboard.writeText(draft);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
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

  if (isError || letter?.status === "failed") {
    return (
      <Page>
        <PageHeader back={back} title="Cover letter" />
        <Panel>
          <EmptyState
            icon={<WarningCircle size={20} />}
            title={isError ? "Could not load this cover letter" : "Generation failed"}
            action={
              <Link href="/cover-letters" className={`${BTN_SECONDARY} ${BTN_MD}`}>
                Back to Cover Letters
              </Link>
            }
          >
            {isError
              ? "It may have been deleted, or you may not have access to it."
              : "Try regenerating from the Cover Letters list."}
          </EmptyState>
        </Panel>
      </Page>
    );
  }

  if (!letter || letter.status === "pending") {
    return (
      <Page width="read">
        <CoverLetterWriting slow={pollingStalled} onCheck={() => refetch()} />
      </Page>
    );
  }

  return (
    <Page>
      <PageHeader
        back={back}
        title={
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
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
          actions stay in view however far down the letter the reading is. */}
      <div className="cl-arrive grid grid-cols-1 items-start gap-section lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-3">
        <div className="rounded-2xl bg-[#e9eefc] p-sm sm:p-lg xl:px-xl">
        <textarea
          value={draft}
          aria-label="Letter text"
          onChange={(e) => setDraft(e.target.value)}
          rows={20}
          className="mx-auto block min-h-[420px] w-full max-w-[46rem] resize-y rounded-lg bg-white p-md text-body-md leading-[1.7] text-on-surface shadow-md outline-none transition-shadow focus:ring-3 focus:ring-primary/30 sm:p-xl lg:min-h-[640px]"
        />
        </div>

        <div className="flex flex-col gap-section lg:sticky lg:top-lg lg:gap-3">
          <Panel bodyClassName="gap-sm">
            <button
              onClick={() => void handleSave()}
              disabled={isSaving || (isSaved && !isDirty)}
              className={`${BTN_PRIMARY} ${BTN_MD} w-full`}
            >
              {isSaved && !isDirty && !isSaving ? <Check size={18} /> : <FloppyDisk size={18} />}
              {isSaving ? "Saving…" : !isSaved ? "Save letter" : isDirty ? "Save" : "Saved"}
            </button>
            <div className="grid grid-cols-2 gap-sm">
              <button onClick={handleExportPdf} disabled={isExporting} className={`${BTN_SECONDARY} ${BTN_MD} px-sm`}>
                <DownloadSimple size={16} className="shrink-0" />
                {isExporting ? "Exporting…" : "Download PDF"}
              </button>
              <button onClick={handleCopy} className={`${BTN_SECONDARY} ${BTN_MD} px-sm`}>
                <Copy size={16} />
                {copied ? "Copied!" : "Copy Text"}
              </button>
            </div>
            {error && <p role="alert" className="text-body-sm text-error">{error}</p>}
          </Panel>

          <Panel bodyClassName="gap-md">
            <HumanizeSlider
              value={sliderValue ?? letter.humanize_level}
              onChange={setSliderValue}
              onCommit={handleRegenerate}
              disabled={isRegenerating || !letter.resume_id}
            />
            <button
              onClick={() => handleRegenerate(sliderValue ?? letter.humanize_level)}
              disabled={isRegenerating || !letter.resume_id}
              title={!letter.resume_id ? "The resume this letter was written from has been deleted" : undefined}
              className={`${BTN_SECONDARY} ${BTN_MD} w-full`}
            >
              <Sparkle size={16} className={isRegenerating ? "animate-pulse" : ""} />
              {isRegenerating ? "Regenerating…" : "Regenerate"}
            </button>
          </Panel>

          <div className="lg:px-1">
            <DeleteLetter onDelete={handleDelete} />
          </div>
        </div>
      </div>
    </Page>
  );
}
