"use client";
import { BTN_MD, BTN_PRIMARY } from "@/components/ui/controls";
import { hasBody } from "@/lib/resume-minimum";
import { isResumeLimitCancelled } from "@/stores/resume-limit-store";
import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient, skipToken } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { CircleNotch, FileDashed, WarningCircle } from "@phosphor-icons/react";
import { ApiError, apiClient } from "@/lib/api-client";
import { useResumeStore } from "@/stores/resume-store";
import { useHydratedResume } from "@/lib/use-hydrated-resume";
import { FOCUS_RING } from "@/lib/focus";
import { useTailoringStore } from "@/stores/tailoring-store";
import { UNDO_MS, editEntryField, readField, removeEntry, restoreEntry, writeField, type RemovedEntry } from "@/lib/field-path";
import { roleChecked, roleChecks } from "@/lib/role-check";
import { SummaryCostNote } from "@/components/resume/SummaryCostNote";
import { WRITE_SUMMARY_CREDITS, summaryWillBeWritten, writeMissingSummary } from "@/lib/missing-summary";
import { writeSkillGroup } from "@/lib/skill-groups";
import { downloadFile, resumeFileName } from "@/lib/download";
import { ResumeCanvas, type CaretAt, type DateTarget, type LinkTarget } from "@/components/studio/ResumeCanvas";
import { StudioAtsScore } from "@/components/studio/StudioAtsScore";
import { MonthYearSheet } from "@/components/ui/MonthYearPicker";
import { LinkEditor } from "@/components/studio/LinkEditor";
import { FormatToolbar } from "@/components/studio/FormatToolbar";
import { PageMeter } from "@/components/studio/PageMeter";
import { StudioHeader, type StudioMode } from "@/components/studio/StudioHeader";
import { PhotoPrompt } from "@/components/resume/PhotoPrompt";
import { CanvasNotice } from "@/components/studio/CanvasNotice";
import { SaveButton } from "@/components/studio/SaveButton";
import { DoneNotice } from "@/components/resume/DoneNotice";
import { NextSteps } from "@/components/studio/NextSteps";
import { PrepQuestionsOffer } from "@/components/interview/PrepQuestionsOffer";
import { offerPrepQuestions } from "@/stores/prep-questions-store";
import { confirmLeave, releaseLeaveWarning, useLeaveWarning } from "@/lib/use-leave-warning";
import { useResumeSave, useSavedOnLeave } from "@/lib/use-resume-save";
import { commitActiveEdit } from "@/lib/commit-active-edit";
import { PRICING } from "@/lib/pricing";
import { careerProfileQuery, subscriptionQuery } from "@/lib/reveal";
import { pointPool, withChosenPoints } from "@/lib/point-pool";
import { ChoosePointsDialog } from "@/components/studio/ChoosePointsDialog";
import type { AtsReport, ResumeContent, Subscription } from "@career-copilot/types";

const REMOVED_LABEL: Record<string, string> = { experience: "Job", projects: "Project", education: "Education entry" };

const DRAFT_LEAVE = "This tailored résumé isn't saved. Leave without saving? Save to JD keeps it with the job.";
const UNSAVED_LEAVE = "The latest changes couldn't be saved. Leave without them?";

/**
 * The Resume Studio: the document is the interface.
 *
 * Both this and the Builder read the same stores, so moving between them
 * keeps every edit — there is no separate Studio state to synchronise.
 */
