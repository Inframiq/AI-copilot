"use client";
import { useEffect, useId, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleNotch } from "@phosphor-icons/react";
import type { Resume, ResumeContent } from "@career-copilot/types";
import { ApiError, apiClient } from "@/lib/api-client";
import { fileUnplacedPoints, getCareerProfile, profileToResumeContent } from "@/lib/career-profile-client";
import { UPLOAD_COST, summaryWillBeWritten, writeMissingSummary } from "@/lib/missing-summary";
import { freeName, nameForPerson, nameFromFile, pdfProblem } from "@/lib/new-resume";
import { hasBody } from "@/lib/resume-minimum";
import { RESUME_TEMPLATES, STANDARD_TEMPLATE, startingFontFor, templatesInSet } from "@/lib/resume-templates";
import { isResumeLimitCancelled } from "@/stores/resume-limit-store";
import { BTN_MD, BTN_PRIMARY, BTN_SECONDARY, BTN_SM, FIELD, SEGMENTS, segment } from "@/components/ui/controls";
import { Panel } from "@/components/ui/Page";
import { PdfPage } from "./PdfPage";
import { SummaryCostNote } from "./SummaryCostNote";
import { TemplatePicker } from "./TemplatePicker";
import { UploadProgress, type UploadFailure } from "./UploadProgress";

export type NewResumeMode = "upload" | "blank";

const NAME_MAX_LENGTH = 120;

/**
 * One new résumé, from a PDF or from scratch: its file or its content, its
 * name, its template, and the button that makes it. Once made, it opens in
 * the Builder.
 */
