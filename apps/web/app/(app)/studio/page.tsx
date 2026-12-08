"use client";
import { isResumeLimitCancelled } from "@/stores/resume-limit-store";
import { useEffect, useState, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle, UploadSimple, FilePdf, FileDoc, Spinner, Trash, MagnifyingGlassPlus } from "@phosphor-icons/react";
import Image from "next/image";
import { apiClient } from "@/lib/api-client";
import { ConnectionErrorBanner } from "@/components/ui/ConnectionErrorBanner";
import { SummaryCostNote } from "@/components/resume/SummaryCostNote";
import { UPLOAD_COST, summaryWillBeWritten, writeMissingSummary } from "@/lib/missing-summary";
import { STANDARD_TEMPLATE, TEMPLATE_SET_LABELS, startingFontFor, templatesInSet, type TemplateSet } from "@/lib/resume-templates";
import { TemplatePreviewSheet } from "@/components/studio/TemplatePreviewSheet";
import { fileUnplacedPoints, getCareerProfile, profileToResumeContent } from "@/lib/career-profile-client";
import { usePageReady } from "@/lib/reveal";
import type { Resume } from "@career-copilot/types";
import { formatDate } from "@/lib/format-date";

const SETS: TemplateSet[] = ["student", "professional"];

// A single stable reference reused as the query's "no data yet" fallback.
// A fresh `[]` literal in the destructuring default (the previous code) is a
// new array every render, which the effect below depends on — once the
// query settles into an error state (data stays undefined forever, unlike
// the loading state which the effect explicitly skips), every render feeds
// the effect a "changed" dependency, every effect run calls setState, and
// every setState triggers the next render: an infinite loop that pegs the
// main thread and freezes the page on whatever was last painted.
const EMPTY_RESUMES: Resume[] = [];

type Mode = "blank" | "upload";

