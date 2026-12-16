"use client";
import { isResumeLimitCancelled } from "@/stores/resume-limit-store";
import { useLayoutEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ClipboardText,
  MagnifyingGlass,
    CheckCircle,
  WarningCircle,
  PlusCircle,
  Briefcase,
  MapPin,
  Money,
  Brain,
  UploadSimple,
  X,
  Sparkle,
  DotsThreeVertical,
  Trash,
  Check,
  FileText,
} from "@phosphor-icons/react";
import { apiClient } from "@/lib/api-client";
import { UPLOAD_COST } from "@/lib/missing-summary";
import { STANDARD_TEMPLATE } from "@/lib/resume-templates";
import { ConnectionErrorBanner } from "@/components/ui/ConnectionErrorBanner";
import { SaveAnalysisModal } from "@/components/jd/SaveAnalysisModal";
import { Sheet, SheetBody, SheetHeader } from "@/components/ui/Sheet";
import { FOCUS_RING } from "@/lib/focus";
import { MiscNotesCanvas } from "@/components/misc/MiscNotesCanvas";
import { useTailoringStore } from "@/stores/tailoring-store";
import { useResumeStore } from "@/stores/resume-store";
import { fileUnplacedPoints, type CareerProfile } from "@/lib/career-profile-client";
import { careerProfileQuery, settled, usePageReady } from "@/lib/reveal";
import { SkeletonCard } from "@/components/ui/SkeletonCard";
import { EmptyState, Page, PageHeader, Panel } from "@/components/ui/Page";
import { AnalyzeGlyph, ScoreGlyph } from "@/components/ui/glyphs";
import { BTN_ICON, BTN_MD, BTN_PRIMARY, BTN_QUIET, BTN_SECONDARY, BTN_SM, FIELD, PANEL } from "@/components/ui/controls";
import { TargetCompanyField } from "@/components/tailoring/TargetCompanyField";
import type { JobDescription, JDStatus, Resume, LearningItem } from "@career-copilot/types";
import { formatDate } from "@/lib/format-date";

const STATUS_LABEL: Record<JDStatus, string> = {
  not_applied: "Not Applied",
  applied: "Applied",
  interview: "Interview",
  final_round: "Final Round",
  offer: "Offer",
  accepted: "Accepted",
  rejected: "Rejected",
};

const STATUS_ORDER: JDStatus[] = ["not_applied", "applied", "interview", "final_round", "offer", "accepted", "rejected"];

/** The colour beside an application's status. */
const STATUS_DOT: Record<JDStatus, string> = {
  not_applied: "bg-outline-variant",
  applied: "bg-primary/50",
  interview: "bg-primary",
  final_round: "bg-primary",
  offer: "bg-success",
  accepted: "bg-success",
  rejected: "bg-error",
};

function extractInsights(text: string) {
  const lower = text.toLowerCase();
  // Seniority
  let seniority = "Not specified"; let yearsNote = "";
  const yrs = lower.match(/(\d+)\+?\s*years?\s*(?:of\s+)?(?:experience|exp)/i);
  if (yrs) yearsNote = `${yrs[1]}+ years required`;
  if (/principal|staff engineer/.test(lower)) seniority = "Principal / Staff";
  else if (/\bsenior\b|sr\./.test(lower)) seniority = "Senior Level";
  else if (/\blead\b|tech lead/.test(lower)) seniority = "Lead Level";
  else if (/junior|jr\.|entry.level/.test(lower)) seniority = "Junior Level";
  else if (/mid.level|mid level/.test(lower)) seniority = "Mid Level";
  else if (/manager|director/.test(lower)) seniority = "Management";
  // Location
  let location = "Not specified"; let locNote = "";
  if (/fully remote|100%\s*remote/.test(lower)) location = "Fully Remote";
  else if (/\bremote\b/.test(lower)) location = "Remote";
  else if (/\bhybrid\b/.test(lower)) location = "Hybrid";
  else if (/on-site|onsite|in-office/.test(lower)) location = "On-site";
  if (/united states|us only|\busa\b/.test(lower)) locNote = "US-based";
  else if (/\buk\b|united kingdom/.test(lower)) locNote = "UK-based";
  else if (/\bcanada\b/.test(lower)) locNote = "Canada-based";
  if (/\bpst\b/.test(lower)) locNote = "PST timezone preferred";
  else if (/\best\b/.test(lower)) locNote = "EST timezone preferred";
  // Compensation
  let comp = "Not disclosed"; let compNote = "Check job posting";
  const salMatch =
    text.match(/\$[\d,]+k?[\s]*(?:[-–]|to)[\s]*\$?[\d,]+k?/i) ||
    text.match(/[\d]+k\s*(?:[-–]|to)\s*[\d]+k/i) ||
    text.match(/\$[\d,]+(?:\.\d+)?[\s]*[-–]?[\s]*\$?[\d,]+(?:\.\d+)?\s*(?:\/|\s*per\s*)(?:hr|hour)/i);
  if (salMatch) { comp = salMatch[0].replace(/\s+/g, " "); compNote = "Listed salary range"; }
  else if (/competitive/i.test(text)) { comp = "Competitive"; compNote = "Exact range not disclosed"; }
  // Culture
  const vibes: string[] = [];
  if (/fast.paced/.test(lower)) vibes.push("Fast-paced");
  if (/startup/.test(lower)) vibes.push("Startup");
  if (/autonomous|self.starter/.test(lower)) vibes.push("Autonomous");
  if (/collaborative/.test(lower)) vibes.push("Collaborative");
  if (/innovative/.test(lower)) vibes.push("Innovative");
  const selfCount = (lower.match(/self.?starter/g) || []).length;
  const cultureVibe = vibes.length > 0 ? vibes.slice(0, 2).join(", ") : "Standard";
  const cultureNote = selfCount > 0 ? `Mentions "self-starter" ${selfCount}x` : vibes.length > 0 ? `${vibes.length} culture signals` : "No strong culture signals";
  return { seniority, yearsNote, location, locNote, comp, compNote, cultureVibe, cultureNote };
}

