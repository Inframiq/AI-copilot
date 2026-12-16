"use client";
import { isResumeLimitCancelled } from "@/stores/resume-limit-store";
import { useEffect, useState, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle, Spinner, MagnifyingGlassPlus } from "@phosphor-icons/react";
import Image from "next/image";
import { apiClient } from "@/lib/api-client";
import { Page, PageHeader, Panel } from "@/components/ui/Page";
import { ResumeShelf, ResumeShelfLoading } from "@/components/resume/ResumeShelf";
import { BTN_MD, BTN_PRIMARY, BTN_SECONDARY, BTN_SM, SEGMENTS, segment } from "@/components/ui/controls";
import { FOCUS_RING } from "@/lib/focus";
import { ConnectionErrorBanner } from "@/components/ui/ConnectionErrorBanner";
import { SummaryCostNote } from "@/components/resume/SummaryCostNote";
import { UPLOAD_COST, summaryWillBeWritten, writeMissingSummary } from "@/lib/missing-summary";
import { STANDARD_TEMPLATE, TEMPLATE_SET_LABELS, startingFontFor, templatesInSet, type TemplateSet } from "@/lib/resume-templates";
import { TemplatePreviewSheet } from "@/components/studio/TemplatePreviewSheet";
import { fileUnplacedPoints, getCareerProfile, profileToResumeContent } from "@/lib/career-profile-client";
import { usePageReady } from "@/lib/reveal";
import type { Resume } from "@career-copilot/types";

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

  function startNew(next: Mode) {
    setMode(next);
    setShowPrompt(false);
  }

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
    />
  );

  if (!ready) {
    return (
      <Page>
        {header}
        <ResumeShelfLoading />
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
        <ResumeShelf
          resumes={existingResumes}
          onCreate={() => startNew("blank")}
          onUpload={() => startNew("upload")}
          onDelete={handleDeleteResume}
          confirming={deleteConfirm}
          onCancelDelete={() => setDeleteConfirm(null)}
        />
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
            <>
              {/* The picked template at a size that can be judged. */}
              <div className="relative h-52 overflow-hidden rounded-xl bg-[#f3f5fb] lg:h-[330px]">
                <div
                  key={selected}
                  className="cl-address absolute inset-x-0 top-5 mx-auto aspect-[834/1179] w-[240px] overflow-hidden rounded-md bg-white shadow-lg lg:w-[256px]"
                >
                  <Image
                    src={`/resume-templates/${selected}.png`}
                    alt=""
                    fill
                    priority
                    sizes="256px"
                    className="object-cover object-top"
                  />
                </div>
              </div>
              <p className="text-body-sm text-on-surface-variant">
                Anything saved in your profile is filled in. Every section can be edited.
              </p>
            </>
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
                <div className="flex flex-col items-center gap-sm rounded-xl bg-[#f3f5fb] p-md text-center">
                  <PdfPage scanning={isWorking} />
                  <div className="w-full min-w-0">
                    <p className="truncate text-label-md font-semibold text-on-surface">{file.name}</p>
                    <p className="text-caption font-normal text-on-surface-variant">{(file.size / 1024).toFixed(0)} KB</p>
                  </div>
                  {!isWorking && (
                    <button type="button" onClick={() => setFile(null)} className={`${BTN_SECONDARY} ${BTN_SM}`}>
                      Remove
                    </button>
                  )}
                </div>
              ) : (
                <div
                  onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  className={`flex flex-col items-center gap-xs rounded-xl border border-dashed p-lg text-center transition-colors ${
                    isDragging ? "border-primary bg-primary-fixed/60" : "border-outline-variant bg-[#f8f9fc]"
                  }`}
                >
                  <PdfPage lifted={isDragging} />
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

          <div role="tabpanel" aria-label={TEMPLATE_SET_LABELS[templateSet]} className="grid grid-cols-2 gap-x-3 gap-y-md md:grid-cols-3 md:gap-x-md xl:grid-cols-4">
            {pickerTemplates.map((t, i) => {
              const isSelected = selected === t.id;
              return (
                // The Preview button sits beside the card's own button, not
                // inside it — a button can't hold another button.
                <div key={t.id} className="group/card relative">
                  <button
                    type="button"
                    onClick={() => setSelected(t.id)}
                    aria-pressed={isSelected}
                    title={t.description}
                    className={`group flex h-full w-full flex-col rounded-2xl text-left ${FOCUS_RING}`}
                  >
                    <div
                      className={`relative aspect-[3/4] w-full overflow-hidden rounded-xl border bg-white transition-[border-color,box-shadow] duration-200 ${
                        isSelected
                          ? "border-primary shadow-lg ring-2 ring-primary"
                          : "border-line group-hover:border-outline group-hover:shadow-md"
                      }`}
                    >
                      <Image
                        src={`/resume-templates/${t.id}.png`}
                        alt={`${t.label} template preview`}
                        fill
                        className="object-cover object-top"
                        sizes="(max-width: 768px) 50vw, 25vw"
                      />
                      {isSelected && (
                        <CheckCircle
                          size={26}
                          weight="fill"
                          className="absolute right-2 top-2 rounded-full bg-white text-primary"
                        />
                      )}
                    </div>
                    <span
                      className={`min-w-0 truncate px-0.5 pt-sm text-label-md font-semibold ${isSelected ? "text-primary" : "text-on-surface"}`}
                    >
                      {t.label}
                    </span>
                  </button>
                  <div className="pointer-events-none absolute inset-x-0 top-0 flex aspect-[3/4] items-end justify-center p-sm opacity-100 transition-opacity duration-200 focus-within:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:focus-within:opacity-100 [@media(hover:hover)]:group-hover/card:opacity-100">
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

/** The PDF being handed over: it lifts when a file is held above it, and is
 *  read from top to bottom while the upload is being parsed. */
function PdfPage({ lifted = false, scanning = false }: { lifted?: boolean; scanning?: boolean }) {
  return (
    <span
      aria-hidden
      className={`relative mb-xs block h-[124px] w-24 overflow-hidden rounded-md bg-white shadow-md transition-transform duration-300 ${lifted ? "-translate-y-1.5" : ""}`}
    >
      <svg viewBox="0 0 96 124" fill="none" strokeLinecap="round" className="h-full w-full">
        <path d="M14 18h38" stroke="#0b1f5c" strokeWidth="6" />
        <path d="M14 30h24" stroke="#dfe3ee" strokeWidth="4" />
        <path d="M14 46h20M14 78h26" stroke="#2952ff" strokeWidth="4.5" />
        <path d="M14 56h68M14 65h54M14 88h68M14 97h60" stroke="#dfe3ee" strokeWidth="4" />
        <rect x="54" y="103" width="42" height="21" fill="#c62f1e" />
        <text x="75" y="118" textAnchor="middle" fill="#fff" fontSize="12" fontWeight="700" fontFamily="inherit">
          PDF
        </text>
      </svg>
      {scanning && (
        <span
          style={{ "--run": "96px" } as React.CSSProperties}
          className="rb-scan absolute inset-x-0 top-0 h-7 border-b-2 border-primary bg-linear-to-b from-transparent to-primary/25"
        />
      )}
    </span>
  );
}