export default function StudioPreviewPage({
  params,
}: {
  params: Promise<{ resumeId: string }>;
}) {
  const { resumeId } = use(params);
  const router = useRouter();
  // The store is shared with the Builder but only the Builder used to fill
  // it, so opening this link directly showed an empty page.
  // allowDraft: the review's Apply lands here with an unsaved tailored draft.
  const { resume, isLoading: isLoadingResume, isError: resumeFailed } = useHydratedResume(resumeId, {
    allowDraft: true,
  });
  const queryClient = useQueryClient();
  const draftJdId = useResumeStore((s) => s.draftJdId);
  const storeTitle = useResumeStore((s) => s.title);
  const { notice, say, save } = useResumeSave();
  const isSaving = useResumeStore((s) => s.isSaving);
  // Edits to a saved résumé that the server doesn't hold yet: queued for
  // autosave, being written, or refused (storeSaveError says why).
  const unsavedEdits = useResumeStore((s) => s.draftJdId === null && s.isDirty);
  const storeSaveError = useResumeStore((s) => (s.draftJdId === null ? s.saveError : null));
  const content = useResumeStore((s) => s.content);
  const templateId = useResumeStore((s) => s.templateId);
  const lineSpacing = useResumeStore((s) => s.lineSpacing);
  const paragraphSpacing = useResumeStore((s) => s.paragraphSpacing);
  const fontChoice = useResumeStore((s) => s.fontChoice);
  const accentColor = useResumeStore((s) => s.accentColor);
  const headingSizeDelta = useResumeStore((s) => s.headingSizeDelta);
  const bodySizeDelta = useResumeStore((s) => s.bodySizeDelta);
  const pageSize = useResumeStore((s) => s.pageSize);
  const updateContent = useResumeStore((s) => s.updateContent);
  // The JD path reached the Studio through the review, not the Builder, so
  // "Back" must retrace that route. The Builder itself is not offered on this
  // path at all: those six sections belong to a résumé built there, and this
  // journey is about tailoring one that already exists.
  const jdId = useTailoringStore((s) => s.jdId);
  const jdText = useTailoringStore((s) => s.jdText);
  const fromJd = !!jdId || !!jdText.trim();
  // The résumé whose review, choices and all, is still in memory.
  const reviewOf = useTailoringStore((s) => (s.pendingContent ? s.runResumeId : null));
  const [mode, setMode] = useState<StudioMode>("edit");
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [summaryAdded, setSummaryAdded] = useState(false);
  const [pages, setPages] = useState(1);
  const [saveError, setSaveError] = useState<string | null>(null);
  // After Save to JD or Export: the cover letter and interview questions as
  // the next step, instead of a way back. Carried in the URL across the
  // switch to the saved copy, which is a new page.
  const searchParams = useSearchParams();
  const [done, setDone] = useState<"saved" | "exported" | null>(null);
  useEffect(() => {
    const d = searchParams.get("done");
    if (d !== "saved" && d !== "exported") return;
    setDone(d);
    // Read once, then dropped, so a refresh doesn't bring the bar back.
    const url = new URL(window.location.href);
    url.searchParams.delete("done");
    window.history.replaceState(window.history.state, "", url.pathname + url.search);
  }, [searchParams]);

  // The JD this Studio is working for: a draft's, or the analyzer's. Its
  // tailored_resume_id says whether the résumé open here is the saved one.
  // The JD whose saved copy this is, found from the résumé itself: opened
  // from the dashboard or search, or after analyzing another job, the
  // analyzer's JD is some other job's, and Save to JD went missing.
  const { data: jds } = useQuery({
    queryKey: ["jds"],
    queryFn: () => apiClient.getJds(),
    enabled: !draftJdId,
  });
  const ownJdId = jds?.find((j) => j.tailored_resume_id === resumeId)?.id ?? null;
  const linkedJdId = draftJdId ?? ownJdId ?? jdId;
  const { data: jd } = useQuery({
    queryKey: ["jd", linkedJdId],
    queryFn: () => apiClient.getJd(linkedJdId!),
    enabled: !!linkedJdId,
  });
  const savedToJd = !draftJdId && (!!ownJdId || (!!jd && jd.tailored_resume_id === resumeId));
  // A job's saved copy keeps its name when the job is tailored again: saving
  // the new draft replaces it, and used to take back a name the user gave it.
  const { data: resumes } = useQuery({
    queryKey: ["resumes"],
    queryFn: () => apiClient.getResumes(),
    enabled: !!draftJdId && !!jd?.tailored_resume_id,
    staleTime: 2 * 60 * 1000,
  });
  const person = content?.contact?.name?.trim();
  const draftName =
    resumes?.find((r) => r.id === jd?.tailored_resume_id && !r.is_master)?.title ??
    [person ? `${person}'s Resume` : "Tailored Resume", jd?.title].filter(Boolean).join(" - ").slice(0, 255);
  const title = storeTitle ?? (draftJdId ? draftName : resume?.title ?? "Resume");
  // The Builder's own Preview button came here: Back goes there, whatever
  // job the analyzer is still on.
  const fromBuilder = !draftJdId && searchParams.get("from") === "builder";
  const job = searchParams.get("job");
  const savedReview = reviewOf && linkedJdId === jdId ? `/studio/${reviewOf}/review` : null;

  // Typing in a point reaches the résumé only when the point loses focus,
  // so until then the store reads saved. Save to JD must not say "Saved"
  // over words still being typed: any input in the document counts as
  // unsaved until the edit is committed (content changes) or the point is
  // left. Input events cross the canvas's shadow root.
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const onInput = (event: Event) => {
      if (event.composedPath().some((n) => n instanceof HTMLElement && n.hasAttribute("data-canvas"))) {
        setTyping(true);
      }
    };
    const onLeave = () => setTyping(false);
    document.addEventListener("input", onInput, true);
    document.addEventListener("focusout", onLeave, true);
    return () => {
      document.removeEventListener("input", onInput, true);
      document.removeEventListener("focusout", onLeave, true);
    };
  }, []);

  // "Choose points" on a job or project: the entry's path while open. Its
  // pool is the profile, the résumé this was tailored from, and the JD's
  // latest run, loaded only once it is asked for.
  const [choosing, setChoosing] = useState<string | null>(null);
  // Opened from a point's Replace: that point's text.
  const [replacing, setReplacing] = useState<string | undefined>(undefined);
  // Where the caret is in a job or project: the toolbar's Replace and
  // Choose points act on it.
  const [caret, setCaret] = useState<CaretAt | null>(null);
  const chooseFor = useCallback((path: string) => {
    // Typing still in a field reaches the résumé before its points are read.
    commitActiveEdit();
    setReplacing(undefined);
    setChoosing(path);
  }, []);
  const replacePoint = useCallback((path: string) => {
    commitActiveEdit();
    const current = useResumeStore.getState().content;
    const text = current ? readField(current, path) : undefined;
    setReplacing(typeof text === "string" ? text : undefined);
    setChoosing(path.replace(/\.bullets\.\d+$/, ""));
  }, []);
  const profile = useQuery({ ...careerProfileQuery, enabled: !!choosing });
  const run = useQuery({
    queryKey: ["latestSession", linkedJdId],
    queryFn: () => apiClient.getLatestSession(linkedJdId!),
    enabled: !!choosing && !!linkedJdId,
  });
  const sourceId = run.data?.resume_id && run.data.resume_id !== resumeId ? run.data.resume_id : null;
  const source = useQuery({
    queryKey: ["resume", sourceId],
    queryFn: () => apiClient.getResume(sourceId!),
    enabled: !!choosing && !!sourceId,
  });
  const pool = useMemo(
    () =>
      choosing && content
        ? pointPool(content, choosing, {
            profile: (profile.data ?? null) as unknown as ResumeContent | null,
            original: source.data?.content ?? null,
            run: run.data ?? null,
          })
        : null,
    [choosing, content, profile.data, source.data, run.data],
  );

  // A draft lives only in memory: ask before anything drops it — a refresh,
  // closing the tab, a link (the sidebar included) or the browser's Back.
  // Only refresh and close used to ask.
  useLeaveWarning(!!draftJdId, DRAFT_LEAVE);

  useSavedOnLeave(resumeId);

  /** Saves the tailored draft as the JD's résumé, then offers to make the
   * JD's interview questions from it (they cost credits, so they are no
   * longer made unasked). Returns the saved résumé's id. Throws if the save
   * fails. */
  async function saveDraftToJd(): Promise<string> {
    const savedId = await useResumeStore.getState().saveDraftToJd(useResumeStore.getState().title ?? draftName);
    queryClient.invalidateQueries({ queryKey: ["jds"] });
    queryClient.invalidateQueries({ queryKey: ["jd", linkedJdId] });
    queryClient.invalidateQueries({ queryKey: ["jdDetails", linkedJdId] });
    queryClient.invalidateQueries({ queryKey: ["resumes"] });
    // The draft is saved: take the leave warning's extra Back entry off the
    // history before moving to the saved copy.
    await releaseLeaveWarning();
    useTailoringStore.getState().markJobDone();
    return savedId;
  }

  /** Asks whether to make the job's interview questions — once the save or
   * export it follows has finished, not over it. */
  function offerQuestions(jdForDraft: string | null) {
    if (!jdForDraft) return;
    offerPrepQuestions({
      jdId: jdForDraft,
      sessionId: useTailoringStore.getState().sessionId,
      title: jd?.title ?? "",
    });
  }

  async function handleSaveToJd() {
    setSaveError(null);
    commitActiveEdit();
    if (!useResumeStore.getState().draftJdId) {
      // The JD's own copy: its edits autosave, and this writes the ones still
      // waiting now. A refusal shows in the banner (storeSaveError), or as
      // the other-device question.
      await save();
      return;
    }
    const jdForDraft = useResumeStore.getState().draftJdId;
    try {
      const savedId = await saveDraftToJd();
      offerQuestions(jdForDraft);
      // The Studio now edits the JD's own copy, and autosaves into it.
      router.replace(`/studio/${savedId}/preview?done=saved`);
    } catch (err) {
      if (isResumeLimitCancelled(err)) return;
      setSaveError(err instanceof Error ? err.message : "Couldn't save. Please try again.");
    }
  }

  // Keyed on everything the render depends on, and every one of them sent.
  // Content and template alone meant the Type and Spacing panels changed
  // nothing on screen: no key change, so no re-render, and nothing in the
  // request either, so the server used the résumé row's saved values. The
  // template only appeared to work because its autosave usually landed
  // before the refetch its key change triggered — a race, not a design.
  const { data, isPending, isError, error, refetch, isFetching } = useQuery({
    queryKey: [
      "resumeHtml", resumeId, templateId, lineSpacing, paragraphSpacing,
      fontChoice, accentColor, headingSizeDelta, bodySizeDelta, pageSize, content,
    ],
    queryFn: () =>
      apiClient.renderResumeHtml(resumeId, {
        content: content ?? undefined,
        template_id: templateId,
        line_spacing: lineSpacing,
        paragraph_spacing: paragraphSpacing,
        font_choice: fontChoice,
        accent_color: accentColor,
        heading_size_delta: headingSizeDelta,
        body_size_delta: bodySizeDelta,
        page_size: pageSize,
      }),
    enabled: !!content,
  });

  // The ATS score tab reads the same export, so it is keyed on the same
  // things (and the plan: Premium sees more of it), and only fetched while
  // that tab is open: it is a full PDF render.
  const onScreen = {
    content: content ?? undefined,
    template_id: templateId,
    line_spacing: lineSpacing,
    paragraph_spacing: paragraphSpacing,
    font_choice: fontChoice,
    accent_color: accentColor,
    heading_size_delta: headingSizeDelta,
    body_size_delta: bodySizeDelta,
    page_size: pageSize,
  };
  const { data: subscription } = useQuery<Subscription>({ ...subscriptionQuery, enabled: mode === "ats" });
  const ats = useQuery({
    queryKey: ["resumeAtsCheck", resumeId, onScreen, linkedJdId, subscription?.plan, subscription?.status],
    queryFn: () => apiClient.atsCheck(resumeId, onScreen, linkedJdId),
    enabled: !!content && mode === "ats",
  });

  // The score costs credits, so it is made on the button and never again by
  // itself: an edit afterwards says so and offers a new one.
  // Kept in the query cache, not the page: Save to JD moves to the saved
  // copy's page, and the score paid for goes along.
  const { data: scored } = useQuery<{ resumeId: string; of: string; report: AtsReport }>({
    queryKey: ["studioAtsScore"], queryFn: skipToken, gcTime: Infinity,
  });
  const onScreenNow = mode === "ats" && scored ? JSON.stringify(onScreen) : null;
  const score = scored && (scored.resumeId === resumeId || scored.of === onScreenNow) ? scored : null;
  const [scoring, setScoring] = useState(false);
  const [scoreError, setScoreError] = useState<string | null>(null);
  const scoreBusy = useRef(false);
  async function handleScore() {
    // Held outside state: a second click lands before the button is disabled.
    if (scoreBusy.current) return;
    scoreBusy.current = true;
    setScoring(true);
    setScoreError(null);
    try {
      const { report } = await apiClient.atsScore(resumeId, onScreen);
      queryClient.setQueryData(["studioAtsScore"], { resumeId, of: JSON.stringify(onScreen), report });
    } catch (e) {
      setScoreError(e instanceof Error && e.message ? e.message : "The score didn't come back. Try again.");
    } finally {
      scoreBusy.current = false;
      setScoring(false);
      void queryClient.invalidateQueries({ queryKey: ["subscription"] });
    }
  }

  // The job, project or degree last taken off, for Undo; the timer is the
  // notice's, so a later one is never cut short by an earlier.
  const [removed, setRemoved] = useState<RemovedEntry | null>(null);
  useEffect(() => {
    if (!removed) return;
    const timer = setTimeout(() => setRemoved(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [removed]);

  const handleRemoveEntry = useCallback(
    (path: string) => {
      const current = useResumeStore.getState().content;
      if (!current) return;
      const result = removeEntry(current, path);
      if (!result.removed) return;
      updateContent(result.content);
      setRemoved(result.removed);
    },
    [updateContent],
  );

  function handleUndoRemove() {
    const current = useResumeStore.getState().content;
    if (current && removed) updateContent(restoreEntry(current, removed));
    setRemoved(null);
  }

  const handleEdit = useCallback(
    (path: string, value: string | string[]) => {
      const current = useResumeStore.getState().content;
      if (!current) return;
      // writeField ignores a path that no longer resolves, so a stale
      // data-field from an earlier render cannot corrupt the résumé.
      const skills = writeSkillGroup(current, path, value);
      if (skills) {
        updateContent(skills);
        return;
      }
      // An edited role is a checked one (lib/role-check).
      const result = editEntryField(roleChecked(current, path), path, value);
      updateContent(result.content);
      if (result.removed) setRemoved(result.removed);
    },
    [updateContent],
  );

  const handleKeepRole = useCallback(
    (path: string) => {
      const current = useResumeStore.getState().content;
      if (current) updateContent(roleChecked(current, path));
    },
    [updateContent],
  );

  const [editingLink, setEditingLink] = useState<LinkTarget | null>(null);
  // A date on the résumé is picked, not typed (lib/month-year).
  const [editingDate, setEditingDate] = useState<DateTarget | null>(null);
  const closeDatePicker = useCallback(() => setEditingDate(null), []);
  const closeLinkEditor = useCallback(() => setEditingLink(null), []);

  function handleSaveLink(url: string) {
    const current = useResumeStore.getState().content;
    if (editingLink && current) {
      // createLeaf: a project that had no link yet has no key for it either.
      const withUrl = writeField(current, editingLink.path, url, { createLeaf: true });
      // A label saved before the PDF stopped printing them is cleared on the
      // way: it no longer shows anywhere.
      updateContent(writeField(withUrl, `${editingLink.path}_label`, "", { createLeaf: true }));
    }
    setEditingLink(null);
  }

  function handleRemoveLink() {
    const current = useResumeStore.getState().content;
    if (editingLink && current) {
      // Blank, not deleted: the templates show a link only when it has an
      // address, and the key stays for writeField to find next time.
      const withoutUrl = writeField(current, editingLink.path, "");
      updateContent(writeField(withoutUrl, `${editingLink.path}_label`, "", { createLeaf: true }));
    }
    setEditingLink(null);
  }

  async function handleExport() {
    commitActiveEdit();
    setIsExporting(true);
    setExportError(null);
    setSummaryAdded(false);
    try {
      // A résumé goes out with a professional summary: a missing one is
      // written and shown first, and the next Export sends it.
      const now = useResumeStore.getState().content;
      // A résumé of just the header doesn't go out (lib/resume-minimum), and
      // isn't sent to have a summary written from nothing.
      if (!hasBody(now)) {
        setExportError("Nothing below the header yet. Add a summary, skills and a job or education first.");
        return;
      }
      const summary = now ? await writeMissingSummary(resumeId, now) : null;
      if (summary) {
        updateContent({ summary });
        setSummaryAdded(true);
        queryClient.invalidateQueries({ queryKey: ["subscription"] });
        return;
      }
      const s = useResumeStore.getState();
      // Exporting an unsaved tailored draft means it is the version going
      // out — save it to its JD first (then, once the PDF is down, offer the
      // JD's interview questions), then export the saved copy. It used to render the draft
      // and save nothing, so the résumé that was sent existed nowhere.
      let savedFromDraft: string | null = null;
      if (s.draftJdId && s.content) {
        try {
          savedFromDraft = await saveDraftToJd();
        } catch (err) {
          if (isResumeLimitCancelled(err)) throw err;
          throw new Error(
            `couldn't save it to the job first - ${err instanceof Error ? err.message : "please try again"}`,
          );
        }
      } else if (s.isDirty) {
        // The page shows the store's content, which autosave writes only after
        // a pause; the PDF is rendered from what is saved. Flush first, or an
        // export right after an edit would miss it.
        await s.saveNow();
      }
      const { signed_url } = await apiClient.generatePdf(
        savedFromDraft ?? resumeId, useResumeStore.getState().templateId,
      );
      // Generating is not downloading: this step was lost when the old
      // workbench was removed, so the button spun and then did nothing.
      const fileName = resumeFileName(content?.contact?.name);
      await downloadFile(signed_url, fileName);
      say(`Exported as ${fileName}`);
      // The Studio now edits the JD's own copy, as after Save to JD.
      if (savedFromDraft) {
        offerQuestions(s.draftJdId);
        router.replace(`/studio/${savedFromDraft}/preview?done=exported`);
      } else {
        if (savedToJd && linkedJdId === jdId) useTailoringStore.getState().markJobDone();
        setDone("exported");
      }
    } catch (err) {
      if (isResumeLimitCancelled(err)) return;
      // Previously a bare finally: a failed export reset the button and said
      // nothing, so it read as a click that simply did not work.
      setExportError(err instanceof Error ? err.message : "Export failed. Please try again.");
    } finally {
      setIsExporting(false);
    }
  }

  function body() {
    if (!content && isLoadingResume) {
      return (
        <CanvasNotice
          tone="working"
          icon={<CircleNotch size={28} className="animate-spin" />}
          title="Opening your résumé"
          detail="Fetching the version you last saved."
        />
      );
    }
    if (!content && resumeFailed) {
      return (
        <CanvasNotice
          tone="problem"
          icon={<WarningCircle size={28} />}
          title="We couldn't open this résumé"
          detail="It may have been deleted, or the connection dropped on the way."
          action={
            <button
              type="button"
              onClick={() => router.push(`/studio/${resumeId}`)}
              className={`${BTN_PRIMARY} ${BTN_MD} mt-xs`}
            >
              Back to the Builder
            </button>
          }
        />
      );
    }
    if (!content) {
      return (
        <CanvasNotice
          icon={<FileDashed size={28} />}
          title="Nothing to preview yet"
          detail="Add your details in the Builder and your résumé will appear here."
        />
      );
    }
    if (isError) {
      // A 409 is a refusal with a reason the user can act on — most often a
      // template that needs a photo. Burying that under the generic message
      // sends them hunting for a fault that is really a one-line fix.
      const refusal = error instanceof ApiError && error.status === 409 ? error.message : null;
      return (
        <CanvasNotice
          tone="problem"
          icon={<WarningCircle size={28} />}
          title={refusal ? "This template needs something more" : "We couldn't render your résumé"}
          detail={refusal ?? "Your work is saved. This is usually temporary."}
          action={
            <button
              type="button"
              onClick={() => refetch()}
              className={`${BTN_PRIMARY} ${BTN_MD} mt-xs`}
            >
              Try again
            </button>
          }
        />
      );
    }
    if (isPending) {
      return (
        <CanvasNotice
          tone="working"
          icon={<CircleNotch size={28} className="animate-spin" />}
          title="Laying out your résumé"
          detail="Rendering the same document your PDF will contain."
        />
      );
    }
    if (mode === "ats") {
      return (
        <StudioAtsScore
          data={ats.data}
          isPending={ats.isPending}
          isError={ats.isError}
          onRetry={() => ats.refetch()}
          report={score?.report ?? null}
          changed={!!score && score.of !== onScreenNow}
          cost={subscription?.costs?.ats_check ?? PRICING.costs.atsCheck}
          scoring={scoring}
          scoreError={scoreError}
          onScore={() => void handleScore()}
          subscription={subscription}
        />
      );
    }
    return (
      <ResumeCanvas
        html={data?.html ?? ""}
        editable={mode === "edit"}
        onEdit={handleEdit}
        onEditLink={setEditingLink}
        onEditDate={setEditingDate}
        onRemoveEntry={handleRemoveEntry}
        onChoosePoints={chooseFor}
        onReplacePoint={replacePoint}
        onCaret={setCaret}
        roleChecks={roleChecks(content)}
        onKeepRole={handleKeepRole}
        pageCount={pages}
        onPageCount={setPages}
      />
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <StudioHeader
        title={title}
        mode={mode}
        onMode={setMode}
        // To the points, saved or exported since or not: applying again
        // replaces this job's saved copy. A copy opened later has no review
        // to go back to (and making one would cost credits).
        backLabel={fromBuilder ? "Back to Builder" : savedToJd && !savedReview ? "Back to Analyzer" : fromJd ? "Back to Review" : "Back to Builder"}
        onBack={async () => {
          // The page's own Back asks too: it routes in code, so neither the
          // link guard nor the browser's Back sees it.
          if (!confirmLeave(!!draftJdId, DRAFT_LEAVE)) return;
          // A saved résumé's last edits are written before leaving, not left
          // to an autosave the next page may cut off.
          commitActiveEdit();
          if (useResumeStore.getState().isDirty && !useResumeStore.getState().draftJdId) {
            const written = await useResumeStore.getState().saveNow().then(() => true, () => false);
            if (!written && !confirmLeave(true, UNSAVED_LEAVE)) return;
          }
          await releaseLeaveWarning();
          router.push(
            fromBuilder
              ? `/studio/${resumeId}${job ? `?job=${encodeURIComponent(job)}` : ""}`
              : savedToJd
              ? savedReview ?? "/jd"
              : fromJd
                ? `/studio/${resumeId}/review`
                : `/studio/${resumeId}`,
          );
        }}
        onExport={handleExport}
        isExporting={isExporting}
        saveSlot={
          linkedJdId && (draftJdId || savedToJd) ? (
            <SaveButton
              label="Save to JD"
              savedLabel="Saved to JD"
              saved={savedToJd && !unsavedEdits && !typing}
              isSaving={isSaving}
              onSave={handleSaveToJd}
            />
          ) : (
            <SaveButton label="Save Resume" savedLabel="Saved" saved={false} isSaving={isSaving} onSave={() => void save()} />
          )
        }
      />
      <PrepQuestionsOffer />
      {done && savedToJd && linkedJdId && (
        <NextSteps
          jdId={linkedJdId}
          jdTitle={jd?.title}
          resumeId={resumeId}
          done={done}
          onDismiss={() => setDone(null)}
        />
      )}
      {draftJdId && (
        <p
          role="status"
          className="flex shrink-0 items-center gap-xs border-b border-primary/20 bg-primary/5 px-lg py-sm text-caption text-on-surface"
        >
          Unsaved tailored draft{jd?.title ? ` for ${jd.title}` : ""}. Your master résumé is not
          changed - Save to JD {jd?.tailored_resume_id ? "replaces the version already saved with the job" : "keeps this version with the job"}.
        </p>
      )}
      {/* The autosave's refusals too: they used to show only in the
          Builder, so here a failed save looked saved. */}
      {(saveError ?? storeSaveError) && (
        <p
          role="alert"
          className="flex shrink-0 items-center gap-xs border-b border-error/20 bg-error-container px-lg py-sm text-caption text-on-error-container"
        >
          <WarningCircle size={14} weight="fill" />
          Couldn&apos;t save: {saveError ?? storeSaveError}
        </p>
      )}
      {/* The server rendered a stand-in because it could not fetch the photo
          on this résumé. Saying nothing is how a grey silhouette ends up in
          a PDF somebody sends to an employer. */}
      {data?.photo_placeholder && (
        <p
          role="status"
          className="flex shrink-0 items-center gap-xs border-b border-tertiary/30 bg-tertiary-container/60 px-lg py-sm text-caption text-on-tertiary-container"
        >
          <WarningCircle size={14} weight="fill" className="shrink-0" />
          <span>
            Your photo couldn&apos;t be loaded, so this shows a placeholder.{" "}
            <button
              type="button"
              onClick={() => refetch()}
              disabled={isFetching}
              className={`rounded-sm font-semibold underline ${FOCUS_RING}`}
            >
              {isFetching ? "Loading…" : "Load it again"}
            </button>
            , or re-upload it before you export.
          </span>
        </p>
      )}
      {content && !isExporting && summaryWillBeWritten(resumeId, content) && (
        <SummaryCostNote action="Exporting" className="shrink-0 border-b border-primary/20 bg-primary/5 px-lg py-sm" />
      )}
      {summaryAdded && (
        <p
          role="status"
          className="flex shrink-0 items-center gap-xs border-b border-primary/20 bg-primary/5 px-lg py-sm text-caption text-on-surface"
        >
          KripaX wrote the missing professional summary ({WRITE_SUMMARY_CREDITS} credits). Check it, then export.
        </p>
      )}
      {removed && mode === "edit" && (
        <p
          role="status"
          className="flex shrink-0 items-center gap-sm border-b border-primary/20 bg-primary/5 px-lg py-sm text-caption text-on-surface"
        >
          {REMOVED_LABEL[removed.path.split(".").at(-2) ?? ""] ?? "Entry"} removed.
          <button
            type="button"
            onClick={handleUndoRemove}
            className={`rounded-sm font-semibold text-primary hover:underline ${FOCUS_RING}`}
          >
            Undo
          </button>
        </p>
      )}
      {exportError && (
        <p
          role="alert"
          className="flex shrink-0 items-center gap-xs border-b border-error/20 bg-error-container px-lg py-sm text-caption text-on-error-container"
        >
          <WarningCircle size={14} weight="fill" />
          Couldn&apos;t export: {exportError}
        </p>
      )}
      <div className="relative flex-1 overflow-y-auto overscroll-y-contain bg-surface-container-low p-sm sm:p-xl">
        {/* In the gutter the centred page leaves. Sticky rather than fixed so
            it travels with the document. Below xl there is no gutter, so the
            same buttons sit above the page instead — phones edit too. */}
        {mode === "edit" && content && (
          <>
            <FormatToolbar
              className="sticky top-0 float-left -ml-xs hidden xl:flex"
              onReplacePoint={caret?.point ? () => replacePoint(caret.point!) : undefined}
              onChoosePoints={caret && !caret.point ? () => chooseFor(caret.entry) : undefined}
            />
            <FormatToolbar
              orientation="horizontal"
              className="sticky top-0 z-10 mx-auto mb-sm w-fit shadow-sm xl:hidden"
              onReplacePoint={caret?.point ? () => replacePoint(caret.point!) : undefined}
              onChoosePoints={caret && !caret.point ? () => chooseFor(caret.entry) : undefined}
            />
          </>
        )}
        <div className="mx-auto mb-sm w-full max-w-[793.7px]">
          <PageMeter pages={pages} tailored={!!draftJdId} />
        </div>
        {body()}
      </div>
      {editingDate && mode === "edit" && content && (
        <MonthYearSheet
          key={editingDate.path}
          title={editingDate.path.endsWith(".start") ? "Start date" : "End date"}
          // The stored value, not the shown one: an open end shows "Present"
          // but is stored blank.
          value={readField(content, editingDate.path) ?? ""}
          start={editingDate.path.endsWith(".end") ? readField(content, editingDate.path.replace(/\.end$/, ".start")) : undefined}
          allowPresent={editingDate.path.endsWith(".end")}
          onPick={(value) => handleEdit(editingDate.path, value)}
          onClose={closeDatePicker}
        />
      )}
      {pool && choosing && mode === "edit" && (
        <ChoosePointsDialog
          key={`${choosing}:${replacing ?? ""}`}
          pool={pool}
          replacing={replacing}
          loadingMore={profile.isLoading || run.isLoading || source.isLoading}
          moreFailed={profile.isError || run.isError || source.isError}
          onCancel={() => setChoosing(null)}
          onApply={(chosen) => {
            const current = useResumeStore.getState().content;
            if (current) updateContent(withChosenPoints(current, choosing, chosen));
            setChoosing(null);
          }}
        />
      )}
      {editingLink && mode === "edit" && (
        <LinkEditor
          key={editingLink.path}
          link={editingLink}
          onSave={handleSaveLink}
          onRemove={handleRemoveLink}
          onClose={closeLinkEditor}
        />
      )}
      {/* The template gallery is in this page's header, so switching onto a
          photo template happens here. Without this the switch rendered a
          refusal instead of asking for the photo. */}
      <PhotoPrompt resumeId={resumeId} />
      <DoneNotice text={notice} />
    </div>
  );
}
