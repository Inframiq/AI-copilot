"use client";
import { isResumeLimitCancelled } from "@/stores/resume-limit-store";
import { useEffect, useState, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle, UploadSimple, FilePdf, FileText, Plus, Spinner, Trash, MagnifyingGlassPlus } from "@phosphor-icons/react";
import Image from "next/image";
import Link from "next/link";
import { apiClient } from "@/lib/api-client";
import { Page, PageHeader, Panel } from "@/components/ui/Page";
import { ScoreMeter } from "@/components/ui/ScoreMeter";
import { BTN_DANGER, BTN_ICON, BTN_MD, BTN_PRIMARY, BTN_QUIET, BTN_SECONDARY, BTN_SM, PANEL, ROW, SEGMENTS, segment } from "@/components/ui/controls";
import { FOCUS_RING } from "@/lib/focus";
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
  const listing = showPrompt && existingResumes.length > 0;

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

  const header = (
    <PageHeader
      title="Resume Builder"
      description={
        listing
          ? "Continue editing an existing resume or start fresh with a new one."
          : "Start from scratch or upload your existing resume - all templates are ATS-optimised."
      }
      back={!listing && existingResumes.length > 0 ? { label: "Your resumes", onClick: () => setShowPrompt(true) } : undefined}
      actions={
        listing && (
          <button onClick={() => setShowPrompt(false)} className={`${BTN_PRIMARY} ${BTN_MD}`}>
            <Plus size={16} weight="bold" />
            Create a new resume
          </button>
        )
      }
    />
  );

  if (!ready) {
    return (
      <Page>
        {header}
        <div aria-hidden className={`${PANEL} divide-y divide-line`}>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex items-center gap-3 px-md py-3.5 sm:px-lg">
              <div className="skeleton h-9 w-9 rounded-lg" />
              <div className="skeleton h-4 w-56 max-w-full rounded-full" />
            </div>
          ))}
        </div>
      </Page>
    );
  }

  const banner = (
    <ConnectionErrorBanner
      show={resumesQuery.isError}
      onRetry={() => resumesQuery.refetch()}
      isRetrying={resumesQuery.isFetching}
    />
  );

  // The user has résumés already: let them choose.
  if (listing) {
    return (
      <Page>
        {banner}
        {header}
        {error && <p role="alert" className="text-body-sm text-error">{error}</p>}
        <Panel flush title="Your resumes" aside={<span className="tabular">{existingResumes.length}</span>}>
          <ul className="divide-y divide-line">
            {existingResumes.map((r) => (
              <li key={r.id} className="flex items-center">
                <Link
                  href={`/studio/${r.id}`}
                  className={`flex min-h-[64px] min-w-0 flex-1 items-center gap-3 py-sm pl-md pr-sm sm:pl-lg ${ROW}`}
                >
                  <span aria-hidden className="hidden h-9 w-9 shrink-0 place-items-center rounded-lg bg-surface-container text-on-surface-variant sm:grid">
                    <FileText size={18} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-label-md text-on-surface">{r.title}</span>
                    <span className="block truncate text-caption font-normal text-on-surface-variant">
                      Last edited {formatDate(r.updated_at)}
                    </span>
                    {/* The profile's master résumé is deleted from Profile only. */}
                    {r.is_master && (
                      <span className="block text-caption font-normal text-on-surface-variant">
                        Master résumé · delete it from Profile
                      </span>
                    )}
                  </span>
                  {r.ats_score != null && <ScoreMeter score={r.ats_score} />}
                </Link>
                {/* Keeps the scores in one column when a row has no bin. */}
                <span className={`flex shrink-0 justify-end pl-xs pr-sm sm:pr-md ${deleteConfirm === r.id ? "" : "w-12 sm:w-14"}`}>
                  {!r.is_master && (
                    <button
                      onClick={() => handleDeleteResume(r.id)}
                      onBlur={() => setDeleteConfirm(null)}
                      aria-label="Delete resume"
                      title={deleteConfirm === r.id ? undefined : "Delete resume"}
                      className={deleteConfirm === r.id ? `${BTN_DANGER} ${BTN_SM}` : `${BTN_ICON} hover:text-error`}
                    >
                      {deleteConfirm === r.id ? "Click again to confirm" : <Trash size={16} />}
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      </Page>
    );
  }

  return (
    <Page>
      {banner}
      {header}

      <div className="grid grid-cols-1 items-start gap-section lg:grid-cols-[minmax(280px,340px)_minmax(0,1fr)] lg:gap-lg">
        {/* What to start from and the button that does it. It stays in view
            beside the templates, so neither is a scroll from the other. */}
        <Panel className="lg:sticky lg:top-lg" title="Start from" bodyClassName="gap-md">
          <div className={SEGMENTS}>
            {(["blank", "upload"] as const).map((m) => (
              <button key={m} type="button" onClick={() => setMode(m)} aria-pressed={mode === m} className={segment(mode === m)}>
                {m === "blank" ? "Start Blank" : "Upload Resume"}
              </button>
            ))}
          </div>

          {mode === "blank" && (
            <p className="text-body-sm text-on-surface-variant">
              Anything saved in your profile is filled in. Every section can be edited.
            </p>
          )}

          {mode === "upload" && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf"
                className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) acceptFile(f); }}
              />

              {file ? (
                <div className="flex items-center gap-3 rounded-xl border border-line bg-surface-container-low p-3">
                  <FilePdf size={28} className="shrink-0 text-error" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-label-md text-on-surface">{file.name}</p>
                    <p className="text-caption font-normal text-on-surface-variant">{(file.size / 1024).toFixed(0)} KB</p>
                  </div>
                  <button type="button" onClick={() => setFile(null)} className={`${BTN_QUIET} ${BTN_SM} -mr-xs`}>
                    Remove
                  </button>
                </div>
              ) : (
                <div
                  onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  className={`flex flex-col items-center gap-xs rounded-xl border border-dashed p-lg text-center transition-colors ${
                    isDragging ? "border-primary bg-primary-fixed/50" : "border-outline-variant bg-surface-container-low"
                  }`}
                >
                  <UploadSimple size={24} className={isDragging ? "text-primary" : "text-on-surface-variant"} />
                  <p className="text-label-md font-semibold text-on-surface">
                    {isDragging ? "Release to upload" : "Drop your resume here"}
                  </p>
                  <p className="text-caption font-normal text-on-surface-variant">PDF up to 10 MB</p>
                  <button type="button" onClick={() => fileInputRef.current?.click()} className={`${BTN_SECONDARY} ${BTN_SM} mt-sm`}>
                    Browse files
                  </button>
                </div>
              )}

              <p className="text-caption font-normal text-on-surface-variant">
                AI will extract your contact info, experience, education, and skills - then you can edit everything before exporting.
              </p>
            </>
          )}

          {/* Above the templates on a phone too: after choosing a file it is
              the next thing to press. Standard is already picked. */}
          <div className="flex flex-col gap-sm border-t border-line pt-md">
            <p className="flex justify-between gap-sm text-label-sm font-normal text-on-surface-variant">
              Template
              <span className="font-medium text-on-surface">{pickerTemplates.find((t) => t.id === selected)?.label}</span>
            </p>
            {writesSummary && !writtenSummary && !isWorking && <SummaryCostNote action="Creating" />}
            {mode === "upload" && <p className="text-caption font-normal text-on-surface-variant">{UPLOAD_COST}</p>}
            <button
              onClick={handleCreate}
              disabled={isWorking || (mode === "upload" && !file)}
              className={`${BTN_PRIMARY} ${BTN_MD} w-full`}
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
            {error && <p role="alert" className="text-body-sm text-error">{error}</p>}
          </div>
        </Panel>

        <section className="flex min-w-0 flex-col gap-md" aria-labelledby="template-heading">
          <div className="flex flex-wrap items-end justify-between gap-sm">
            <div>
              <h2 id="template-heading" className="text-headline-md text-on-surface">Choose a template</h2>
              <p className="text-body-sm text-on-surface-variant">Can be changed later in the Studio.</p>
            </div>
            <div role="tablist" aria-label="Template set" className={`${SEGMENTS} max-sm:w-full`}>
              {SETS.map((s) => (
                <button
                  key={s}
                  type="button"
                  role="tab"
                  aria-selected={templateSet === s}
                  onClick={() => chooseSet(s)}
                  className={segment(templateSet === s)}
                >
                  {TEMPLATE_SET_LABELS[s]}
                </button>
              ))}
            </div>
          </div>

          <div role="tabpanel" aria-label={TEMPLATE_SET_LABELS[templateSet]} className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
            {pickerTemplates.map((t, i) => {
              const isSelected = selected === t.id;
              return (
                // The Preview button sits beside the card's own button, not
                // inside it — a button can't hold another button.
                <div key={t.id} className="relative">
                  <button
                    type="button"
                    onClick={() => setSelected(t.id)}
                    aria-pressed={isSelected}
                    className={`flex h-full w-full flex-col overflow-hidden rounded-2xl border bg-surface-container-lowest text-left transition-[border-color,box-shadow] ${FOCUS_RING} ${
                      isSelected ? "border-primary ring-1 ring-primary" : "border-line hover:border-outline"
                    }`}
                  >
                    <div className="relative aspect-[3/4] w-full overflow-hidden border-b border-line bg-surface-container">
                      <Image
                        src={`/resume-templates/${t.id}.png`}
                        alt={`${t.label} template preview`}
                        fill
                        className="object-cover object-top"
                        sizes="(max-width: 768px) 50vw, 25vw"
                      />
                      {isSelected && (
                        <span className="absolute right-sm top-sm rounded-full bg-surface-container-lowest">
                          <CheckCircle size={24} weight="fill" className="text-primary" />
                        </span>
                      )}
                    </div>
                    <div className="p-3">
                      <p className="text-label-md font-semibold text-on-surface">{t.label}</p>
                      <p className="mt-0.5 line-clamp-3 text-caption font-normal text-on-surface-variant">{t.description}</p>
                    </div>
                  </button>
                  <div className="pointer-events-none absolute inset-x-0 top-0 flex aspect-[3/4] items-end justify-center p-sm">
                    <button
                      type="button"
                      onClick={() => setPreviewIndex(i)}
                      aria-label={`Preview ${t.label} template`}
                      className={`${BTN_SECONDARY} ${BTN_SM} pointer-events-auto shadow-sm`}
                    >
                      <MagnifyingGlassPlus size={14} />
                      Preview
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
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
    </Page>
  );
}