export default function StudioIndexPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [selected, setSelected] = useState<string>(STANDARD_TEMPLATE);
  // The picker's tab. Starts on the set that matches the status in the
  // Profile (Student → Student / fresher); the user can switch either way.
  const [templateSet, setTemplateSet] = useState<TemplateSet>("professional");
  const [setChosen, setSetChosen] = useState(false);
  const pickerTemplates = templatesInSet(templateSet);
  // Index into pickerTemplates of the template open full size, or null.
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [mode, setMode] = useState<Mode>("blank");
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // When resumes exist, show a prompt instead of silently redirecting
  const [existingResumes, setExistingResumes] = useState<Resume[]>([]);
  const [showPrompt, setShowPrompt] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Set once the effect below has sorted the loaded résumés, so the page
  // never shows "create a new résumé" for a frame before the list.
  const [synced, setSynced] = useState(false);

  const resumesQuery = useQuery<Resume[]>({
    queryKey: ["resumes"],
    queryFn: () => apiClient.getResumes(),
    staleTime: 2 * 60 * 1000,
  });
  // EMPTY_RESUMES, not a fresh `?? []` literal — see its definition above.
  const resumes = resumesQuery.data ?? EMPTY_RESUMES;
  const isLoading = resumesQuery.isLoading;
  const { data: careerProfile } = useQuery({ queryKey: ["careerProfile"], queryFn: getCareerProfile });

  // A new résumé is filled from the Profile, so one with no summary gets one
  // written — only when this page has said what it costs (handleCreate).
  const writesSummary = mode === "blank" && !!careerProfile
    && summaryWillBeWritten("new-resume", profileToResumeContent(careerProfile));
  // Written and paid for, kept for a retry when the create itself fails.
  const [writtenSummary, setWrittenSummary] = useState<string | null>(null);

  function chooseSet(next: TemplateSet) {
    setTemplateSet(next);
    setSetChosen(true);
    setPreviewIndex(null);
    // The selection follows the tab, so Create never uses a template the
    // user can no longer see.
    if (!templatesInSet(next).some((t) => t.id === selected)) setSelected(templatesInSet(next)[0].id);
  }

  // Once the Profile loads, a student starts on the Student / fresher tab —
  // unless they already picked a tab themselves.
  useEffect(() => {
    if (setChosen || careerProfile?.role_status !== "student") return;
    setTemplateSet("student");
    setSelected(templatesInSet("student")[0].id);
  }, [careerProfile?.role_status, setChosen]);

  // Single source of truth: always re-derive from the "resumes" query data,
  // for both the initial load AND any later mutation (delete, etc.) that
  // updates that cache. Previously this only handled the "has resumes"
  // case, so deleting down to zero left the effect doing nothing while a
  // separate manual state update in handleDeleteResume raced it and lost.
  useEffect(() => {
    if (isLoading) return;
    const sorted = [...resumes].sort(
      (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
    );
    setExistingResumes(sorted);
    setShowPrompt(resumes.length > 0);
    setSynced(true);
  }, [resumes, isLoading]);

  // The list (or the new-résumé form) and the shell appear together (lib/reveal).
  const ready = usePageReady(synced);

  async function handleDeleteResume(id: string) {
    if (deleteConfirm !== id) {
      setDeleteConfirm(id);
      return;
    }
    setDeleteConfirm(null);
    try {
      await apiClient.deleteResume(id);
      queryClient.setQueryData<Resume[]>(["resumes"], (list) =>
        list?.filter((r) => r.id !== id)
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete resume");
    }
  }

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const dropped = e.dataTransfer.files[0];
    if (dropped) acceptFile(dropped);
  }, []);

  function acceptFile(f: File) {
    const ok = f.name.endsWith(".pdf");
    if (!ok) { setError("Only PDF files are supported. Convert your resume to PDF and re-upload."); return; }
    if (f.size > 10 * 1024 * 1024) { setError("File must be smaller than 10 MB."); return; }
    setError(null);
    setFile(f);
    setMode("upload");
  }

  async function handleCreate() {
    setError(null);
    setIsWorking(true);
    try {
      let resume: Resume;
      if (mode === "upload" && file) {
        const uploaded = await apiClient.parseResumeFile(file, selected);
        resume = uploaded;
        // Reading the PDF is a model call: it costs a credit.
        queryClient.invalidateQueries({ queryKey: ["subscription"] });
        // Points the résumé printed under no job wait in the profile's
        // Miscellaneous, under their heading, for a later review to place.
        fileUnplacedPoints(uploaded.unplaced)
          .then((p) => p && queryClient.setQueryData(["careerProfile"], p))
          .catch(console.error);
      } else {
        // Pre-fill from the career profile (Profile page) so a new resume
        // starts with what's already known about the user instead of a
        // blank slate. getCareerProfile() itself already returns null (no
        // throw) for the ordinary "no profile yet" case — anything that
        // reaches this catch is a real failure (network/auth/DB), not a new
        // user, so it's logged rather than silently treated the same way.
        const profile = await getCareerProfile().catch((err) => {
          console.error("Failed to load career profile for new-resume prefill:", err);
          return null;
        });
        const content = profile
          ? profileToResumeContent(profile)
          : { contact: { name: "", email: "" }, experience: [], education: [], skills: [] };
        const summary = content.summary?.trim() ? null : writtenSummary
          ?? (writesSummary ? await writeMissingSummary(`new-resume-${crypto.randomUUID()}`, content) : null);
        setWrittenSummary(summary);
        if (summary) queryClient.invalidateQueries({ queryKey: ["subscription"] });
        const font = startingFontFor(selected);
        resume = await apiClient.createResume({
          title: "Untitled Resume",
          template_id: selected,
          content: summary ? { ...content, summary } : content,
          // A design drawn in serif starts in it; the Type panel can change it.
          ...(font ? { font_choice: font } : {}),
        });
      }
      router.push(`/studio/${resume.id}`);
    } catch (err) {
      if (!isResumeLimitCancelled(err)) setError(err instanceof Error ? err.message : "Something went wrong");
      setIsWorking(false);
    }
  }

  if (!ready) {
    return (
      <div aria-hidden className="flex-1 flex flex-col items-center justify-center gap-section p-gutter max-w-[32rem] mx-auto w-full">
        <div className="flex flex-col items-center gap-sm w-full">
          <div className="skeleton h-7 w-56 rounded-full" />
          <div className="skeleton h-4 w-72 max-w-full rounded-full" />
        </div>
        <div className="skeleton h-12 w-full rounded-xl" />
        <div className="w-full flex flex-col gap-sm">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton h-[72px] w-full rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }

  // Prompt: user has existing resumes — let them choose
  if (showPrompt && existingResumes.length > 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-section p-gutter max-w-[32rem] mx-auto w-full">
        <ConnectionErrorBanner
          show={resumesQuery.isError}
          onRetry={() => resumesQuery.refetch()}
          isRetrying={resumesQuery.isFetching}
        />
        <div className="text-center">
          <h2 className="text-headline-md text-on-surface font-semibold mb-sm">
            You have saved resumes
          </h2>
          <p className="text-body-md text-on-surface-variant">
            Continue editing an existing resume or start fresh with a new one.
          </p>
        </div>

        {error && <p className="text-body-sm text-error text-center">{error}</p>}

        <button
          onClick={() => setShowPrompt(false)}
          className="w-full py-md rounded-xl text-label-md text-on-primary bg-primary shadow-md hover:shadow-lg hover:scale-[0.98] active:scale-95 transition-all"
        >
          Create a new resume
        </button>

        <div className="flex items-center gap-md w-full">
          <div className="flex-1 h-px bg-outline-variant/30" />
          <span className="text-caption text-on-surface-variant">or</span>
          <div className="flex-1 h-px bg-outline-variant/30" />
        </div>

        {/* Existing resumes list */}
        <div className="w-full flex flex-col gap-sm">
          {existingResumes.map((r) => (
            <div
              key={r.id}
              className="flex items-center gap-md p-md rounded-2xl border border-outline-variant/20 bg-surface-container-lowest hover:border-primary/40 hover:shadow-md transition-all"
            >
              <button
                onClick={() => router.push(`/studio/${r.id}`)}
                className="flex items-center gap-md flex-1 min-w-0 text-left"
              >
                <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                  <CheckCircle size={20} weight="fill" className="text-primary" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-label-md text-on-surface font-semibold truncate">{r.title}</p>
                  <p className="text-caption text-on-surface-variant">
                    Last edited {formatDate(r.updated_at)}
                  </p>
                  {/* The profile's master résumé is deleted from Profile only. */}
                  {r.is_master && (
                    <p className="text-caption text-primary">Master résumé · delete it from Profile</p>
                  )}
                </div>
              </button>
              {!r.is_master && (
              <div className="flex flex-col items-end gap-xs shrink-0">
                <button
                  onClick={() => handleDeleteResume(r.id)}
                  aria-label="Delete resume"
                  className={`w-8 h-8 rounded-full flex items-center justify-center transition-all ${
                    deleteConfirm === r.id
                      ? "bg-error text-on-primary"
                      : "bg-surface-container hover:bg-error-container/50 text-on-surface-variant hover:text-error"
                  }`}
                >
                  <Trash size={16} />
                </button>
                {deleteConfirm === r.id && (
                  <span className="text-caption text-error whitespace-nowrap">Click again to confirm</span>
                )}
              </div>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  const fileIcon = file?.name.endsWith(".pdf") ? (
    <FilePdf size={32} className="text-error" />
  ) : (
    <FileDoc size={32} className="text-primary" />
  );

  return (
    <div className="flex-1 flex flex-col items-center justify-center gap-section p-gutter max-w-4xl mx-auto w-full">
      <ConnectionErrorBanner
        show={resumesQuery.isError}
        onRetry={() => resumesQuery.refetch()}
        isRetrying={resumesQuery.isFetching}
      />

      {/* Header */}
      <div className="text-center">
        <h2 className="text-headline-md text-on-surface font-semibold mb-sm">
          Resume Builder
        </h2>
        <p className="text-body-md text-on-surface-variant">
          Start from scratch or upload your existing resume - all templates are ATS-optimised.
        </p>
      </div>

      {/* Mode toggle */}
      <div className="flex items-center gap-xs bg-surface-container rounded-xl p-xs">
        {(["blank", "upload"] as const).map((m) => (
          <button
            key={m}
            onClick={() => setMode(m)}
            className={`px-lg py-sm rounded-lg text-label-sm font-medium transition-all ${
              mode === m
                ? "bg-surface-container-lowest text-primary shadow-sm"
                : "text-on-surface-variant hover:text-on-surface"
            }`}
          >
            {m === "blank" ? "Start Blank" : "Upload Resume"}
          </button>
        ))}
      </div>

      {/* Upload zone — only in upload mode */}
      {mode === "upload" && (
        <div className="w-full">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf"
            className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) acceptFile(f); }}
          />

          {file ? (
            /* ── File selected state ── */
            <div className="w-full rounded-2xl border border-primary/30 bg-primary/5 p-lg flex items-center gap-lg">
              <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                {fileIcon}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-label-md text-on-surface font-semibold truncate">{file.name}</p>
                <p className="text-caption text-on-surface-variant mt-xs">
                  {(file.size / 1024).toFixed(0)} KB · AI will extract all sections automatically
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFile(null)}
                className="shrink-0 text-caption text-on-surface-variant hover:text-error transition-colors px-md py-sm rounded-lg hover:bg-error-container/20"
              >
                Remove
              </button>
            </div>
          ) : (
            /* ── Drop zone ── */
            <div
              onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`w-full rounded-2xl border-2 border-dashed transition-all duration-200 ${
                isDragging ? "border-primary bg-primary/5" : "border-outline-variant/40 bg-surface-container/30"
              }`}
            >
              <div className="flex flex-col sm:flex-row items-center gap-md sm:gap-xl p-lg text-center sm:text-left">
                {/* Icon */}
                <div className={`w-16 h-16 rounded-2xl flex items-center justify-center shrink-0 transition-colors ${
                  isDragging ? "bg-primary/15" : "bg-surface-container"
                }`}>
                  <UploadSimple size={32} className={isDragging ? "text-primary" : "text-on-surface-variant/60"} />
                </div>

                {/* Text */}
                <div className="flex-1 min-w-0">
                  <p className="text-label-lg text-on-surface font-semibold">
                    {isDragging ? "Release to upload" : "Drop your resume here"}
                  </p>
                  <p className="text-body-sm text-on-surface-variant mt-xs">
                    PDF up to 10 MB · AI parses every section
                  </p>
                </div>

                {/* Browse button */}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="shrink-0 px-lg py-sm rounded-xl text-label-sm text-primary border border-primary/30 hover:bg-primary/5 hover:border-primary/60 transition-all"
                >
                  Browse files
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* CTA — right under the upload, above the templates: after
          choosing a file it is the next thing to press, not a scroll past
          every template away. Standard is already picked. */}
      <div className="flex flex-col items-center gap-sm">
        {writesSummary && !writtenSummary && !isWorking && <SummaryCostNote action="Creating" />}
        {mode === "upload" && (
          <p className="text-caption text-on-surface-variant text-center max-w-[24rem]">{UPLOAD_COST}</p>
        )}
        <button
          onClick={handleCreate}
          disabled={isWorking || (mode === "upload" && !file)}
          className="px-xl py-md rounded-xl text-label-md text-on-primary bg-primary shadow-lg shadow-primary/20 hover:shadow-xl hover:scale-[0.98] active:scale-95 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed disabled:scale-100 min-w-[240px] flex items-center justify-center gap-sm"
        >
          {isWorking ? (
            <>
              <Spinner size={18} className="animate-spin" />
              {mode === "upload" ? "Parsing resume…" : "Creating…"}
            </>
          ) : mode === "upload" && file ? (
            "Parse & Build Resume"
          ) : (
            "Create Resume"
          )}
        </button>
        {error && <p className="text-body-sm text-error text-center max-w-[24rem]">{error}</p>}
        {mode === "upload" && file && (
          <p className="text-caption text-on-surface-variant text-center max-w-[24rem]">
            AI will extract your contact info, experience, education, and skills - then you can edit everything before exporting.
          </p>
        )}
      </div>

      {/* Template picker */}
      <div className="w-full">
        <p className="text-label-sm text-on-surface-variant uppercase tracking-wider text-center">
          Choose a template
        </p>
        <p className="text-caption text-on-surface-variant mt-xs mb-md text-center">
          Can be changed later in the Studio.
        </p>
        <div role="tablist" aria-label="Template set" className="mx-auto mb-md flex w-fit gap-xs rounded-full bg-surface-container-low p-0.5">
          {SETS.map((s) => (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={templateSet === s}
              onClick={() => chooseSet(s)}
              className={`rounded-full px-md py-xs text-label-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                templateSet === s ? "bg-surface text-on-surface shadow-sm" : "text-on-surface-variant hover:text-on-surface"
              }`}
            >
              {TEMPLATE_SET_LABELS[s]}
            </button>
          ))}
        </div>
        <div role="tabpanel" aria-label={TEMPLATE_SET_LABELS[templateSet]} className="grid grid-cols-2 md:grid-cols-4 gap-md">
          {pickerTemplates.map((t, i) => {
            const isSelected = selected === t.id;
            return (
              // The Preview button sits beside the card's own button, not
              // inside it — a button can't hold another button.
              <div key={t.id} className={`relative transition-transform duration-200 ${isSelected ? "scale-[1.02]" : ""}`}>
                <button
                  type="button"
                  onClick={() => setSelected(t.id)}
                  aria-pressed={isSelected}
                  className={`group relative flex w-full h-full flex-col rounded-2xl border-2 overflow-hidden text-left transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    isSelected
                      ? "border-primary shadow-lg shadow-primary/20"
                      : "border-outline-variant/30 hover:border-primary/40 hover:shadow-md"
                  }`}
                >
                  <div className="relative w-full aspect-[3/4] bg-surface-container overflow-hidden">
                    <Image
                      src={`/resume-templates/${t.id}.png`}
                      alt={`${t.label} template preview`}
                      fill
                      className="object-cover object-top"
                      sizes="(max-width: 768px) 50vw, 25vw"
                    />
                    {isSelected && (
                      <div className="absolute inset-0 bg-primary/10 flex items-start justify-end p-sm">
                        <CheckCircle size={24} weight="fill" className="text-primary drop-shadow" />
                      </div>
                    )}
                  </div>
                  <div className="p-sm bg-surface-container-lowest border-t border-outline-variant/20">
                    <p className={`text-label-sm font-semibold ${isSelected ? "text-primary" : "text-on-surface"}`}>
                      {t.label}
                    </p>
                    <p className="text-caption text-on-surface-variant mt-xs line-clamp-2">
                      {t.description}
                    </p>
                  </div>
                </button>
                <div className="pointer-events-none absolute inset-x-0 top-0 aspect-[3/4] flex items-end justify-center p-sm">
                  <button
                    type="button"
                    onClick={() => setPreviewIndex(i)}
                    aria-label={`Preview ${t.label} template`}
                    className="pointer-events-auto flex items-center gap-xs px-md py-xs rounded-full bg-surface-container-lowest/95 text-label-sm text-on-surface border border-outline-variant/40 shadow-md hover:text-primary hover:border-primary/40 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <MagnifyingGlassPlus size={14} />
                    Preview
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {previewIndex !== null && (
        <TemplatePreviewSheet
          templates={pickerTemplates}
          index={previewIndex}
          selectedId={selected}
          onIndexChange={setPreviewIndex}
          onUse={(id) => {
            setSelected(id);
            setPreviewIndex(null);
          }}
          onClose={() => setPreviewIndex(null)}
        />
      )}

    </div>
  );
}
