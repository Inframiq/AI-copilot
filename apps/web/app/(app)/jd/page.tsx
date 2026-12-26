"use client";
import { isResumeLimitCancelled } from "@/stores/resume-limit-store";
import { useEffect, useLayoutEffect, useMemo, useState, useRef } from "react";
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
import { ApiError, apiClient } from "@/lib/api-client";
import { lostReply } from "@/lib/lost-reply";
import { GOES_WITH_JOB, otherJobs, postingProblem, saveJob } from "@/lib/save-job";
import { useJobCosts } from "@/lib/use-costs";
import { useNotice } from "@/lib/use-notice";
import { DoneNotice } from "@/components/ui/DoneNotice";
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
import { Page, PageHeader, Panel } from "@/components/ui/Page";
import { EmptyStage } from "@/components/ui/EmptyStage";
import { PostingScene } from "@/components/ui/empty-scenes";
import { PostingField } from "@/components/jd/MarkedPosting";
import { splitCertifications } from "@/lib/job-certifications";
import { JobSections, skillCounts } from "@/components/jd/JobSections";
import { CertificationGroup, MatchVerdict, ScoreRing, SkillGroup } from "@/components/jd/MatchVerdict";
import { markPosting } from "@/lib/mark-posting";
import { BTN_DANGER, BTN_ICON, BTN_MD, BTN_PRIMARY, BTN_QUIET, BTN_SECONDARY, BTN_SM, FIELD, PANEL } from "@/components/ui/controls";
import { TargetCompanyField } from "@/components/tailoring/TargetCompanyField";
import type { JobDescription, JDStatus, Resume, LearningItem } from "@career-copilot/types";
import { formatDate } from "@/lib/format-date";
import { STATUS_DOT, STATUS_LABEL } from "@/lib/jd-status";
import { usePrepAccess } from "@/lib/prep-access";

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
  // A posting typed here and not saved yet comes back before either.
  const [jdText, setJdText] = useState(() => {
    const s = useTailoringStore.getState();
    return s.posting?.text ?? (s.jobDone ? "" : s.jdText);
  });
  // The job being saved, before its analysis or its tailoring starts.
  const [saving, setSaving] = useState<"analyze" | "tailor" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const setJd = useTailoringStore((s) => s.setJd);
  const jdId = useTailoringStore((s) => s.jdId);
  const runAnalysis = useTailoringStore((s) => s.runAnalysis);
  // Held in the store, so leaving the page and coming back still shows it.
  const isAnalyzing = useTailoringStore((s) => s.isAnalyzing);
  const analysisError = useTailoringStore((s) => s.analysisError);
  const isSubmitting = isAnalyzing || saving === "analyze";
  const busy = isSubmitting || saving !== null;
  // The profile's own analysis, not the shared fields: those follow the
  // tailored résumé once a run completes, and this panel is about the résumé
  // saved in the profile.
  const profileAnalysis = useTailoringStore((s) => s.profileAnalysis);
  const atsScore = profileAnalysis?.atsScore ?? null;
  const matchedSkills = profileAnalysis?.matchedSkills ?? [];
  const missingSkills = profileAnalysis?.missingSkills ?? [];
  const certifications = profileAnalysis?.certifications ?? [];
  const sections = profileAnalysis?.sections;
  const matched = splitCertifications(matchedSkills, certifications);
  const missing = splitCertifications(missingSkills, certifications);
  const sessionId = useTailoringStore((s) => s.sessionId);
  const storedJdText = useTailoringStore((s) => s.jdText);
  const storeResumeId = useResumeStore((s) => s.resumeId);
  const [tailorError, setTailorError] = useState<string | null>(null);
  // Held here, not in the store: editing the JD text calls setJd, which
  // clears the store's company. handleTailor writes it once the JD is final.
  const [company, setCompany] = useState(() => {
    const s = useTailoringStore.getState();
    return s.posting?.company ?? (s.jobDone ? "" : s.companyName);
  });
  // Before the first paint, so the finished analysis never shows.
  useLayoutEffect(() => {
    const s = useTailoringStore.getState();
    if (s.jobDone) s.resetStore();
  }, []);
  // The posting in the box is the one the store's results are about.
  const sameText = storedJdText.trim() === jdText.trim();
  // What is typed here outlives the page until it is saved: setting up a
  // profile halfway used to lose the posting.
  const unsaved = jdText !== storedJdText || !jdId;
  useEffect(() => {
    useTailoringStore.getState().setPosting(unsaved && jdText.trim() ? { text: jdText, company } : null);
  }, [unsaved, jdText, company]);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => { here.current = false; };
  }, []);
  const costs = useJobCosts();
  const { locked: prepLocked } = usePrepAccess();
  const [interviewPrompt, setInterviewPrompt] = useState<{ jdTitle: string; jdId: string } | null>(null);
  // Pending "Save As" — set when the user Analyzes or Tailors new JD text,
  // cleared once they confirm a name (or cancel) in SaveAnalysisModal. `then`
  // is what runs once it is saved: Tailor used to skip the name and save the
  // JD under its first line.
  const [pendingSave, setPendingSave] = useState<{ text: string; then: "analyze" | "tailor" } | null>(null);
  const pendingSaveText = pendingSave?.text ?? null;
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<{ jd: JobDescription; busy: boolean; error: string | null } | null>(null);
  // Why the last change to the list, or to the learning path, didn't save.
  const [listError, setListError] = useState<string | null>(null);
  const [learningError, setLearningError] = useState<string | null>(null);
  const { notice, say } = useNotice();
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
  // The résumés there were before an upload whose reply was lost: the server
  // may have read it, and charged for it, all the same.
  const uploadLostAfter = useRef<Set<string> | null>(null);
  const queryClient = useQueryClient();

  // Same checks as the server's upload: a PDF, at most 10 MB.
  function pickOverrideFile(f: File) {
    if (!f.name.toLowerCase().endsWith(".pdf")) { setOverrideError("Only PDF files are supported. Convert your resume to PDF and re-upload."); return; }
    if (f.size > 10 * 1024 * 1024) { setOverrideError("File must be smaller than 10 MB."); return; }
    uploadLostAfter.current = null;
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
  const savedJd = jdId && sameText ? jds.find((j) => j.id === jdId) : undefined;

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
    setListError(null);
    try {
      await apiClient.updateJdStatus(id, status);
    } catch (err) {
      console.error("Failed to update JD status:", err);
      setListError("The status wasn't saved. Try again.");
      queryClient.invalidateQueries({ queryKey: ["jds"] });
      return;
    }
    void queryClient.invalidateQueries({ queryKey: ["jd", id] });
    if (status !== "interview" || prepLocked) return;
    // Only once something has been tailored for it: that is what interview
    // prep is built from. The status is saved whatever this answers.
    const latest = await apiClient.getLatestJdSession(id).catch(() => null);
    if (latest?.session_id && here.current) setInterviewPrompt({ jdTitle: jd?.title ?? "this role", jdId: id });
  }

  async function handleAddToLearningPath(skill: string) {
    const activeJd = jds.find((j) => j.id === jdId);
    const sourceTitle = activeJd?.title || (storedJdText || jdText).trim().split("\n")[0].slice(0, 120) || undefined;
    setLearningError(null);
    try {
      const item = await apiClient.addLearningItem({ skill, source_jd_title: sourceTitle });
      queryClient.setQueryData<LearningItem[]>(["learning"], (list) => [item, ...(list ?? [])]);
    } catch (err) {
      console.error("Failed to add to learning path:", err);
      setLearningError(`${skill} wasn't added to the learning path. Try again.`);
    }
  }

  async function handleDeleteJd() {
    if (!deleting || deleting.busy) return;
    const { jd } = deleting;
    setDeleting({ jd, busy: true, error: null });
    try {
      await apiClient.deleteJd(jd.id);
    } catch (err) {
      // Deleted already, in another tab.
      if (!(err instanceof ApiError && err.status === 404)) {
        console.error("Failed to delete JD:", err);
        setDeleting({ jd, busy: false, error: "The job wasn't deleted. Check the connection and try again." });
        return;
      }
    }
    setDeleting(null);
    queryClient.setQueryData<JobDescription[]>(["jds"], (list) => list?.filter((j) => j.id !== jd.id));
    // Its interview questions and letters went with it.
    void queryClient.invalidateQueries({ queryKey: ["myQuestions"] });
    void queryClient.invalidateQueries({ queryKey: ["coverLetters"] });
    const store = useTailoringStore.getState();
    if (store.jdId === jd.id) {
      // The one open here: its posting stays in the box, unsaved.
      store.setJd("", store.jdText);
      useTailoringStore.setState({ sessionId: null });
    }
    say("Job deleted");
  }

  async function saveRenameJd(id: string) {
    const trimmed = editTitleValue.trim();
    if (!trimmed) return;
    setEditingTitleId(null);
    if (trimmed === jds.find((j) => j.id === id)?.title) return;
    setListError(null);
    queryClient.setQueryData<JobDescription[]>(["jds"], (list) =>
      list?.map((j) => (j.id === id ? { ...j, title: trimmed } : j))
    );
    try {
      await apiClient.updateJdTitle(id, trimmed);
      void queryClient.invalidateQueries({ queryKey: ["jd", id] });
      void queryClient.invalidateQueries({ queryKey: ["myQuestions"] });
    } catch (err) {
      console.error("Failed to rename JD:", err);
      setListError("The new name wasn't saved. Try again.");
      queryClient.invalidateQueries({ queryKey: ["jds"] });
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
  const overrideResume = resumes.find((r) => r.id === overrideResumeId);
  // Failed, with nothing from before to show: not the same as having none.
  const profileMissing = careerProfile === undefined && profileQuery.isError;
  const noResume = profileMissing
    ? "Your profile didn't load. Retry above, or choose a resume."
    : "Set up your profile first so we can compute your ATS match score.";
  const loads = [jdsQuery, profileQuery, resumesQuery, learningQuery];

  async function handleOverrideUpload() {
    if (!overrideFile) return;
    setOverrideUploading(true); setOverrideError(null);
    const before = new Set(resumes.map((r) => r.id));
    try {
      const had = uploadLostAfter.current;
      const made = had
        ? (await apiClient.getResumes()).find((r) => !had.has(r.id) && r.original_file_name === overrideFile.name)
        : undefined;
      uploadLostAfter.current = null;
      let id = made?.id;
      if (!id) {
        const read = await apiClient.parseResumeFile(overrideFile, STANDARD_TEMPLATE);
        id = read.id;
        // Points the résumé printed under no job wait in the profile's
        // Miscellaneous, under their heading, for a later review to place.
        fileUnplacedPoints(read.unplaced)
          .then((p) => p && queryClient.setQueryData(["careerProfile"], p))
          .catch(console.error);
      }
      // Reading the PDF is a model call: it costs a credit.
      queryClient.invalidateQueries({ queryKey: ["subscription"] });
      await queryClient.invalidateQueries({ queryKey: ["resumes"] });
      setOverrideResumeId(id);
      setOverrideMode("none");
      setOverrideFile(null);
    } catch (e: unknown) {
      if (isResumeLimitCancelled(e)) return;
      if (lostReply(e) && resumesQuery.isSuccess) uploadLostAfter.current ??= before;
      setOverrideError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setOverrideUploading(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!jdText.trim() || busy) return;
    if (!activeResumeId) {
      setError(noResume);
      return;
    }
    setError(null);
    setTailorError(null);

    // Unchanged from the JD already loaded/saved in this session — this is
    // a reanalyze, not a new save, so it shouldn't ask for a name (and
    // shouldn't even hit /jd — runAnalysis reuses the existing jdId).
    if (jdId && sameText) {
      // A company typed and not saved counts for this analysis too.
      useTailoringStore.getState().setCompanyName(company.trim());
      void runAnalysis(activeResumeId);
      return;
    }

    // New or changed content — opens SaveAnalysisModal. The actual
    // create+analyze happens in handleConfirmSaveAs once the user names it
    // (and resolves any name conflict), same as a file manager's Save As.
    const problem = postingProblem(jdText);
    if (problem) setError(problem);
    else setPendingSave({ text: jdText, then: "analyze" });
  }

  async function handleConfirmSaveAs(name: string, replaceId?: string) {
    const pending = pendingSave;
    setPendingSave(null);
    if (!pending || !activeResumeId || saving) return;
    const { text, then } = pending;
    setSaving(then);
    try {
      const jd = await saveJob({ name, text, company, replaceId });
      void queryClient.invalidateQueries({ queryKey: ["jds"] });
      // Left while it was saving: it is in the list, and nothing more is
      // started or opened over what the user went on to.
      if (!here.current) return;
      if (then === "tailor") {
        startTailoring(jd.id, text, false);
        return;
      }
      // Use the local jdText we sent — don't rely on the backend echoing it back
      setJd(jd.id, text);
      useTailoringStore.getState().setCompanyName(company.trim());
      // Read-only analysis only — this does NOT touch the resume. Tailoring
      // (which rewrites bullets and regenerates the PDF) is a separate,
      // explicit action via the "Tailor Resume" button once results are in.
      void runAnalysis(activeResumeId);
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : "Couldn't save the job description";
      if (then === "tailor") setTailorError(message);
      else setError(message);
    } finally {
      setSaving(null);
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
    if (busy) return;
    if (!activeResumeId) {
      setTailorError(noResume);
      return;
    }
    setError(null);
    setTailorError(null);
    // A JD not saved yet (or changed since) is named first, as Analyze does.
    if (!jdId || !sameText) {
      const problem = postingProblem(jdText);
      if (problem) setTailorError(problem);
      else setPendingSave({ text: jdText, then: "tailor" });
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
    if (sameJd && profileAnalysis && atsScore !== null) {
      useTailoringStore.getState().setAnalysisResults({ resumeId: profileAnalysis.resumeId, atsScore, matchedSkills, missingSkills, certifications, sections, companyKeywords });
    }
    // After setJd, which may have cleared it: the review page starts the run
    // on arrival, so this is when the company has to be in the store.
    useTailoringStore.getState().setCompanyName(company.trim());
    useTailoringStore.getState().discardPending();
    useTailoringStore.getState().askToTailor();
    useTailoringStore.getState().setPosting(null);
    // The JD path lands on the tailoring review, not the six-section
    // Builder: arriving here you have already said what you want.
    router.push(`/studio/${activeResumeId}/review`);
  }

  /** The + on a skill or certification the resume lacks. */
  const learnButton = (skill: string) => {
    const alreadyAdded = learningItems.some((li) => li.skill.toLowerCase() === skill.toLowerCase());
    return (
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
          <PlusCircle size={16} className="transition-opacity hover:opacity-70" />
        )}
      </button>
    );
  };

  const hasResults = atsScore !== null && sameText;
  const otherResume = !!profileAnalysis && !!activeResumeId && profileAnalysis.resumeId !== activeResumeId;
  // Extract insights from the stored JD text when results are available
  const insights = hasResults && storedJdText ? extractInsights(storedJdText) : null;

  // The posting with its skills marked, once it has been analyzed. Not while
  // it is being changed: those marks belong to the text that was read.
  const runs = useMemo(
    () =>
      profileAnalysis && sameText
        ? markPosting(jdText, profileAnalysis.matchedSkills, profileAnalysis.missingSkills)
        : null,
    [profileAnalysis, sameText, jdText]
  );

  const header = (
    <PageHeader
      title="JD Analyzer"
      description="Paste a job description to see how well your resume fits it, which skills match and which are missing."
      actions={
        !ready ? (
          <span aria-hidden className="skeleton h-8 w-72 max-w-full rounded-lg" />
        ) : activeResumeId ? (
          <div className="flex min-w-0 items-center gap-xs">
            <CheckCircle size={18} weight="fill" className="shrink-0 text-success" />
            <p className={`min-w-0 text-label-md font-normal text-on-surface ${overrideResumeId ? "max-w-[20rem] truncate" : ""}`}>
              {overrideResumeId
                ? `Analyzing against ${overrideResume?.title ?? "the chosen resume"}`
                : careerProfile?.master_resume_id
                  ? "Analyzing against your saved profile"
                  : "Analyzing against your resume"}
            </p>
            {overrideResumeId ? (
              <button
                onClick={() => { setOverrideResumeId(null); setOverrideMode("none"); }}
                className={`${BTN_SECONDARY} ${BTN_SM} ml-sm`}
              >
                Revert to profile
              </button>
            ) : (
              <button
                onClick={() => setOverrideMode(overrideMode === "none" ? "pick" : "none")}
                aria-expanded={overrideMode !== "none"}
                aria-label="Use a different resume"
                className={`${BTN_SECONDARY} ${BTN_SM} ml-sm`}
              >
                Change
              </button>
            )}
          </div>
        ) : null
      }
    />
  );

  if (!ready) {
    return (
      <Page>
        {header}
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
        show={loads.some((q) => q.isError)}
        onRetry={() => loads.forEach((q) => { if (q.isError) void q.refetch(); })}
        isRetrying={loads.some((q) => q.isError && q.isFetching)}
        message="Can't reach the server - part of this page isn't loading right now. Your data is safe."
      />

      {/* Page Header */}
      {header}

      {/* Nothing to compare the job with yet. */}
      {!profileLoading && !profileMissing && !activeResumeId && (
        <div className="flex min-h-12 flex-wrap items-center gap-x-md gap-y-xs rounded-2xl border border-tertiary/25 bg-tertiary-container px-md py-xs sm:px-lg">
          <WarningCircle size={18} weight="fill" className="-mr-xs shrink-0 text-tertiary" />
          <p className="min-w-[12rem] flex-1 text-label-md text-on-tertiary-container">
            No profile set - match score won&apos;t be computed.
          </p>
          <Link href="/profile" className={`${BTN_SECONDARY} ${BTN_SM}`}>
            Set up Profile
          </Link>
          <button onClick={() => setOverrideMode("upload")} className={`${BTN_QUIET} ${BTN_SM} -mr-sm`}>
            or upload a resume
          </button>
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
                <p className="text-body-sm text-on-surface-variant text-center py-md">
                  {resumesQuery.isError ? "The saved resumes didn't load. Retry above." : "No saved resumes. Upload one instead."}
                </p>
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
              <button type="button" onClick={handleClearJd} disabled={busy} className={`${BTN_QUIET} ${BTN_SM} -mr-sm`}>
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
                <PostingField
                  id="jd-text"
                  value={jdText}
                  onChange={handleJdTextChange}
                  runs={runs}
                  readOnly={busy}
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
            {(error ?? analysisError) && <p role="alert" className="text-body-sm text-error">{error ?? analysisError}</p>}
            {tailorError && <p role="alert" className="text-body-sm text-error">{tailorError}</p>}

            {/* Analyze is the quieter step (a score); Tailor is the main one. */}
            <div className="grid grid-cols-2 gap-x-sm gap-y-xs">
              <button type="submit" disabled={busy || !jdText.trim()} className={`${BTN_SECONDARY} ${BTN_MD}`}>
                <MagnifyingGlass size={18} />
                {isSubmitting ? "Analyzing…" : "Analyze"}
              </button>
              <button
                type="button"
                onClick={handleTailor}
                disabled={busy || !activeResumeId || !jdText.trim()}
                className={`${BTN_PRIMARY} ${BTN_MD}`}
              >
                <Sparkle size={18} />
                {saving === "tailor" ? "Saving…" : sessionId && sameText ? "Re-tailor" : "Tailor"}
              </button>
              <p className="text-center text-caption text-on-surface-variant">{costs.analyze}</p>
              <p className="text-center text-caption text-on-surface-variant">{hasResults && profileAnalysis?.resumeId === activeResumeId ? costs.tailor : costs.tailorUnchecked}</p>
            </div>
          </form>
        </Panel>

        <Panel
          // Phones: no empty placeholder under the form; the panel arrives with the analysis.
          className={`lg:col-span-2 ${!hasResults && !isSubmitting ? "max-sm:hidden" : ""}`}
          bodyClassName="gap-lg"
          title="What this job asks for"

          info="The score is how well the resume covers this job. Below it, everything the job asks for, and whether the resume shows it."
        >
          {!hasResults ? (
            isSubmitting ? (
              <EmptyStage fill status scene={<PostingScene reading />} tone="mint" title="Reading the job posting">
                Comparing what it asks for with the resume.
              </EmptyStage>
            ) : (
              <EmptyStage fill scene={<PostingScene />} tone="mint" title="No analysis yet">
                The match score shows here, and the posting is marked with the skills found on the resume and the ones missing.
              </EmptyStage>
            )
          ) : (
            <>
              {otherResume && (
                <p role="status" className="text-body-sm text-on-surface-variant">
                  This score is for another resume. Analyze again to score the one chosen above.
                </p>
              )}
              <MatchVerdict
                score={atsScore}
                {...(sections?.length ? skillCounts(sections) : { matched: matched.skills.length, missing: missing.skills.length })}
              />

              {sections?.length ? (
                <>
                  {/* The + adds a skill to the learning path; which gaps
                      tailoring closes is decided on the review screen. */}
                  <JobSections sections={sections} action={learnButton} />
                  {learningError && <p role="alert" className="text-body-sm text-error">{learningError}</p>}
                </>
              ) : matchedSkills.length === 0 && missingSkills.length === 0 ? (
                <p className="text-body-sm text-on-surface-variant">No keyword data returned from the analysis.</p>
              ) : (
                <>
                  <SkillGroup kind="matched" skills={matched.skills} />

                  {/* The + adds a skill to the learning path; which gaps
                      tailoring closes is decided on the review screen,
                      ranked by ATS impact. */}
                  <SkillGroup
                    kind="missing"
                    skills={missing.skills}
                    action={learnButton}
                  />
                  <CertificationGroup held={matched.certifications} missing={missing.certifications} action={learnButton} />
                  {learningError && <p role="alert" className="text-body-sm text-error">{learningError}</p>}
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
          {listError && <p role="alert" className="px-md pb-sm text-body-sm text-error sm:px-lg">{listError}</p>}
          <ul className="divide-y divide-line">
            {jds.map((jd) => (
              <li
                key={jd.id}
                className="relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-sm gap-y-sm px-md py-3 sm:px-lg lg:grid-cols-[minmax(0,1fr)_auto_168px_148px_32px] lg:gap-x-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <ScoreRing score={jd.ats_score} />
                <div className="min-w-0 flex-1">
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
                  </p>
                </div>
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
                      <FileText size={16} weight="fill" className="text-success max-2xs:hidden" />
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
                          onClick={(e) => { e.stopPropagation(); setOpenMenuId(null); setDeleting({ jd, busy: false, error: null }); }}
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

      {deleting && (
        <Sheet
          labelledBy="delete-job-title"
          describedBy="delete-job-help"
          onClose={() => setDeleting(null)}
          dismissible={!deleting.busy}
        >
          <SheetBody>
            <SheetHeader eyebrow="Delete job" tone="text-error" titleId="delete-job-title"
              title={<>Delete &ldquo;{deleting.jd.title}&rdquo;?</>} descriptionId="delete-job-help">
              This also deletes {GOES_WITH_JOB}, and can&apos;t be undone. Saved résumés stay.
            </SheetHeader>
            {deleting.error && <p role="alert" className="text-body-sm text-error">{deleting.error}</p>}
            <div className="flex gap-sm">
              <button type="button" onClick={() => setDeleting(null)} disabled={deleting.busy} data-autofocus
                className={`${BTN_SECONDARY} ${BTN_MD} flex-1`}>
                Cancel
              </button>
              <button type="button" onClick={() => void handleDeleteJd()} disabled={deleting.busy}
                className={`${BTN_DANGER} ${BTN_MD} flex-1`}>
                {deleting.busy ? "Deleting…" : "Delete"}
              </button>
            </div>
          </SheetBody>
        </Sheet>
      )}

      {pendingSaveText && (
        <SaveAnalysisModal
          defaultName={pendingSaveText.trim().split("\n")[0].slice(0, 120) || "Untitled JD"}
          existingTitles={otherJobs(jds, pendingSaveText)}
          onCancel={() => setPendingSave(null)}
          onConfirm={handleConfirmSaveAs}
          {...(pendingSave?.then === "tailor"
            ? { title: "Save job description as", confirmLabel: "Save & tailor" }
            : {})}
        />
      )}
      <DoneNotice text={notice} />
    </Page>
  );
}
