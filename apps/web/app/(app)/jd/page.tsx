"use client";
import { isResumeLimitCancelled } from "@/stores/resume-limit-store";
import { useLayoutEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ClipboardText,
  MagnifyingGlass,
  Target,
  CheckCircle,
  WarningCircle,
  PlusCircle,
  Lightbulb,
  Briefcase,
  MapPin,
  Money,
  Brain,
  UploadSimple,
  X,
  Sparkle,
  DotsThreeVertical,
  Trash,
  PencilSimple,
  ArrowCounterClockwise,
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
import { InfoTooltip } from "@/components/ui/InfoTooltip";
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
    <section className="sm:pb-md flex flex-col md:flex-row md:items-end justify-between gap-md">
      <div>
        <h1 className="text-headline-xl text-on-surface mb-xs font-bold" style={{ letterSpacing: "-0.02em" }}>
          JD Analyzer
        </h1>
        <p className="hidden sm:block text-body-lg text-on-surface-variant">
          Paste a job description to instantly analyze fit, extract key skills, and identify gaps.
        </p>
      </div>
    </section>
  );

  if (!ready) {
    return (
      <div className="w-full min-w-0 max-w-[1440px] mx-auto p-gutter pb-xxl flex flex-col gap-section">
        {header}
        <div aria-hidden className="skeleton h-14 rounded-2xl" />
        <SkeletonCard lines={6} />
        <SkeletonCard lines={3} />
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 max-w-[1440px] mx-auto p-gutter pb-xxl flex flex-col gap-section">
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
        <div className={`rounded-2xl border px-md py-sm sm:p-md flex items-center gap-sm sm:gap-md flex-wrap ${
          activeResumeId
            ? "bg-primary/5 border-primary/20"
            : "bg-surface-container border-outline-variant/20"
        }`}>
          {activeResumeId ? (
            <>
              <CheckCircle size={20} weight="fill" className="text-primary shrink-0" />
              <p className="text-label-md text-on-surface flex-1">
                {overrideResumeId
                  ? "Analyzing against uploaded resume"
                  : careerProfile?.master_resume_id
                  ? "Analyzing against your saved profile"
                  : "Analyzing against your resume"}
              </p>
              {overrideResumeId ? (
                <button onClick={() => { setOverrideResumeId(null); setOverrideMode("none"); }}
                  className="text-label-sm text-primary hover:underline shrink-0">
                  Revert to profile
                </button>
              ) : (
                <button onClick={() => setOverrideMode(overrideMode === "none" ? "pick" : "none")}
                  className="py-sm -my-sm text-label-sm text-primary hover:underline shrink-0">
                  <span className="sm:hidden">Change</span>
                  <span className="hidden sm:inline">Use a different resume</span>
                </button>
              )}
            </>
          ) : (
            <>
              <WarningCircle size={20} className="text-on-surface-variant shrink-0" />
              <p className="text-label-md text-on-surface-variant flex-1">
                No profile set - match score won&apos;t be computed.
              </p>
              <Link href="/profile"
                className="text-label-sm text-primary border border-primary/30 px-md py-xs rounded-lg hover:bg-primary/5 transition-all shrink-0">
                Set up Profile →
              </Link>
              <button onClick={() => setOverrideMode("upload")}
                className="text-label-sm text-on-surface-variant hover:text-primary transition-colors shrink-0">
                or upload a resume
              </button>
            </>
          )}
        </div>
      )}

      {/* Compact override panel */}
      {overrideMode !== "none" && !overrideResumeId && (
        <div className="rounded-2xl border border-outline-variant/20 bg-surface-container-lowest p-lg flex flex-col gap-md shadow-md">
          <div className="flex items-center justify-between">
            <p className="text-label-md text-on-surface font-semibold">
              {overrideMode === "upload" ? "Upload a resume" : "Pick a saved resume"}
            </p>
            <div className="flex gap-md">
              <button onClick={() => setOverrideMode(overrideMode === "upload" ? "pick" : "upload")}
                className="text-label-sm text-primary hover:underline">
                {overrideMode === "upload" ? "Pick existing instead" : "Upload instead"}
              </button>
              <button onClick={() => setOverrideMode("none")} className="text-on-surface-variant hover:text-error transition-colors">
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
                  <button onClick={() => setOverrideFile(null)} className="text-on-surface-variant hover:text-error transition-colors"><X size={14} /></button>
                </div>
              ) : (
                <div
                  onDragOver={e => { e.preventDefault(); setOverrideDragging(true); }}
                  onDragLeave={() => setOverrideDragging(false)}
                  onDrop={e => { e.preventDefault(); setOverrideDragging(false); const f = e.dataTransfer.files[0]; if (f) pickOverrideFile(f); }}
                  onClick={() => overrideFileRef.current?.click()}
                  className={`rounded-xl border-2 border-dashed p-lg flex items-center gap-lg cursor-pointer transition-all ${overrideDragging ? "border-primary bg-primary/5" : "border-outline-variant/40 hover:border-primary/40"}`}
                >
                  <UploadSimple size={24} className="text-on-surface-variant/50" />
                  <div className="flex-1">
                    <p className="text-label-sm text-on-surface font-semibold">Drop resume here</p>
                    <p className="text-caption text-on-surface-variant">PDF · up to 10 MB</p>
                  </div>
                  <span className="text-label-sm text-primary border border-primary/30 rounded-lg px-md py-sm">Browse</span>
                </div>
              )}
              {overrideError && <p className="text-caption text-error">{overrideError}</p>}
              <p className="text-caption text-on-surface-variant">{UPLOAD_COST}</p>
              <button onClick={handleOverrideUpload} disabled={!overrideFile || overrideUploading}
                className="w-full py-sm rounded-xl text-label-sm text-on-primary bg-primary shadow-md hover:shadow-lg hover:scale-[0.98] active:scale-95 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed disabled:scale-100">
                {overrideUploading ? "Parsing…" : "Use this resume"}
              </button>
            </>
          )}

          {overrideMode === "pick" && (
            <div className="flex flex-col gap-sm">
              {resumes.length === 0 ? (
                <p className="text-body-sm text-on-surface-variant text-center py-md">No saved resumes. Upload one instead.</p>
              ) : resumes.map(r => (
                <button key={r.id} onClick={() => { setOverrideResumeId(r.id); setOverrideMode("none"); }}
                  className="flex items-center gap-md p-md rounded-xl border border-outline-variant/30 hover:border-primary/40 hover:bg-surface-container/50 transition-all text-left">
                  <UploadSimple size={18} className="text-primary shrink-0" />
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

      {/* Bento Grid Layout */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter items-start">
        {/* Input Area — 2 cols; on phones half the row, beside Match */}
        <div className="min-w-0 lg:col-span-2 flex flex-col gap-sm sm:gap-md bg-surface-container-lowest rounded-2xl p-md sm:p-lg border border-outline-variant/20 shadow-lg shadow-on-surface/5 hover:shadow-xl hover:shadow-on-surface/10 transition-shadow relative overflow-hidden">
          <div className="flex justify-between items-center gap-xs">
            <h2 className="text-headline-md text-on-surface flex items-center gap-xs sm:gap-sm font-semibold min-w-0">
              <ClipboardText size={20} className="text-primary shrink-0" />
              <span className="sm:hidden">Paste JD</span>
              <span className="hidden sm:inline">Job Description</span>
              <InfoTooltip text="Paste the full posting text. Analyze compares it against your resume, and Tailor rewrites your resume's bullets to fit it." />
            </h2>
            {jdText.trim() && (
              <button
                type="button"
                onClick={handleClearJd}
                className="flex items-center gap-xs px-sm py-xs rounded-lg text-caption font-semibold text-on-surface-variant hover:text-error hover:bg-error-container/20 transition-all duration-300"
              >
                <Trash size={14} />
                <span className="hidden sm:inline">Clear</span>
              </button>
            )}
          </div>

          {/* The company first: it is context for the posting below, and the
              Save beside it is always in sight. A JD not saved yet keeps the
              company when Analyze saves the JD. */}
          <TargetCompanyField id="jd-company" value={company} onChange={setCompany}
            savedValue={savedJd?.company_name} onSave={savedJd ? saveCompany : undefined}
            unsavedNote="Saved with this job when you analyze it." />

          <form onSubmit={handleSubmit} className="flex flex-col gap-sm sm:gap-md flex-1">
            <div className="relative flex flex-col gap-xs">
              <label htmlFor="jd-text" className="text-label-caps text-on-surface-variant">Job posting</label>
              <div className="relative">
                <textarea
                  id="jd-text"
                  value={jdText}
                  onChange={(e) => handleJdTextChange(e.target.value)}
                  className="block w-full min-h-[180px] sm:min-h-[240px] p-sm sm:p-md pb-lg sm:pb-xl bg-surface border border-outline-variant/50 rounded-xl focus:ring-2 focus:ring-primary/30 focus:border-primary resize-y text-caption sm:text-body-sm leading-relaxed text-on-surface placeholder:text-on-surface-variant/60 outline-none transition-all"
                  placeholder="Paste the full job posting here…"
                />
                {!jdText && (
                  <button
                    type="button"
                    onClick={handlePasteFromClipboard}
                    className="absolute left-1/2 top-1/2 max-[359px]:top-2/3 -translate-x-1/2 -translate-y-1/2 flex items-center gap-xs rounded-full border border-primary/30 bg-surface-container-lowest px-sm sm:px-md py-xs sm:py-sm text-caption sm:text-label-sm font-semibold text-primary shadow-sm hover:bg-primary/5 transition-colors whitespace-nowrap"
                  >
                    <ClipboardText size={16} />
                    <span className="sm:hidden">Paste</span>
                    <span className="hidden sm:inline">Paste from clipboard</span>
                  </button>
                )}
                {jdText.trim() && (
                  <span className="pointer-events-none absolute bottom-xs right-sm hidden sm:block tabular text-caption text-on-surface-variant/70">
                    {jdText.trim().split(/\s+/).length} words
                  </span>
                )}
              </div>
            </div>
            {error && <p className="text-body-sm text-error">{error}</p>}
            {tailorError && <p className="text-body-sm text-error">{tailorError}</p>}

            {/* Analyze is the quieter step (a score); Tailor is the main one. */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-xs sm:gap-sm mt-auto">
              <button
                type="submit"
                disabled={isSubmitting || !jdText.trim()}
                className="flex items-center justify-center gap-xs sm:gap-sm py-sm text-label-md text-primary rounded-xl border border-primary/40 bg-surface-container-lowest hover:bg-primary/5 active:scale-95 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:active:scale-100"
              >
                <MagnifyingGlass size={18} />
                {isSubmitting ? "Analyzing…" : "Analyze"}
              </button>
              <button
                type="button"
                onClick={handleTailor}
                disabled={!activeResumeId || !jdText.trim()}
                className="flex items-center justify-center gap-xs sm:gap-sm py-sm text-label-md text-on-primary rounded-xl bg-primary shadow-md hover:shadow-lg active:scale-95 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none disabled:active:scale-100"
              >
                <Sparkle size={18} />
                {sessionId ? "Re-tailor" : "Tailor"}
              </button>
            </div>
          </form>
        </div>

        {/* Profile Match + Keywords — 2 cols, beside the Input card in the same row */}
        <div className="min-w-0 lg:col-span-2 bg-surface-container-lowest rounded-2xl p-md border border-outline-variant/20 shadow-lg shadow-on-surface/5 hover:shadow-xl hover:shadow-on-surface/10 transition-shadow flex flex-col gap-sm relative overflow-hidden">
          <h2 className="text-headline-md text-on-surface flex items-center gap-xs sm:gap-sm font-semibold">
            <Target size={20} className="text-primary shrink-0" />
            <span className="sm:hidden">Match</span>
            <span className="hidden sm:inline">Profile Match &amp; Keywords</span>
            <InfoTooltip text="The gauge is your ATS match score - how well your resume's keywords cover this JD. Matched/Not Matched break that down by skill." />
          </h2>

          <div className="flex flex-col sm:flex-row gap-sm">
            {/* Compact gauge */}
            <div className="flex flex-col items-center gap-xs sm:gap-sm shrink-0 sm:w-24">
              <div className="relative w-20 h-20 shrink-0">
                <svg className="w-full h-full" style={{ transform: "rotate(-90deg)" }} viewBox="0 0 100 100">
                  <circle cx="50" cy="50" fill="none" r="45" stroke="#e8eaee" strokeWidth="10" />
                  <circle
                    cx="50"
                    cy="50"
                    fill="none"
                    r="45"
                    stroke="#1b3a8f"
                    strokeLinecap="round"
                    strokeWidth="10"
                    strokeDasharray="283"
                    strokeDashoffset={gaugeOffset}
                    style={{ transition: "stroke-dashoffset 1.5s ease-out" }}
                  />
                </svg>
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className="text-label-md text-primary font-bold">
                    {hasResults ? `${atsScore}%` : "-"}
                  </span>
                </div>
              </div>
              {/* Says what the number measures (the résumé against this JD)
                  and, below 60, what to do about it. A bare "Needs Work"
                  read as the score or the JD needing work. */}
              <div className="flex flex-col items-center gap-0.5 text-center leading-tight">
                <span className="text-caption text-on-surface-variant uppercase tracking-wider">
                  {hasResults ? "Résumé match" : "Paste JD"}
                </span>
                {hasResults && (
                  <span className="text-label-sm font-semibold text-on-surface">
                    {atsScore >= 80 ? "Strong fit" : atsScore >= 60 ? "Good fit" : "Needs tailoring"}
                  </span>
                )}
              </div>
            </div>

            {!hasResults ? (
              <div className="flex-1 flex items-center justify-center">
                <p className="text-body-sm text-on-surface-variant text-center sm:px-md">
                  Analyze a job description to see your match score and keyword breakdown.
                </p>
              </div>
            ) : matchedSkills.length === 0 && missingSkills.length === 0 ? (
              <div className="flex-1 flex items-center justify-center">
                <p className="text-body-sm text-on-surface-variant text-center">
                  No keyword data returned from the analysis.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-sm flex-1 min-w-0">
                {/* Matched — green, unmistakably positive */}
                <div className="rounded-xl border border-success/25 bg-success-container/25 p-sm flex flex-col gap-xs min-w-0">
                  <h3 className="text-label-sm font-bold text-on-success-container flex items-center gap-xs">
                    <CheckCircle size={15} weight="fill" className="text-success shrink-0" />
                    <span className="truncate">Matched</span>
                    <span className="ml-auto shrink-0 text-caption font-bold px-xs rounded-full bg-success text-on-success">
                      {matchedSkills.length}
                    </span>
                  </h3>
                  {matchedSkills.length > 0 ? (
                    <div className="flex flex-wrap gap-xs max-h-32 overflow-y-auto">
                      {matchedSkills.map((skill) => (
                        <span
                          key={skill}
                          className="flex items-center gap-xs px-xs py-0.5 bg-success/10 text-on-success-container text-caption font-medium rounded-md border border-success/30"
                        >
                          <CheckCircle size={11} weight="fill" className="text-success shrink-0" />
                          {skill}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-caption text-on-surface-variant italic">None yet.</p>
                  )}
                </div>

                {/* Not Matched — red, unmistakably a gap. The + adds a skill
                    to the learning path; which gaps tailoring closes is
                    decided on the review screen, ranked by ATS impact. */}
                <div className="rounded-xl border border-error/25 bg-error-container/20 p-sm flex flex-col gap-xs min-w-0">
                  <h3 className="text-label-sm font-bold text-on-error-container flex items-center gap-xs">
                    <WarningCircle size={15} weight="fill" className="text-error shrink-0" />
                    <span className="truncate">Not Matched</span>
                    <span className="ml-auto shrink-0 text-caption font-bold px-xs rounded-full bg-error text-on-error">
                      {missingSkills.length}
                    </span>
                  </h3>
                  {missingSkills.length > 0 ? (
                    <div className="flex flex-wrap gap-xs max-h-32 overflow-y-auto">
                      {missingSkills.map((skill) => {
                        const alreadyAdded = learningItems.some(
                          (li) => li.skill.toLowerCase() === skill.toLowerCase()
                        );
                        return (
                          <span
                            key={skill}
                            className="px-xs py-0.5 text-caption font-medium rounded-md border flex items-center gap-xs bg-error-container/40 text-on-error-container border-error/30"
                          >
                            <WarningCircle size={11} weight="fill" className="text-error shrink-0" />
                            {skill}
                            <button
                              type="button"
                              onClick={() => {
                                if (!alreadyAdded) handleAddToLearningPath(skill);
                              }}
                              disabled={alreadyAdded}
                              aria-label={alreadyAdded ? "Already in learning path" : `Add ${skill} to learning path`}
                              className="flex items-center"
                            >
                              {alreadyAdded ? (
                                <CheckCircle size={12} className="text-success" />
                              ) : (
                                <PlusCircle size={12} className="cursor-pointer hover:text-error/70" />
                              )}
                            </button>
                          </span>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-caption text-on-surface-variant italic">None - full coverage.</p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Quick Scan — full width, sharing its row with the notes canvas
            from xl. Plain keyword matching against the JD text, not an AI
            call — labeled accordingly so it doesn't read as equally
            authoritative as the ATS score above, which is. */}
        {hasResults && insights && (
          <div className="col-span-2 lg:col-span-4 xl:col-span-2 2xl:col-span-3 bg-surface-container-lowest rounded-2xl p-md sm:p-lg border border-outline-variant/20 shadow-lg shadow-on-surface/5 hover:shadow-xl hover:shadow-on-surface/10 transition-shadow">
            <div className="flex items-center justify-between mb-md">
              <h2 className="text-headline-md text-on-surface flex items-center gap-sm font-semibold">
                <Lightbulb size={24} className="text-primary" />
                Quick Scan
                <InfoTooltip text="Seniority, location, pay, and culture signals pulled straight from the JD text you pasted - pattern-matched, not an AI call, so treat it as a hint rather than a verified fact." />
              </h2>
              <span className="hidden sm:inline text-caption text-on-surface-variant uppercase tracking-wider">
                Keyword-based, not AI-verified
              </span>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 xl:grid-cols-2 gap-sm sm:gap-md">
              <div className="min-w-0 bg-surface-container-lowest p-sm sm:p-md rounded-xl border border-outline-variant/30 flex items-start gap-md">
                <div className="hidden sm:flex w-10 h-10 bg-surface-container rounded-lg text-primary items-center justify-center shrink-0">
                  <Briefcase size={20} />
                </div>
                <div>
                  <h4 className="text-label-sm text-on-surface-variant uppercase tracking-wider mb-xs">Seniority</h4>
                  <p className="text-body-md text-on-surface font-medium">{insights.seniority}</p>
                  <p className="text-caption text-on-surface-variant mt-1">{insights.yearsNote || "No year req. found"}</p>
                </div>
              </div>
              <div className="min-w-0 bg-surface-container-lowest p-sm sm:p-md rounded-xl border border-outline-variant/30 flex items-start gap-md">
                <div className="hidden sm:flex w-10 h-10 bg-surface-container rounded-lg text-primary items-center justify-center shrink-0">
                  <MapPin size={20} />
                </div>
                <div>
                  <h4 className="text-label-sm text-on-surface-variant uppercase tracking-wider mb-xs">Location</h4>
                  <p className="text-body-md text-on-surface font-medium">{insights.location}</p>
                  <p className="text-caption text-on-surface-variant mt-1">{insights.locNote || "No region specified"}</p>
                </div>
              </div>
              <div className="min-w-0 bg-surface-container-lowest p-sm sm:p-md rounded-xl border border-outline-variant/30 flex items-start gap-md">
                <div className="hidden sm:flex w-10 h-10 bg-surface-container rounded-lg text-primary items-center justify-center shrink-0">
                  <Money size={20} />
                </div>
                <div>
                  <h4 className="text-label-sm text-on-surface-variant uppercase tracking-wider mb-xs">Compensation</h4>
                  <p className="text-body-md text-on-surface font-medium">{insights.comp}</p>
                  <p className="text-caption text-on-surface-variant mt-1">{insights.compNote}</p>
                </div>
              </div>
              <div className="min-w-0 bg-surface-container-lowest p-sm sm:p-md rounded-xl border border-outline-variant/30 flex items-start gap-md">
                <div className="hidden sm:flex w-10 h-10 bg-surface-container rounded-lg text-primary items-center justify-center shrink-0">
                  <Brain size={20} />
                </div>
                <div>
                  <h4 className="text-label-sm text-on-surface-variant uppercase tracking-wider mb-xs">Key Vibe</h4>
                  <p className="text-body-md text-on-surface font-medium">{insights.cultureVibe}</p>
                  <p className="text-caption text-on-surface-variant mt-1">{insights.cultureNote}</p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Notes canvas — something about yourself this analysis reminded
            you of, kept in the profile's Miscellaneous for any tailoring.
            Right of Quick Scan from xl (half there, a quarter from 2xl,
            where a quarter is wide enough to edit in); its own row below. */}
        {hasResults && (
          <MiscNotesCanvas
            className={
              insights
                ? "col-span-2 lg:col-span-4 xl:col-span-2 2xl:col-span-1"
                : "col-span-2 lg:col-span-4"
            }
          />
        )}
      </div>

      {/* Previous Analyses — always shown below bento grid */}
      {jds.length > 0 && (
        <div className="bg-surface-container-lowest rounded-2xl p-lg border border-outline-variant/20 shadow-lg shadow-on-surface/5 hover:shadow-xl hover:shadow-on-surface/10 transition-shadow">
          <h2 className="text-headline-md text-on-surface flex items-center gap-xs sm:gap-sm mb-sm sm:mb-md font-semibold">
            <Lightbulb size={20} className="text-primary" />
            Previous Analyses
          </h2>
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-sm sm:gap-md">
            {jds.map((jd) => (
              <div
                key={jd.id}
                className="min-w-0 p-sm sm:p-md rounded-xl border border-outline-variant/20 hover:border-primary/40 hover:bg-surface-container transition-all flex flex-col gap-xs sm:gap-sm relative"
              >
                {/* Delete menu */}
                <button
                  onClick={(e) => { e.stopPropagation(); setOpenMenuId(openMenuId === jd.id ? null : jd.id); }}
                  className="absolute top-sm right-sm p-xs rounded-lg text-on-surface-variant hover:text-error hover:bg-surface-container-high transition-all"
                  aria-label="More options"
                >
                  <DotsThreeVertical size={16} weight="bold" />
                </button>
                {openMenuId === jd.id && (
                  <>
                    <div className="fixed inset-0 z-10" onClick={() => setOpenMenuId(null)} />
                    <div className="absolute top-8 right-sm z-20 bg-surface-container-lowest border border-outline-variant/30 rounded-xl shadow-lg overflow-hidden min-w-[110px]">
                      <button
                        onClick={(e) => { e.stopPropagation(); handleDeleteJd(jd.id); }}
                        className="w-full flex items-center gap-sm px-md py-sm text-label-sm text-error hover:bg-error/10 transition-colors"
                      >
                        <Trash size={14} />
                        Delete
                      </button>
                    </div>
                  </>
                )}

                {/* Rename field — always visible */}
                <div className="flex items-center gap-xs pr-lg">
                  <input
                    value={editingTitleId === jd.id ? editTitleValue : jd.title}
                    onFocus={() => { setEditingTitleId(jd.id); setEditTitleValue(jd.title); }}
                    onChange={(e) => setEditTitleValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") saveRenameJd(jd.id);
                      if (e.key === "Escape") setEditingTitleId(null);
                    }}
                    className={`flex-1 truncate text-label-md text-on-surface bg-transparent border rounded-lg px-sm py-xs outline-none min-w-0 transition-all ${
                      editingTitleId === jd.id
                        ? "border-primary/50 bg-surface-container focus:ring-2 focus:ring-primary/30"
                        : "border-transparent hover:border-outline-variant/40"
                    }`}
                  />
                  {editingTitleId === jd.id && (
                    <>
                      <button
                        onClick={() => saveRenameJd(jd.id)}
                        disabled={!editTitleValue.trim()}
                        className="p-xs rounded-lg bg-primary text-on-primary hover:opacity-90 transition-opacity disabled:opacity-40 shrink-0"
                        aria-label="Save"
                      >
                        <Check size={13} weight="bold" />
                      </button>
                      <button
                        onClick={() => setEditingTitleId(null)}
                        className="p-xs rounded-lg text-on-surface-variant hover:text-error transition-colors shrink-0"
                        aria-label="Cancel"
                      >
                        <X size={13} />
                      </button>
                    </>
                  )}
                </div>

                <p className="text-caption text-on-surface-variant -mt-xs px-xs">
                  {formatDate(jd.created_at)} ·{" "}
                  <button onClick={() => router.push(`/jd/${jd.id}`)} className="py-sm -my-sm hover:text-primary transition-colors">
                    <span className="sm:hidden">View →</span>
                    <span className="hidden sm:inline">View analysis →</span>
                  </button>
                </p>

                {/* The résumé saved for this JD from the Studio's "Save to JD". */}
                {jd.tailored_resume_id && (
                  <button
                    type="button"
                    onClick={() => {
                      setJd(jd.id, jd.raw_text);
                      router.push(`/studio/${jd.tailored_resume_id}/preview`);
                    }}
                    className="flex items-center gap-xs rounded-lg border border-success/30 bg-success-container/25 px-sm py-xs text-caption font-semibold text-on-success-container hover:border-success/60 transition-colors"
                  >
                    <FileText size={14} weight="fill" className="text-success shrink-0" />
                    <span className="min-w-0 flex-1 truncate text-left"><span className="sm:hidden">Tailored</span><span className="hidden sm:inline">Tailored résumé saved</span></span>
                    <span className="shrink-0 whitespace-nowrap text-primary">Open<span className="max-[359px]:hidden"> →</span></span>
                  </button>
                )}

                <select
                  value={jd.status}
                  onChange={(e) => handleJdStatusChange(jd.id, e.target.value as JDStatus)}
                  className="w-full px-sm py-xs rounded-lg text-caption font-semibold bg-surface-container border border-outline-variant/30 text-on-surface-variant cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary/30"
                >
                  {STATUS_ORDER.map((s) => (
                    <option key={s} value={s}>{STATUS_LABEL[s]}</option>
                  ))}
                </select>

              </div>
            ))}
          </div>
        </div>
      )}

      {jds.length === 0 && !hasResults && (
        <div className="bg-surface-container-lowest rounded-2xl p-lg border border-outline-variant/20 shadow-lg shadow-on-surface/5 flex items-center justify-center py-xl text-center">
          <div>
            <p className="text-body-md text-on-surface font-medium mb-xs">No analyses yet</p>
            <p className="text-body-sm text-on-surface-variant">Paste a job description above to get started.</p>
          </div>
        </div>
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
                className={`flex-1 py-sm rounded-lg border border-outline-variant/50 text-label-md text-on-surface hover:bg-surface-container ${FOCUS_RING}`}
              >
                Later
              </button>
              <button
                onClick={() => router.push(`/interview?jd=${encodeURIComponent(interviewPrompt.jdId)}`)}
                data-autofocus
                className={`flex-[1.4] py-sm rounded-lg bg-primary text-on-primary text-label-md font-semibold hover:bg-primary-container ${FOCUS_RING}`}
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

    </div>
  );
}