export default function JDIndexPage() {
  const router = useRouter();
  // Seed from the store's jdText, not a blank string — otherwise navigating
  // away (e.g. to Studio after Tailor) and back remounts this page with an
  // empty textarea while the analysis results below it (which read from the
  // same store) are still populated, which reads as broken/half-blank.
  // Except once that job's résumé was saved or exported: then the next job
  // starts here, and this one is in the list below.
  const [jdText, setJdText] = useState(() => (useTailoringStore.getState().jobDone ? "" : useTailoringStore.getState().jdText));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setJd = useTailoringStore((s) => s.setJd);
  const jdId = useTailoringStore((s) => s.jdId);
  const runAnalysis = useTailoringStore((s) => s.runAnalysis);
  const isAnalyzing = useTailoringStore((s) => s.isAnalyzing);
  // The profile's own analysis, not the shared fields: those follow the
  // tailored résumé once a run completes, and this panel is about the résumé
  // saved in the profile.
  const profileAnalysis = useTailoringStore((s) => s.profileAnalysis);
  const atsScore = profileAnalysis?.atsScore ?? null;
  const matchedSkills = profileAnalysis?.matchedSkills ?? [];
  const missingSkills = profileAnalysis?.missingSkills ?? [];
  const sessionId = useTailoringStore((s) => s.sessionId);
  const storedJdText = useTailoringStore((s) => s.jdText);
  const storeResumeId = useResumeStore((s) => s.resumeId);
  const [tailorError, setTailorError] = useState<string | null>(null);
  // Held here, not in the store: editing the JD text calls setJd, which
  // clears the store's company. handleTailor writes it once the JD is final.
  const [company, setCompany] = useState(() => (useTailoringStore.getState().jobDone ? "" : useTailoringStore.getState().companyName));
  // Before the first paint, so the finished analysis never shows.
  useLayoutEffect(() => {
    const s = useTailoringStore.getState();
    if (s.jobDone) s.resetStore();
  }, []);
  const [interviewPrompt, setInterviewPrompt] = useState<{ jdTitle: string; jdId: string } | null>(null);
  // Pending "Save As" — set when the user Analyzes or Tailors new JD text,
  // cleared once they confirm a name (or cancel) in SaveAnalysisModal. `then`
  // is what runs once it is saved: Tailor used to skip the name and save the
  // JD under its first line.
  const [pendingSave, setPendingSave] = useState<{ text: string; then: "analyze" | "tailor" } | null>(null);
  const pendingSaveText = pendingSave?.text ?? null;
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [editingTitleId, setEditingTitleId] = useState<string | null>(null);
  const [editTitleValue, setEditTitleValue] = useState("");

  // Override: user wants to use a different resume for this analysis
  const [overrideMode, setOverrideMode] = useState<"none" | "upload" | "pick">("none");
  const [overrideResumeId, setOverrideResumeId] = useState<string | null>(null);
  const [overrideFile, setOverrideFile] = useState<File | null>(null);
  const [overrideDragging, setOverrideDragging] = useState(false);
  const [overrideUploading, setOverrideUploading] = useState(false);
  const [overrideError, setOverrideError] = useState<string | null>(null);
  const overrideFileRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();

  // Same checks as the server's upload: a PDF, at most 10 MB.
  function pickOverrideFile(f: File) {
    if (!f.name.toLowerCase().endsWith(".pdf")) { setOverrideError("Only PDF files are supported. Convert your resume to PDF and re-upload."); return; }
    if (f.size > 10 * 1024 * 1024) { setOverrideError("File must be smaller than 10 MB."); return; }
    setOverrideError(null); setOverrideFile(f);
  }

  const learningQuery = useQuery<LearningItem[]>({
    queryKey: ["learning"],
    queryFn: () => apiClient.getLearningItems(),
  });
  const learningItems = learningQuery.data ?? [];

  const jdsQuery = useQuery<JobDescription[]>({
    queryKey: ["jds"],
    queryFn: () => apiClient.getJds(),
  });
  const jds = jdsQuery.data ?? [];
  // The saved JD this page is on, if any — only a saved JD can keep a company.
  const savedJd = jdId ? jds.find((j) => j.id === jdId) : undefined;

  async function saveCompany(value: string) {
    if (!savedJd) return;
    const updated = await apiClient.updateJdCompany(savedJd.id, value);
    queryClient.setQueryData<JobDescription[]>(["jds"], (list) =>
      list?.map((j) => (j.id === updated.id ? { ...j, company_name: updated.company_name } : j))
    );
    queryClient.setQueryData(["jd", updated.id], updated);
  }

  async function handleJdStatusChange(id: string, status: JDStatus) {
    const jd = jds.find((j) => j.id === id);
    queryClient.setQueryData<JobDescription[]>(["jds"], (list) =>
      list?.map((j) => (j.id === id ? { ...j, status } : j))
    );
    try {
      await apiClient.updateJdStatus(id, status);
      if (status === "interview") {
        // Only once something has been tailored for it: that is what interview
        // prep is built from.
        const { session_id } = await apiClient.getLatestJdSession(id);
        if (session_id) {
          setInterviewPrompt({ jdTitle: jd?.title ?? "this role", jdId: id });
        }
      }
    } catch (err) {
      console.error("Failed to update JD status:", err);
      queryClient.invalidateQueries({ queryKey: ["jds"] });
    }
  }

  async function handleAddToLearningPath(skill: string) {
    const activeJd = jds.find((j) => j.id === jdId);
    const sourceTitle = activeJd?.title || (storedJdText || jdText).trim().split("\n")[0].slice(0, 120) || undefined;
    try {
      const item = await apiClient.addLearningItem({ skill, source_jd_title: sourceTitle });
      queryClient.setQueryData<LearningItem[]>(["learning"], (list) => [item, ...(list ?? [])]);
    } catch (err) {
      console.error("Failed to add to learning path:", err);
    }
  }

  async function handleDeleteJd(id: string) {
    setOpenMenuId(null);
    queryClient.setQueryData<JobDescription[]>(["jds"], (list) =>
      list?.filter((j) => j.id !== id)
    );
    try {
      await apiClient.deleteJd(id);
    } catch (err) {
      console.error("Failed to delete JD:", err);
      queryClient.invalidateQueries({ queryKey: ["jds"] });
    }
  }

  function startRenameJd(jd: JobDescription) {
    setOpenMenuId(null);
    setEditingTitleId(jd.id);
    setEditTitleValue(jd.title);
  }

  async function saveRenameJd(id: string) {
    const trimmed = editTitleValue.trim();
    if (!trimmed) return;
    setEditingTitleId(null);
    queryClient.setQueryData<JobDescription[]>(["jds"], (list) =>
      list?.map((j) => (j.id === id ? { ...j, title: trimmed } : j))
    );
    try {
      await apiClient.updateJdTitle(id, trimmed);
    } catch (err) {
      console.error("Failed to rename JD:", err);
      queryClient.invalidateQueries({ queryKey: ["jds"] });
    }
  }

  async function handleRerunAnalysis(jd: JobDescription) {
    setOpenMenuId(null);
    if (!activeResumeId) {
      setError("Set up your profile first so we can compute your ATS match score.");
      return;
    }
    setJdText(jd.raw_text);
    if (jd.id !== jdId) setCompany(jd.company_name ?? "");
    setJd(jd.id, jd.raw_text);
    setIsSubmitting(true);
    setError(null);
    setTailorError(null);
    try {
      await runAnalysis(activeResumeId);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setIsSubmitting(false);
    }
  }

  // Resumes list (for pick mode)
  const resumesQuery = useQuery<Resume[]>({
    queryKey: ["resumes"],
    queryFn: () => apiClient.getResumes(),
    staleTime: 2 * 60 * 1000,
  });
  const resumes = resumesQuery.data ?? [];

  // Career profile — same query key as the profile page so a
  // profile save (which invalidates ["careerProfile"]) is reflected here too,
  // instead of this page only ever seeing what was loaded on mount.
  const profileQuery = useQuery<CareerProfile | null>(careerProfileQuery);
  const { data: careerProfile, isLoading: profileLoading } = profileQuery;

  // The profile banner, saved analyses and the shell appear together once
  // all of them have loaded (lib/reveal).
  const ready = usePageReady(settled(jdsQuery, learningQuery, resumesQuery, profileQuery));

  // Priority: manual override > career profile master resume > store resume
  const activeResumeId = overrideResumeId ?? careerProfile?.master_resume_id ?? storeResumeId;

  async function handleOverrideUpload() {
    if (!overrideFile) return;
    setOverrideUploading(true); setOverrideError(null);
    try {
      const resume = await apiClient.parseResumeFile(overrideFile, STANDARD_TEMPLATE);
      // Reading the PDF is a model call: it costs a credit.
      queryClient.invalidateQueries({ queryKey: ["subscription"] });
      // Points the résumé printed under no job wait in the profile's
      // Miscellaneous, under their heading, for a later review to place.
      fileUnplacedPoints(resume.unplaced)
        .then((p) => p && queryClient.setQueryData(["careerProfile"], p))
        .catch(console.error);
      await queryClient.invalidateQueries({ queryKey: ["resumes"] });
      setOverrideResumeId(resume.id);
      setOverrideMode("none");
      setOverrideFile(null);
    } catch (e: unknown) {
      if (isResumeLimitCancelled(e)) return;
      setOverrideError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setOverrideUploading(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!jdText.trim()) return;
    if (!activeResumeId) {
      setError("Set up your profile first so we can compute your ATS match score.");
      return;
    }
    setError(null);
    setTailorError(null);

    // Unchanged from the JD already loaded/saved in this session — this is
    // a reanalyze, not a new save, so it shouldn't ask for a name (and
    // shouldn't even hit /jd — runAnalysis reuses the existing jdId).
    if (jdId && storedJdText.trim() === jdText.trim()) {
      setIsSubmitting(true);
      runAnalysis(activeResumeId).finally(() => setIsSubmitting(false));
      return;
    }

    // New or changed content — opens SaveAnalysisModal. The actual
    // create+analyze happens in handleConfirmSaveAs once the user names it
    // (and resolves any name conflict), same as a file manager's Save As.
    setPendingSave({ text: jdText, then: "analyze" });
  }

  async function handleConfirmSaveAs(name: string, replaceId?: string) {
    const pending = pendingSave;
    setPendingSave(null);
    const text = pending?.text;
    if (!text || !activeResumeId) return;
    if (pending.then === "tailor") {
      try {
        if (replaceId) await apiClient.deleteJd(replaceId);
        const jd = await apiClient.createJd({
          title: name, raw_text: text, ...(company.trim() ? { company_name: company.trim() } : {}),
        });
        await queryClient.invalidateQueries({ queryKey: ["jds"] });
        startTailoring(jd.id, text, false);
      } catch (e: unknown) {
        setTailorError(e instanceof Error ? e.message : "Couldn't save the job description");
      }
      return;
    }
    setIsSubmitting(true);
    try {
      if (replaceId) await apiClient.deleteJd(replaceId);
      const jd = await apiClient.createJd({
        title: name, raw_text: text, ...(company.trim() ? { company_name: company.trim() } : {}),
      });
      // Use the local jdText we sent — don't rely on the backend echoing it back
      setJd(jd.id, text);
      // Read-only analysis only — this does NOT touch the resume. Tailoring
      // (which rewrites bullets and regenerates the PDF) is a separate,
      // explicit action via the "Tailor Resume" button once results are in.
      await runAnalysis(activeResumeId);
      await queryClient.invalidateQueries({ queryKey: ["jds"] });
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleJdTextChange(val: string) {
    setJdText(val);
    if (storedJdText && val.trim() !== storedJdText.trim()) {
      setJd("", val);
    }
  }

  async function handlePasteFromClipboard() {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) { handleJdTextChange(text); return; }
    } catch {
      // No clipboard access (denied, or not offered): typing still works.
    }
    document.getElementById("jd-text")?.focus();
  }

  function handleClearJd() {
    setJdText("");
    setJd("", "");
    setCompany("");
    setError(null);
    setTailorError(null);
  }

  function handleTailor() {
    if (!activeResumeId) {
      setTailorError("Please set up a profile or upload a resume first.");
      return;
    }
    setTailorError(null);
    // A JD not saved yet (or changed since) is named first, as Analyze does.
    if (!jdId || storedJdText.trim() !== jdText.trim()) {
      setPendingSave({ text: jdText, then: "tailor" });
      return;
    }
    startTailoring(jdId, jdText, true);
  }

  /** Hands the saved JD to the tailoring review. `sameJd`: the JD already
   * analyzed here, so its score and skills carry over. */
  function startTailoring(id: string, text: string, sameJd: boolean) {
    if (!activeResumeId) return;
    const { companyKeywords } = useTailoringStore.getState();
    // Ensure the store is synced with the current JD ID and JD text on this page
    setJd(id, text);
    // setJd() also resets atsScore/matchedSkills/missingSkills/companyKeywords
    // (needed so a genuinely different JD doesn't carry over the previous
    // one's badge) — but this call is just a defensive re-sync of the JD
    // already analyzed above, not an actual JD change, so restore them from
    // what was captured just before the reset.
    if (sameJd && atsScore !== null) {
      useTailoringStore.getState().setAnalysisResults({ atsScore, matchedSkills, missingSkills, companyKeywords });
    }
    // After setJd, which may have cleared it: the review page starts the run
    // on arrival, so this is when the company has to be in the store.
    useTailoringStore.getState().setCompanyName(company.trim());
    useTailoringStore.getState().discardPending();
    // The JD path lands on the tailoring review, not the six-section
    // Builder: arriving here you have already said what you want.
    router.push(`/studio/${activeResumeId}/review`);
  }

  const hasResults = atsScore !== null;
  // Gauge: 283 = full circle circumference (2π × 45). Offset for atsScore%.
  const gaugeOffset = hasResults ? 283 - (283 * atsScore) / 100 : 283;

  // Extract insights from the stored JD text when results are available
  const insights = hasResults && storedJdText ? extractInsights(storedJdText) : null;

  const header = (
    <PageHeader
      title="JD Analyzer"
      description="Paste a job description to see how well your resume fits it, which skills match and which are missing."
    />
  );

  if (!ready) {
    return (
      <Page>
        {header}
        <div aria-hidden className="skeleton h-12 rounded-2xl" />
        <div className="grid grid-cols-1 gap-section md:grid-cols-2 md:gap-3">
          <SkeletonCard lines={8} />
          <SkeletonCard lines={3} />
        </div>
        <SkeletonCard lines={3} />
      </Page>
    );
  }

  return (
    <Page>
      <ConnectionErrorBanner
        show={jdsQuery.isError}
        onRetry={() => jdsQuery.refetch()}
        isRetrying={jdsQuery.isFetching}
        message="Can't reach the server - your saved analyses aren't loading right now. Your data is safe."
      />

      {/* Page Header */}
      {header}

      {/* Profile status banner */}
      {!profileLoading && (
        <div className={`flex min-h-12 flex-wrap items-center gap-x-md gap-y-xs rounded-2xl border px-md py-xs sm:px-lg ${
          activeResumeId ? "border-line bg-surface-container-low" : "border-tertiary/25 bg-tertiary-container"
        }`}>
          {activeResumeId ? (
            <>
              <CheckCircle size={18} weight="fill" className="-mr-xs text-success shrink-0" />
              <p className="text-label-md text-on-surface flex-1 min-w-0">
                {overrideResumeId
                  ? "Analyzing against uploaded resume"
                  : careerProfile?.master_resume_id
                  ? "Analyzing against your saved profile"
                  : "Analyzing against your resume"}
              </p>
              {overrideResumeId ? (
                <button onClick={() => { setOverrideResumeId(null); setOverrideMode("none"); }}
                  className={`${BTN_QUIET} ${BTN_SM} -mr-sm`}>
                  Revert to profile
                </button>
              ) : (
                <button onClick={() => setOverrideMode(overrideMode === "none" ? "pick" : "none")}
                  aria-expanded={overrideMode !== "none"}
                  className={`${BTN_QUIET} ${BTN_SM} -mr-sm`}>
                  <span className="sm:hidden">Change</span>
                  <span className="hidden sm:inline">Use a different resume</span>
                </button>
              )}
            </>
          ) : (
            <>
              <WarningCircle size={18} weight="fill" className="-mr-xs text-tertiary shrink-0" />
              <p className="text-label-md text-on-tertiary-container flex-1 min-w-[12rem]">
                No profile set - match score won&apos;t be computed.
              </p>
              <Link href="/profile"
                className={`${BTN_SECONDARY} ${BTN_SM}`}>
                Set up Profile
              </Link>
              <button onClick={() => setOverrideMode("upload")}
                className={`${BTN_QUIET} ${BTN_SM} -mr-sm`}>
                or upload a resume
              </button>
            </>
          )}
        </div>
      )}

      {/* Compact override panel */}
      {overrideMode !== "none" && !overrideResumeId && (
        <div className={`${PANEL} flex flex-col gap-md p-md sm:p-lg`}>
          <div className="flex items-center justify-between">
            <p className="text-label-md text-on-surface font-semibold">
              {overrideMode === "upload" ? "Upload a resume" : "Pick a saved resume"}
            </p>
            <div className="flex items-center gap-xs">
              <button onClick={() => setOverrideMode(overrideMode === "upload" ? "pick" : "upload")}
                className={`${BTN_QUIET} ${BTN_SM}`}>
                {overrideMode === "upload" ? "Pick existing instead" : "Upload instead"}
              </button>
              <button onClick={() => setOverrideMode("none")} aria-label="Close" className={`${BTN_ICON} -mr-xs`}>
                <X size={16} />
              </button>
            </div>
          </div>

          {overrideMode === "upload" && (
            <>
              <input ref={overrideFileRef} type="file" accept=".pdf" className="hidden"
                onChange={e => { const f = e.target.files?.[0]; if (f) pickOverrideFile(f); }} />
              {overrideFile ? (
                <div className="flex items-center gap-md p-md rounded-xl border border-primary/30 bg-primary/5">
                  <UploadSimple size={20} className="text-primary shrink-0" />
                  <span className="flex-1 text-label-sm text-on-surface truncate">{overrideFile.name}</span>
                  <button onClick={() => setOverrideFile(null)} aria-label="Remove file" className={BTN_ICON}><X size={14} /></button>
                </div>
              ) : (
                <div
                  onDragOver={e => { e.preventDefault(); setOverrideDragging(true); }}
                  onDragLeave={() => setOverrideDragging(false)}
                  onDrop={e => { e.preventDefault(); setOverrideDragging(false); const f = e.dataTransfer.files[0]; if (f) pickOverrideFile(f); }}
                  onClick={() => overrideFileRef.current?.click()}
                  className={`flex cursor-pointer items-center gap-md rounded-xl border border-dashed p-md transition-colors sm:p-lg ${overrideDragging ? "border-primary bg-primary-fixed/50" : "border-outline-variant bg-surface-container-low hover:border-outline"}`}
                >
                  <UploadSimple size={24} className="text-on-surface-variant/50" />
                  <div className="flex-1">
                    <p className="text-label-sm text-on-surface font-semibold">Drop resume here</p>
                    <p className="text-caption text-on-surface-variant">PDF · up to 10 MB</p>
                  </div>
                  <span className={`${BTN_SECONDARY} ${BTN_SM}`}>Browse</span>
                </div>
              )}
              {overrideError && <p className="text-caption text-error">{overrideError}</p>}
              <p className="text-caption text-on-surface-variant">{UPLOAD_COST}</p>
              <button onClick={handleOverrideUpload} disabled={!overrideFile || overrideUploading}
                className={`${BTN_PRIMARY} ${BTN_MD} w-full sm:w-fit sm:self-end`}>
                {overrideUploading ? "Parsing…" : "Use this resume"}
              </button>
            </>
          )}

          {overrideMode === "pick" && (
            <div className="-mx-md -mb-md flex max-h-80 flex-col divide-y divide-line overflow-y-auto border-t border-line sm:-mx-lg sm:-mb-lg">
              {resumes.length === 0 ? (
                <p className="text-body-sm text-on-surface-variant text-center py-md">No saved resumes. Upload one instead.</p>
              ) : resumes.map(r => (
                <button key={r.id} onClick={() => { setOverrideResumeId(r.id); setOverrideMode("none"); }}
                  className="flex items-center gap-3 px-md py-3 text-left transition-colors hover:bg-surface-container-low focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary sm:px-lg">
                  <FileText size={18} className="text-on-surface-variant shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-label-sm text-on-surface font-semibold truncate">{r.title}</p>
                    <p className="text-caption text-on-surface-variant">{formatDate(r.updated_at)}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* The job on the left, what it says about the résumé on the right. */}
      <div className="grid grid-cols-1 gap-section md:grid-cols-2 md:gap-3 lg:grid-cols-4">
        <Panel
          className="lg:col-span-2"
          bodyClassName="gap-md"
          title="Job description"
          info="Paste the full posting text. Analyze compares it against your resume, and Tailor rewrites your resume's bullets to fit it."
          aside={
            jdText.trim() && (
              <button type="button" onClick={handleClearJd} className={`${BTN_QUIET} ${BTN_SM} -mr-sm`}>
                <Trash size={14} /> Clear
              </button>
            )
          }
        >
          {/* The company first: it is context for the posting below, and the
              Save beside it is always in sight. A JD not saved yet keeps the
              company when Analyze saves the JD. */}
          <TargetCompanyField id="jd-company" value={company} onChange={setCompany}
            savedValue={savedJd?.company_name} onSave={savedJd ? saveCompany : undefined}
            unsavedNote="Saved with this job when you analyze it." />

          <form onSubmit={handleSubmit} className="flex flex-1 flex-col gap-md">
            <div className="flex flex-1 flex-col gap-xs">
              <div className="flex items-baseline justify-between gap-sm">
                <label htmlFor="jd-text" className="text-label-caps text-on-surface">Job posting</label>
                {jdText.trim() && (
                  <span className="tabular text-caption font-normal text-on-surface-variant">
                    {jdText.trim().split(/\s+/).length} words
                  </span>
                )}
              </div>
              <div className="relative flex flex-1 flex-col">
                <textarea
                  id="jd-text"
                  value={jdText}
                  onChange={(e) => handleJdTextChange(e.target.value)}
                  className={`${FIELD} block min-h-[200px] w-full flex-1 resize-y p-3 leading-relaxed sm:min-h-[260px]`}
                  placeholder="Paste the full job posting here…"
                />
                {!jdText && (
                  <button
                    type="button"
                    onClick={handlePasteFromClipboard}
                    className={`${BTN_SECONDARY} ${BTN_SM} absolute! left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2`}
                  >
                    <ClipboardText size={16} />
                    Paste from clipboard
                  </button>
                )}
              </div>
            </div>
            {error && <p role="alert" className="text-body-sm text-error">{error}</p>}
            {tailorError && <p role="alert" className="text-body-sm text-error">{tailorError}</p>}

            {/* Analyze is the quieter step (a score); Tailor is the main one. */}
            <div className="grid grid-cols-2 gap-sm">
              <button type="submit" disabled={isSubmitting || !jdText.trim()} className={`${BTN_SECONDARY} ${BTN_MD}`}>
                <MagnifyingGlass size={18} />
                {isSubmitting ? "Analyzing…" : "Analyze"}
              </button>
              <button
                type="button"
                onClick={handleTailor}
                disabled={!activeResumeId || !jdText.trim()}
                className={`${BTN_PRIMARY} ${BTN_MD}`}
              >
                <Sparkle size={18} />
                {sessionId ? "Re-tailor" : "Tailor"}
              </button>
            </div>
          </form>
        </Panel>

        <Panel
          className="lg:col-span-2"
          bodyClassName="gap-lg"
          title={<>Profile match &amp; keywords</>}
          info="The gauge is your ATS match score - how well your resume's keywords cover this JD. Matched/Not Matched break that down by skill."
        >
          {!hasResults ? (
            <EmptyState icon={<ScoreGlyph />} title="No analysis yet">
              Analyze a job description to see your match score and keyword breakdown.
            </EmptyState>
          ) : (
            <>
              <div className="flex items-center gap-md sm:gap-lg">
                <div className="relative h-20 w-20 shrink-0 sm:h-24 sm:w-24">
                  <svg className="h-full w-full -rotate-90" viewBox="0 0 100 100" aria-hidden>
                    <circle cx="50" cy="50" fill="none" r="45" className="stroke-surface-container-high" strokeWidth="8" />
                    <circle
                      cx="50"
                      cy="50"
                      fill="none"
                      r="45"
                      className="stroke-primary"
                      strokeLinecap="round"
                      strokeWidth="8"
                      strokeDasharray="283"
                      strokeDashoffset={gaugeOffset}
                      style={{ transition: "stroke-dashoffset 1.2s cubic-bezier(0.22, 1, 0.36, 1)" }}
                    />
                  </svg>
                  <span className="absolute inset-0 flex items-center justify-center font-display text-headline-lg tabular text-on-surface">
                    {`${atsScore}%`}
                  </span>
                </div>
                {/* Says what the number measures (the résumé against this JD)
                    and, below 60, what to do about it. A bare "Needs Work"
                    read as the score or the JD needing work. */}
                <div className="min-w-0">
                  <p className="text-label-sm font-normal text-on-surface-variant">Résumé match</p>
                  <p className="text-headline-lg text-on-surface">
                    {atsScore >= 80 ? "Strong fit" : atsScore >= 60 ? "Good fit" : "Needs tailoring"}
                  </p>
                </div>
              </div>

              {matchedSkills.length === 0 && missingSkills.length === 0 ? (
                <p className="text-body-sm text-on-surface-variant">No keyword data returned from the analysis.</p>
              ) : (
                <>
                  <div className="flex flex-col gap-sm">
                    <h3 className="flex items-center gap-1.5 text-label-md font-semibold text-on-surface">
                      <CheckCircle size={16} weight="fill" className="text-success" />
                      Matched
                      <span className="font-normal tabular text-on-surface-variant">{matchedSkills.length}</span>
                    </h3>
                    {matchedSkills.length > 0 ? (
                      <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
                        {matchedSkills.map((skill) => (
                          <span key={skill} className="rounded-md bg-success-container px-sm py-0.5 text-label-sm font-medium text-on-success-container">
                            {skill}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-body-sm text-on-surface-variant">None yet.</p>
                    )}
                  </div>

                  {/* The + adds a skill to the learning path; which gaps
                      tailoring closes is decided on the review screen,
                      ranked by ATS impact. */}
                  <div className="flex flex-col gap-sm border-t border-line pt-md">
                    <h3 className="flex items-center gap-1.5 text-label-md font-semibold text-on-surface">
                      <WarningCircle size={16} weight="fill" className="text-error" />
                      Not matched
                      <span className="font-normal tabular text-on-surface-variant">{missingSkills.length}</span>
                    </h3>
                    {missingSkills.length > 0 ? (
                      <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
                        {missingSkills.map((skill) => {
                          const alreadyAdded = learningItems.some(
                            (li) => li.skill.toLowerCase() === skill.toLowerCase()
                          );
                          return (
                            <span key={skill} className="flex items-center gap-xs rounded-md bg-error-container py-0.5 pl-sm pr-1 text-label-sm font-medium text-on-error-container">
                              {skill}
                              <button
                                type="button"
                                onClick={() => {
                                  if (!alreadyAdded) handleAddToLearningPath(skill);
                                }}
                                disabled={alreadyAdded}
                                aria-label={alreadyAdded ? "Already in learning path" : `Add ${skill} to learning path`}
                                title={alreadyAdded ? "In your learning path" : "Add to your learning path"}
                                className={`relative flex rounded-full before:absolute before:-inset-1.5 before:content-[''] ${FOCUS_RING}`}
                              >
                                {alreadyAdded ? (
                                  <CheckCircle size={16} weight="fill" className="text-success" />
                                ) : (
                                  <PlusCircle size={16} className="transition-colors hover:text-error" />
                                )}
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-body-sm text-on-surface-variant">None - full coverage.</p>
                    )}
                  </div>
                </>
              )}
            </>
          )}
        </Panel>

        {/* Quick Scan — full width, sharing its row with the notes canvas
            from xl. Plain keyword matching against the JD text, not an AI
            call — labeled accordingly so it doesn't read as equally
            authoritative as the ATS score above, which is. */}
        {hasResults && insights && (
          <Panel
            className="md:col-span-2 lg:col-span-4 xl:col-span-2 2xl:col-span-3"
            title="Quick scan"
            info="Seniority, location, pay, and culture signals pulled straight from the JD text you pasted - pattern-matched, not an AI call, so treat it as a hint rather than a verified fact."
            aside={<span className="hidden text-caption font-normal sm:inline">Keyword-based, not AI-verified</span>}
          >
            <dl className="grid flex-1 grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line">
              {[
                { label: "Seniority", icon: Briefcase, value: insights.seniority, note: insights.yearsNote || "No year req. found" },
                { label: "Location", icon: MapPin, value: insights.location, note: insights.locNote || "No region specified" },
                { label: "Compensation", icon: Money, value: insights.comp, note: insights.compNote },
                { label: "Key vibe", icon: Brain, value: insights.cultureVibe, note: insights.cultureNote },
              ].map(({ label, icon: Icon, value, note }) => (
                <div key={label} className="min-w-0 bg-surface-container-lowest p-3 sm:p-md">
                  <dt className="flex items-center gap-1.5 text-label-sm font-normal text-on-surface-variant">
                    <Icon size={16} className="shrink-0" /> {label}
                  </dt>
                  <dd className="mt-xs">
                    <span className="block text-label-md font-semibold text-on-surface">{value}</span>
                    <span className="block text-caption font-normal text-on-surface-variant">{note}</span>
                  </dd>
                </div>
              ))}
            </dl>
          </Panel>
        )}

        {/* Notes canvas — something about yourself this analysis reminded
            you of, kept in the profile's Miscellaneous for any tailoring.
            Right of Quick Scan from xl (half there, a quarter from 2xl,
            where a quarter is wide enough to edit in); its own row below. */}
        {hasResults && (
          <MiscNotesCanvas
            className={
              insights
                ? "md:col-span-2 lg:col-span-4 xl:col-span-2 2xl:col-span-1"
                : "md:col-span-2 lg:col-span-4"
            }
          />
        )}
      </div>

      {/* One row a job: what it is, the résumé saved for it, where it stands. */}
      {jds.length > 0 && (
        <Panel title="Previous analyses" flush aside={<span className="tabular">{jds.length}</span>}>
          <ul className="divide-y divide-line">
            {jds.map((jd) => (
              <li
                key={jd.id}
                className="relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-sm gap-y-sm px-md py-3 sm:px-lg lg:grid-cols-[minmax(0,1fr)_auto_168px_148px_32px] lg:gap-x-3"
              >
                <div className="min-w-0">
                  {/* Rename field — always visible */}
                  <div className="-ml-sm flex items-center gap-xs">
                    <input
                      aria-label={`Name of ${jd.title}`}
                      title="Rename"
                      value={editingTitleId === jd.id ? editTitleValue : jd.title}
                      onFocus={() => { setEditingTitleId(jd.id); setEditTitleValue(jd.title); }}
                      onChange={(e) => setEditTitleValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") saveRenameJd(jd.id);
                        if (e.key === "Escape") setEditingTitleId(null);
                      }}
                      className={`h-8 min-w-0 flex-1 truncate rounded-md border px-[7px] text-label-md font-semibold text-on-surface outline-none transition-colors ${
                        editingTitleId === jd.id
                          ? "border-primary bg-surface-container-lowest ring-3 ring-primary/15"
                          : "border-transparent bg-transparent hover:border-outline-variant"
                      }`}
                    />
                    {editingTitleId === jd.id && (
                      <>
                        <button
                          onClick={() => saveRenameJd(jd.id)}
                          disabled={!editTitleValue.trim()}
                          className={`${BTN_PRIMARY} h-8 w-8`}
                          aria-label="Save"
                        >
                          <Check size={14} weight="bold" />
                        </button>
                        <button onClick={() => setEditingTitleId(null)} className={BTN_ICON} aria-label="Cancel">
                          <X size={14} />
                        </button>
                      </>
                    )}
                  </div>
                  <p className="truncate text-caption font-normal text-on-surface-variant">
                    {formatDate(jd.created_at)}
                    {jd.company_name && ` · ${jd.company_name}`}
                    {jd.ats_score != null && ` · ATS score ${jd.ats_score}%`}
                  </p>
                </div>

                {/* Below lg these three share a line under the name; from lg
                    they are the row's own columns. */}
                <div className="flex min-w-0 items-center gap-sm max-lg:order-3 max-lg:col-span-2 lg:contents">
                  <Link href={`/jd/${jd.id}`} className={`${BTN_SECONDARY} ${BTN_SM}`}>
                    <span>View<span className="hidden sm:inline"> analysis</span></span>
                  </Link>
                  {/* The résumé saved for this JD from the Studio's "Save to JD". */}
                  {jd.tailored_resume_id ? (
                    <button
                      type="button"
                      onClick={() => {
                        setJd(jd.id, jd.raw_text);
                        router.push(`/studio/${jd.tailored_resume_id}/preview`);
                      }}
                      title="Tailored résumé saved - open it"
                      className={`${BTN_SECONDARY} ${BTN_SM}`}
                    >
                      <FileText size={16} weight="fill" className="text-success" />
                      <span className="hidden sm:inline">Tailored résumé</span>
                      <span className="sm:hidden">Résumé</span>
                    </button>
                  ) : (
                    <span className="hidden text-center text-label-sm font-normal text-on-surface-variant lg:block">No résumé saved</span>
                  )}
                  <span className="relative ml-auto flex items-center lg:ml-0">
                    <span aria-hidden className={`pointer-events-none absolute left-3 h-1.5 w-1.5 rounded-full ${STATUS_DOT[jd.status]}`} />
                    <select
                      aria-label={`Status of ${jd.title}`}
                      value={jd.status}
                      onChange={(e) => handleJdStatusChange(jd.id, e.target.value as JDStatus)}
                      className={`${FIELD} select-field h-8 w-full cursor-pointer pl-6 text-label-sm font-medium`}
                    >
                      {STATUS_ORDER.map((s) => (
                        <option key={s} value={s}>{STATUS_LABEL[s]}</option>
                      ))}
                    </select>
                  </span>
                </div>

                <div className="relative max-lg:order-2">
                  <button
                    onClick={(e) => { e.stopPropagation(); setOpenMenuId(openMenuId === jd.id ? null : jd.id); }}
                    className={BTN_ICON}
                    aria-label="More options"
                    aria-expanded={openMenuId === jd.id}
                  >
                    <DotsThreeVertical size={18} weight="bold" />
                  </button>
                  {openMenuId === jd.id && (
                    <>
                      <div className="fixed inset-0 z-10" onClick={() => setOpenMenuId(null)} />
                      <div className="absolute right-0 top-full z-20 mt-xs min-w-[130px] rounded-xl border border-line bg-surface-container-lowest p-xs shadow-lg">
                        <button
                          onClick={(e) => { e.stopPropagation(); handleDeleteJd(jd.id); }}
                          className="flex w-full items-center gap-sm rounded-md px-sm py-sm text-label-sm text-error transition-colors hover:bg-error-container"
                        >
                          <Trash size={16} />
                          Delete
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {jds.length === 0 && !hasResults && (
        <Panel>
          <EmptyState icon={<AnalyzeGlyph />} title="No analyses yet">
            Paste a job description above to get started.
          </EmptyState>
        </Panel>
      )}

      {/* Prompted only on the transition into Interview status — not on every
          tailoring run — since that's the moment prep actually becomes relevant. */}
      {interviewPrompt && (
        <Sheet labelledBy="interview-stage-title" describedBy="interview-stage-help" onClose={() => setInterviewPrompt(null)}>
          <SheetBody>
            <SheetHeader
              eyebrow="Interview stage"
              titleId="interview-stage-title"
              title="Prepare for this interview?"
              descriptionId="interview-stage-help"
            >
              <span className="text-on-surface font-medium">{interviewPrompt.jdTitle}</span> moved to Interview. Its
              questions are in the Interview Center - or can be made there from the résumé saved for it.
            </SheetHeader>
            <div className="flex gap-sm">
              <button
                onClick={() => setInterviewPrompt(null)}
                className={`${BTN_SECONDARY} ${BTN_MD} flex-1`}
              >
                Later
              </button>
              <button
                onClick={() => router.push(`/interview?jd=${encodeURIComponent(interviewPrompt.jdId)}`)}
                data-autofocus
                className={`${BTN_PRIMARY} ${BTN_MD} flex-[1.4]`}
              >
                Open interview prep
              </button>
            </div>
          </SheetBody>
        </Sheet>
      )}

      {pendingSaveText && (
        <SaveAnalysisModal
          defaultName={pendingSaveText.trim().split("\n")[0].slice(0, 120) || "Untitled JD"}
          existingTitles={jds.map((jd) => ({ id: jd.id, title: jd.title }))}
          onCancel={() => setPendingSave(null)}
          onConfirm={handleConfirmSaveAs}
          {...(pendingSave?.then === "tailor"
            ? { title: "Save job description as", confirmLabel: "Save & tailor" }
            : {})}
        />
      )}
    </Page>
  );
}