export function NewResume({
  mode,
  resumes,
  onBusy,
}: {
  mode: NewResumeMode;
  /** The résumés there are already; undefined when they couldn't be loaded. */
  resumes: Resume[] | undefined;
  /** Whether a file is being read, so the page can put its way back aside. */
  onBusy: (busy: boolean) => void;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const nameId = useId();
  const { data: profile } = useQuery({ queryKey: ["careerProfile"], queryFn: getCareerProfile });

  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  // Null until the user types one: the suggestion shows till then.
  const [typedName, setTypedName] = useState<string | null>(null);
  const [nameMissing, setNameMissing] = useState(false);
  const [fromProfile, setFromProfile] = useState(true);
  /** What is being done now, in words; null when nothing is. */
  const [doing, setDoing] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [failure, setFailure] = useState<UploadFailure | null>(null);

  const fileInput = useRef<HTMLInputElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const submit = useRef<HTMLButtonElement>(null);
  // Held outside state: a second press lands before the button is disabled.
  const running = useRef(false);
  // The résumé once the server has made it. A retry goes on from here, so
  // nothing is read, charged for or made twice.
  const made = useRef<Resume | null>(null);
  // The ids there were before, set when the connection was lost mid-request:
  // the server may have finished all the same.
  const lostAfter = useRef<Set<string> | null>(null);
  // Written and paid for, kept for a retry when the create itself fails.
  const writtenSummary = useRef<string | null>(null);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => { here.current = false; };
  }, []);

  // A student starts on the student templates, until they pick for themselves.
  const template =
    picked ?? (profile?.role_status === "student" ? templatesInSet("student")[0].id : STANDARD_TEMPLATE);

  const taken = (resumes ?? []).map((r) => r.title);
  const suggested = freeName(
    (mode === "upload" && file && nameFromFile(file.name)) || nameForPerson(profile?.contact?.name),
    taken,
  );
  const name = typedName ?? suggested;

  const profileContent = profile ? profileToResumeContent(profile) : null;
  const offersProfile = mode === "blank" && hasBody(profileContent);
  // One filled from the Profile with no summary gets one written, said here
  // with its cost before the click that does it.
  const writesSummary = offersProfile && fromProfile && summaryWillBeWritten("new-resume", profileContent!);

  const reading = mode === "upload" && (doing !== null || failure !== null);
  useEffect(() => {
    onBusy(reading && !failure);
    return () => onBusy(false);
  }, [reading, failure, onBusy]);

  // The button to press next takes the focus once there is a file, so Enter
  // sends it. The file dialog handed it back to a button that was gone by
  // then, and Enter did nothing.
  useEffect(() => {
    if (file) submit.current?.focus();
  }, [file]);

  function accept(next: File | undefined) {
    if (!next) return;
    const problem = pdfProblem(next);
    setFileError(problem);
    if (problem) return;
    made.current = null;
    lostAfter.current = null;
    setFile(next);
  }

  function chooseAnother() {
    made.current = null;
    lostAfter.current = null;
    setFailure(null);
    setFile(null);
  }

  async function upload(): Promise<Resume> {
    const { unplaced, other_person: _o, left_out: _l, summary_written: _s, ...resume } =
      await apiClient.parseResumeFile(file!, template);
    // Points the résumé printed under no job wait in the profile's
    // Miscellaneous, under their heading, for a later review to place.
    fileUnplacedPoints(unplaced)
      .then((p) => p && queryClient.setQueryData(["careerProfile"], p))
      .catch(console.error);
    return resume;
  }

  async function create(title: string): Promise<Resume> {
    // Read again rather than taken from the cache: null is the ordinary "no
    // profile yet", so anything caught here is a real failure.
    const latest = await getCareerProfile().catch((err) => {
      console.error("Failed to load career profile for new-resume prefill:", err);
      return null;
    });
    const full: ResumeContent = latest
      ? profileToResumeContent(latest)
      : { contact: { name: "", email: "" }, experience: [], education: [], skills: [] };
    const content: ResumeContent = fromProfile
      ? full
      : { contact: full.contact, experience: [], education: [], skills: [] };
    if (writesSummary && !content.summary?.trim() && !writtenSummary.current) {
      setDoing("Writing the summary...");
      writtenSummary.current = await writeMissingSummary(`new-resume-${crypto.randomUUID()}`, content);
      setDoing("Creating your resume...");
    }
    const summary = fromProfile && !content.summary?.trim() ? writtenSummary.current : null;
    const font = startingFontFor(template);
    return apiClient.createResume({
      title,
      template_id: template,
      content: summary ? { ...content, summary } : content,
      // A design drawn in serif starts in it; the Type panel can change it.
      ...(font ? { font_choice: font } : {}),
    });
  }

  /** After a lost connection: the résumé the last attempt made, if it did. */
  async function madeAnyway(title: string): Promise<Resume | null> {
    const before = lostAfter.current;
    if (!before) return null;
    const list = await apiClient.getResumes();
    lostAfter.current = null;
    return list.find((r) =>
      !before.has(r.id) && (mode === "upload" ? r.original_file_name === file!.name : r.title === title),
    ) ?? null;
  }

  async function run() {
    if (running.current) return;
    const title = name.trim();
    if (!title) {
      setNameMissing(true);
      nameInput.current?.focus();
      return;
    }
    running.current = true;
    setFailure(null);
    setDoing(mode === "upload" ? "Reading..." : "Creating your resume...");
    const before = resumes && new Set(resumes.map((r) => r.id));
    try {
      let resume = made.current
        ? await apiClient.getResume(made.current.id)
        : (await madeAnyway(title)) ?? (mode === "upload" ? await upload() : await create(title));
      made.current = resume;
      // An upload is named by the server from the person on it.
      if (resume.title !== title) {
        const named = await apiClient.updateResume(resume.id, { title, expected_updated_at: resume.updated_at });
        resume = { ...resume, ...named };
      }
      open(resume);
    } catch (err) {
      running.current = false;
      setDoing(null);
      if (isResumeLimitCancelled(err)) return;
      if (!made.current && before && err instanceof ApiError && err.status === 0) lostAfter.current ??= before;
      const message = err instanceof Error && err.message ? err.message : "Something went wrong. Try again.";
      setFailure(
        made.current
          ? { title: "The name wasn't saved", message: `The resume itself is ready. ${message}` }
          : { title: mode === "upload" ? "The resume wasn't read" : "The resume wasn't created", message },
      );
    } finally {
      // Reading a PDF and writing a summary cost credits.
      void queryClient.invalidateQueries({ queryKey: ["subscription"] });
    }
  }

  function open(resume: Resume) {
    queryClient.setQueryData(["resume", resume.id], resume);
    queryClient.setQueryData<Resume[]>(["resumes"], (list) =>
      list && [resume, ...list.filter((r) => r.id !== resume.id)],
    );
    void queryClient.invalidateQueries({ queryKey: ["resumes"] });
    // Left this page meanwhile: it is in the list, and nobody is pulled away
    // from what they went on to.
    if (!here.current) return;
    setOpening(true);
    // In place of this form, so Back from the editor doesn't land on it empty.
    router.replace(`/studio/${resume.id}`);
  }

  if (reading && file) {
    return (
      <UploadProgress
        fileName={file.name}
        opening={opening}
        failure={failure}
        onRetry={() => void run()}
        other={
          made.current
            ? { label: "Open it as it is", onClick: () => open(made.current!) }
            : { label: "Choose another file", onClick: chooseAnother }
        }
      />
    );
  }

  const ready = mode === "blank" || !!file;
  return (
    <div className="grid grid-cols-1 items-start gap-section lg:grid-cols-[minmax(280px,340px)_minmax(0,1fr)] lg:gap-lg">
      {/* Everything the résumé needs and the button that makes it. It stays in
          view beside the templates, so neither is a scroll from the other. */}
      <Panel className="lg:sticky lg:top-lg">
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (ready) void run();
          }}
          className="flex flex-col gap-md"
        >
          {mode === "blank" ? (
            // The picked template at a size that can be judged.
            <div className="relative h-44 overflow-hidden rounded-xl bg-[#f3f5fb] lg:h-[264px]">
              <div
                key={template}
                className="cl-address absolute inset-x-0 top-5 mx-auto aspect-[834/1179] w-[240px] overflow-hidden rounded-md bg-white shadow-lg lg:w-[248px]"
              >
                <Image src={`/resume-templates/${template}.png`} alt="" fill preload sizes="256px" className="object-cover object-top" />
              </div>
            </div>
          ) : (
            <>
              <input
                ref={fileInput}
                type="file"
                accept=".pdf"
                aria-label="Resume PDF"
                className="hidden"
                onChange={(e) => {
                  accept(e.target.files?.[0]);
                  // The same file again is still a choice.
                  e.target.value = "";
                }}
              />
              <div
                onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => { e.preventDefault(); setIsDragging(false); accept(e.dataTransfer.files[0]); }}
                className={`flex min-h-[248px] flex-col items-center justify-center gap-xs rounded-xl border border-dashed p-md text-center transition-colors ${
                  isDragging ? "border-primary bg-primary-fixed/60" : file ? "border-transparent bg-[#f3f5fb]" : "border-outline-variant bg-[#f8f9fc]"
                }`}
              >
                <PdfPage lifted={isDragging} className="mb-xs w-24" />
                {/* The browser's own file path can be long; the whole of it is in the title. */}
                <p title={file?.name} className="w-full truncate text-label-md font-semibold text-on-surface">
                  {isDragging ? "Release to upload" : file ? file.name : "Drop your resume here"}
                </p>
                <p className="text-caption font-normal text-on-surface-variant">
                  {file ? `${Math.max(1, Math.round(file.size / 1024))} KB` : "PDF up to 10 MB"}
                </p>
                <button type="button" onClick={() => fileInput.current?.click()} className={`${BTN_SECONDARY} ${BTN_SM} mt-sm`}>
                  {file ? "Change file" : "Browse files"}
                </button>
              </div>
              {fileError && <p role="alert" className="text-body-sm text-error">{fileError}</p>}
            </>
          )}

          {offersProfile && (
            <div role="group" aria-label="Start with" className={SEGMENTS}>
              <button type="button" aria-pressed={fromProfile} onClick={() => setFromProfile(true)} className={segment(fromProfile)}>
                From my profile
              </button>
              <button type="button" aria-pressed={!fromProfile} onClick={() => setFromProfile(false)} className={segment(!fromProfile)}>
                Blank
              </button>
            </div>
          )}

          <div className="flex flex-col gap-xs">
            <label htmlFor={nameId} className="text-label-md font-medium text-on-surface">Resume name</label>
            <input
              ref={nameInput}
              id={nameId}
              value={name}
              onChange={(e) => { setTypedName(e.target.value); setNameMissing(false); }}
              maxLength={NAME_MAX_LENGTH}
              autoComplete="off"
              disabled={doing !== null}
              aria-invalid={nameMissing}
              className={`${FIELD} h-10 w-full px-3`}
            />
            {nameMissing && <p role="alert" className="text-caption text-error">Give the resume a name.</p>}
          </div>

          <div className="flex flex-col gap-sm border-t border-line pt-md">
            <p className="flex justify-between gap-sm text-label-sm font-normal text-on-surface-variant">
              Template
              <span className="font-medium text-on-surface">{RESUME_TEMPLATES.find((t) => t.id === template)?.label}</span>
            </p>
            {writesSummary && !writtenSummary.current && doing === null && <SummaryCostNote action="Creating" />}
            {mode === "upload" && <p className="text-caption font-normal text-on-surface-variant">{UPLOAD_COST}</p>}
            {/* Above the templates on a phone too: after choosing a file it is
                the next thing to press. A template is already picked. */}
            <button ref={submit} type="submit" disabled={!ready || doing !== null} className={`${BTN_PRIMARY} ${BTN_MD} w-full`}>
              {doing !== null && <CircleNotch size={18} className="animate-spin motion-reduce:animate-none" />}
              {doing ?? (failure ? "Try again" : mode === "upload" ? "Parse & Build Resume" : "Create Resume")}
            </button>
            {failure && <p role="alert" className="text-body-sm text-error">{failure.message}</p>}
          </div>
        </form>
      </Panel>

      <TemplatePicker selected={template} onSelect={setPicked} />
    </div>
  );
}
