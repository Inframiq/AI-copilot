"use client";
import { BTN_DANGER, BTN_ICON, BTN_PRIMARY, BTN_SECONDARY, BTN_SM } from "@/components/ui/controls";
import { SkillOverlapNotes } from "@/components/resume/SkillOverlapNotes";
import { CertSkillOffers } from "@/components/profile/CertSkillOffers";
import { isResumeLimitCancelled } from "@/stores/resume-limit-store";
import { Fragment, useState, useEffect, useRef, useCallback, useMemo } from "react";
import { safeHref } from "@/lib/safe-url";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  User,
  Briefcase,
  UploadSimple,
  Plus,
  CaretDown,
  ArrowUp,
  ArrowDown,
  X,
  FloppyDisk,
  FilePdf,
  DownloadSimple,
  ArrowsClockwise,
  CheckCircle,
  Spinner,
  LinkedinLogo,
  GithubLogo,
  Globe,
  Phone,
  EnvelopeSimple,
  MapPin,
  Eye,
  ArrowSquareOut,
  Buildings,
  MagnifyingGlass,
  Code,
  Certificate,
  PencilSimple,
  Trash,
  Link as LinkIcon,
} from "@phosphor-icons/react";
import {
  upsertCareerProfile,
  inferExpType,
  withWorkProjects,
  withDegreeField,
  resumeProjectToWork,
  asPointLines,
  pointLines,
  resumePoints,
  sameCompany,
  formatRoleDuration,
  formatCompanyTotalDuration,
  blankExperienceEntry,
  insertRoleAfter,
  moveExperience,
  fileUnplacedPoints,
  profileToResumeContent,
  type CareerProfile,
  type CareerProfileInput,
  type ContactInfo,
  type ExperienceEntry,
  type ProjectEntry,
  type EducationEntry,
  type CertEntry,
  type ExpType,
  type RoleStatus,
  uploadedEnd,
} from "@/lib/career-profile-client";
import { apiClient, ApiError } from "@/lib/api-client";
import { SummaryCostNote } from "@/components/resume/SummaryCostNote";
import { RoleNote } from "@/components/resume/RoleNote";
import { withoutRoleCheck } from "@/lib/role-check";
import { UPLOAD_COST, WRITE_SUMMARY_CREDITS, summaryWillBeWritten, writeMissingSummary } from "@/lib/missing-summary";
import { STANDARD_TEMPLATE } from "@/lib/resume-templates";
import type { ResumeContent, UnplacedSection, WorkProject } from "@career-copilot/types";
import { useRouter } from "next/navigation";
import { formatDate } from "@/lib/format-date";
import { ResumePreviewModal } from "@/components/resume/ResumePreviewModal";
import { ProfilePhotoCard } from "@/components/profile/ProfilePhotoCard";
import { PointsTextarea } from "@/components/profile/PointsTextarea";
import { MiscellaneousPoints } from "@/components/profile/MiscellaneousPoints";
import { AddSectionButton, ExtraSectionCard, SummaryCard } from "@/components/profile/ProfileSections";
import {
  EXTRA_SECTIONS, cardFields, cardsFor,
  emptyProfileSections,
  fitProfileSections,
  resumeSectionsToProfile,
  sectionHasContent,
  summaryCapError,
  type ProfileSections,
} from "@/lib/profile-sections";
import { profileLayout, type MainSection, type OptionalSection } from "@/lib/profile-layout";
import {
  SectionHeader, cardCls, inputCls, iconInputCls, fieldLabelCls,
} from "@/components/profile/ProfileFormParts";
import { uploadProfilePhoto } from "@/lib/photo-upload";
import { PHONE_CHANGE_DAYS, contactDifferences, lockedEmail, lockedName, mergeParsedContact, phoneChangeableFrom, type ContactDifference } from "@/lib/contact-lock";
import { ContactOffers } from "@/components/profile/ContactOffers";
import { authUserQuery, careerProfileQuery, usePageReady } from "@/lib/reveal";
import { Page } from "@/components/ui/Page";
import { PinnedTitle } from "@/components/ui/PinnedTitle";
import { SectionIndex } from "@/components/profile/SectionIndex";
import { SkeletonCard } from "@/components/ui/SkeletonCard";
import { useLeaveWarning } from "@/lib/use-leave-warning";
import { SuggestInput } from "@/components/ui/SuggestInput";
import { DegreeFullName } from "@/components/profile/DegreeFullName";
import { MonthYearField } from "@/components/ui/MonthYearPicker";
import { ProjectsInJobs, WorkProjects } from "@/components/profile/WorkProjects";
import { endsBeforeStart, tidyDate } from "@/lib/month-year";
import { canonicalFor, findRepeat } from "@/lib/suggest/client";
import { isListed, repeatedAt } from "@/lib/duplicates";
import { SOCIAL_HINT, isSocialLinkOk, tidySocialLink } from "@/lib/social-links";
import { tidyPhone } from "@/lib/phone";
import { settleSuggestions } from "@/components/ui/SuggestInput";
import { isKeptSummary, keepSummary, sameSummary } from "@/lib/kept-summary";

// ── helpers ───────────────────────────────────────────────────────────────────
const newId = () => crypto.randomUUID();

const emptyContact = (): ContactInfo => ({
  name: "", email: "", phone: "", location: "", linkedin: "", github: "", website: "",
});

const emptyExp = (): ExperienceEntry => blankExperienceEntry();

const emptyEdu = (): EducationEntry => ({
  id: newId(), institution: "", degree: "", year: "", gpa: "", honors: "",
});

const emptyCert = (): CertEntry => ({ id: newId(), name: "", issuer: "", year: "" });

const emptyProject = (): ProjectEntry => ({
  id: newId(), name: "", techStack: "", link: "", liveLink: "", start: "", end: "", description: "",
});

// ── Main page ─────────────────────────────────────────────────────────────────
/** The section index beside the sections, once there is room for both. */
const COLUMNS = "grid grid-cols-1 gap-xl xl:grid-cols-[192px_minmax(0,1fr)]";

export default function ProfilePage() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [reparsing, setReparsing] = useState(false);
  // Delete asks twice, like the Builder's list: the first click arms it.
  const [deleteArmed, setDeleteArmed] = useState(false);
  const [deletingMaster, setDeletingMaster] = useState(false);
  const [saveOk, setSaveOk] = useState(false);
  const [summaryAdded, setSummaryAdded] = useState(false);
  const [error, setErrorText] = useState<string | null>(null);
  // The message sits at the top of the page; each one shown (the same one
  // again too, after a second Save) scrolls up to it.
  const [errorShown, setErrorShown] = useState(0);
  // The last save was refused only for a summary past 100 words: the error
  // offers "Save my version".
  const [summaryRefused, setSummaryRefused] = useState(false);
  const errorRef = useRef<HTMLDivElement>(null);
  const setError = (message: string | null) => {
    setErrorText(message);
    if (message) setErrorShown(n => n + 1);
  };
  useEffect(() => {
    if (errorShown) errorRef.current?.scrollIntoView?.({ behavior: "smooth", block: "center" });
  }, [errorShown]);
  const [dragging, setDragging] = useState(false);

  // ── form state ─────────────────────────────────────────────────────────────
  const [contact, setContact] = useState<ContactInfo>(emptyContact());
  const contactRef = useRef(contact);
  contactRef.current = contact;
  // Details the last upload printed differently, offered one by one.
  const [contactOffers, setContactOffers] = useState<ContactDifference[]>([]);
  // The email is the sign-in email: shown and saved as that, never edited.
  const authUser = useQuery(authUserQuery);
  const accountEmail = authUser.data?.email ?? null;
  // Read at upload time: handleUpload is reached through a callback made
  // once (acceptFile), so a plain value here would be the first render's.
  const accountEmailRef = useRef(accountEmail);
  accountEmailRef.current = accountEmail;
  // The name the profile was saved with: fixed once there is one (set up
  // at onboarding). Empty only for a profile made before names were asked.
  const [savedName, setSavedName] = useState("");
  // The phone changes at most once in 30 days (migration 059): until the
  // date, it shows fixed and an upload doesn't offer another.
  const [savedPhone, setSavedPhone] = useState("");
  const [phoneChangedAt, setPhoneChangedAt] = useState<string | null>(null);
  const phoneFixedUntil = phoneChangeableFrom(phoneChangedAt);
  const phoneFixedRef = useRef(false);
  phoneFixedRef.current = phoneFixedUntil !== null;
  const [roleStatus, setRoleStatus] = useState<RoleStatus | "">("");
  const [headline, setHeadline] = useState("");
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoPath, setPhotoPath] = useState<string | null>(null);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [skills, setSkills] = useState<string[]>([]);
  const [skillDraft, setSkillDraft] = useState("");
  // Says why a skill wasn't added (it's already there); cleared on typing.
  const [skillNote, setSkillNote] = useState<string | null>(null);
  const [experiences, setExperiences] = useState<ExperienceEntry[]>([]);
  const [projects, setProjects] = useState<ProjectEntry[]>([]);
  const [education, setEducation] = useState<EducationEntry[]>([]);
  const [certifications, setCertifications] = useState<CertEntry[]>([]);
  const [masterResumeId, setMasterResumeId] = useState<string | null>(null);
  // Summary, Objective, Languages, Awards… (lib/profile-sections.ts). The
  // optional ones are shown when they hold something or were just added.
  const [sections, setSections] = useState<ProfileSections>(emptyProfileSections());
  const [shownSections, setShownSections] = useState<OptionalSection[]>([]);
  const [addSectionOpen, setAddSectionOpen] = useState(false);
  const savedLinks = useRef({ linkedin: "", github: "" });
  // A summary past 100 words the user saved as it is ("Save my version",
  // lib/kept-summary): later saves don't refuse that version again.
  const [keptSummary, setKeptSummary] = useState<string | null>(null);
  const [masterResumeTitle, setMasterResumeTitle] = useState<string | null>(null);
  const [masterResumeTemplateId, setMasterResumeTemplateId] = useState<string>(STANDARD_TEMPLATE);
  // An upload read into the form and not saved yet: the résumé is written
  // (replacing the master in place, or a new one) only with Save Profile,
  // so leaving without saving leaves the old résumé as it was.
  const [pendingUpload, setPendingUpload] = useState<{
    file: File; title: string; content: ResumeContent; templateId: string; unplaced: UnplacedSection[];
  } | null>(null);
  // The previous résumé's Miscellaneous points the user keeps through that
  // upload's save; the rest of them go with it.
  const [miscToKeep, setMiscToKeep] = useState<string[]>([]);
  // True when master_resume_id points at a resume that's since been deleted
  // (e.g. via the Resume Builder's delete button) — distinct from simply
  // never having uploaded one, so the UI can say what actually happened
  // instead of silently reverting to the same empty upload prompt.
  const [masterResumeDeleted, setMasterResumeDeleted] = useState(false);
  // The résumé id whose title lookup has finished, so the page waits for it
  // rather than showing the upload box and then swapping in the résumé.
  const [masterLookedUp, setMasterLookedUp] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);

  // collapsed state per entry
  const [collapsedExp, setCollapsedExp] = useState<Record<string, boolean>>({});
  // The project cards an upload filled in, inside jobs: shown open.
  const [uploadedWork, setUploadedWork] = useState<ReadonlySet<string>>(new Set());
  const [collapsedProj, setCollapsedProj] = useState<Record<string, boolean>>({});
  const [collapsedEdu, setCollapsedEdu] = useState<Record<string, boolean>>({});
  const [collapsedCert, setCollapsedCert] = useState<Record<string, boolean>>({});

  // ── unsaved-changes tracking ───────────────────────────────────────────────
  // A serialized snapshot of every persisted field. `savedSnapshotRef` holds
  // the last value that matches what's in the DB (set after the initial load
  // and after each successful save); the form is "dirty" whenever the live
  // snapshot has drifted from it. Drives both the beforeunload prompt and the
  // in-app navigation confirm below.
  const formFields = useMemo(
    () => ({
      contact, roleStatus, headline, skills,
      experiences, projects, education, certifications,
      masterResumeId, photoUrl, photoPath, sections,
      upload: pendingUpload ? pendingUpload.file.name : null,
    }),
    [contact, roleStatus, headline, skills, experiences, projects, education, certifications, masterResumeId, photoUrl, photoPath, sections, pendingUpload],
  );
  const formSnapshot = useMemo(() => JSON.stringify(formFields), [formFields]);
  const savedSnapshotRef = useRef<string | null>(null);
  const isDirty = savedSnapshotRef.current !== null && savedSnapshotRef.current !== formSnapshot;

  // ── load profile on mount ──────────────────────────────────────────────────
  useEffect(() => {
    // Fresh from the database (staleTime 0) — this is the copy being edited —
    // sharing the request the shell's avatar is already making.
    queryClient.fetchQuery({ ...careerProfileQuery, staleTime: 0 }).then(profile => {
      if (profile) hydrate(profile);
    }).catch(console.error).finally(() => setLoading(false));
  }, []);

  // Once the initial load has settled, take the first snapshot as the
  // "saved" baseline — anything the user changes after this counts as dirty.
  useEffect(() => {
    if (!loading && savedSnapshotRef.current === null) {
      savedSnapshotRef.current = formSnapshot;
    }
  }, [loading, formSnapshot]);

  function hydrate(profile: CareerProfile) {
    // A phone saved before lib/phone shows in the standard form, which the
    // next save stores.
    setSavedName((profile.contact.name ?? "").trim());
    setSavedPhone((profile.contact.phone ?? "").trim());
    setPhoneChangedAt(profile.phone_changed_at ?? null);
    setContact({
      ...emptyContact(), ...profile.contact,
      ...(profile.contact.phone ? { phone: tidyPhone(profile.contact.phone) } : {}),
    });
    setRoleStatus(profile.role_status ?? "");
    setHeadline(profile.headline ?? "");
    setSkills(profile.skills);
    // Dates typed before the month-year picker read in its form ("January
    // 2022" → "Jan 2022"), and are saved that way with the next Save.
    // The old Projects box moves into the role's first project card.
    // Points saved as "a; b; c" show one per line, as the résumé prints them.
    setExperiences(profile.experience.map(withWorkProjects).map(e => ({
      ...e, start: tidyDate(e.start), end: tidyDate(e.end),
      responsibilities: asPointLines(e.responsibilities), achievements: asPointLines(e.achievements),
      impact: asPointLines(e.impact),
      workProjects: (e.workProjects ?? []).map(p => ({
        ...p, start: tidyDate(p.start), end: tidyDate(p.end),
        responsibilities: asPointLines(p.responsibilities), achievements: asPointLines(p.achievements),
        impact: asPointLines(p.impact),
      })),
    })));
    setProjects((profile.projects ?? []).map(p => ({
      ...p, start: tidyDate(p.start), end: tidyDate(p.end), description: asPointLines(p.description),
    })));
    // An old Field of Study reads into the degree; saved that way next time.
    setEducation(profile.education.map(withDegreeField));
    setCertifications(profile.certifications);
    setMasterResumeId(profile.master_resume_id);
    setPhotoUrl(profile.photo_url ?? null);
    setPhotoPath(profile.photo_path ?? null);
    showSections(fitProfileSections(profile));
    const loadedSummary = fitProfileSections(profile).summary;
    setKeptSummary(isKeptSummary(loadedSummary) ? loadedSummary : null);
    rememberSavedLinks(profile.contact);
  }

  /** The links as saved, so one left unchanged isn't refused (see handleSave). */
  function rememberSavedLinks(c: Partial<ContactInfo>) {
    savedLinks.current = { linkedin: (c.linkedin ?? "").trim(), github: (c.github ?? "").trim() };
  }

  /** Fill the sections, showing each optional one that holds something. */
  function showSections(next: ProfileSections) {
    setSections(next);
    setShownSections(cardsFor(EXTRA_SECTIONS.filter((k) => sectionHasContent(next, k))));
  }

  const updateSections = (patch: Partial<ProfileSections>) => setSections((prev) => ({ ...prev, ...patch }));
  // The profile as a résumé, as the form holds it now (saved or not), for
  // the summary card's "Generate / Regenerate with KripaX". Contact details
  // are left out; the writer never sends them to the model.
  const summarySource = () =>
    profileToResumeContent({
      master_resume_id: null, contact: {} as ContactInfo, headline: headline || null,
      experience: experiences, projects, education, skills, certifications,
      role_status: null, photo_url: null, photo_path: null, ...sections,
    } as CareerProfileInput);

  function addSection(section: OptionalSection) {
    setShownSections((prev) => [...prev, section]);
    // A list opens with a line to type in.
    const field = cardFields(section)[0]!;
    if (field !== "objective" && sections[field].length === 0) {
      updateSections(field === "languages" ? { languages: [{ name: "", level: "" }] } : { [field]: [""] });
    }
    requestAnimationFrame(() => {
      const card = document.getElementById(`profile-section-${section}`);
      card?.scrollIntoView?.({ behavior: "smooth", block: "center" });
      card?.querySelector<HTMLElement>("input, textarea")?.focus({ preventScroll: true });
    });
  }

  function removeSection(section: OptionalSection) {
    setShownSections((prev) => prev.filter((s) => s !== section));
    const empty = emptyProfileSections();
    updateSections(Object.fromEntries(cardFields(section).map((k) => [k, empty[k]])));
  }

  // ── load master resume title ───────────────────────────────────────────────
  useEffect(() => {
    if (!masterResumeId) { setMasterResumeTitle(null); setMasterResumeDeleted(false); return; }
    setMasterResumeDeleted(false);
    apiClient.getResume(masterResumeId)
      .then(r => { setMasterResumeTitle(r.title); setMasterResumeTemplateId(r.template_id); })
      .catch(err => {
        setMasterResumeTitle(null);
        // A 404 means the resume this profile pointed at was deleted —
        // surface that distinctly rather than looking like "never uploaded."
        setMasterResumeDeleted(err instanceof ApiError && err.status === 404);
      })
      .finally(() => setMasterLookedUp(masterResumeId));
  }, [masterResumeId]);

  // ── warn before leaving with unsaved changes ─────────────────────────────
  // Nothing is persisted until "Save Profile" is clicked (there is no
  // silent auto-save). While the form is dirty every way out asks: refresh,
  // closing the tab, any in-app link (sidebar, nav) and the browser's Back —
  // which used to leave without asking.
  useLeaveWarning(isDirty, "You have unsaved changes. Leave without saving?");

  // The form, the résumé card, the photo and the shell's credit balance and
  // avatar appear together, once all of them have loaded (lib/reveal).
  const ready = usePageReady(
    !loading && !authUser.isPending && (!masterResumeId || masterLookedUp === masterResumeId),
  );

  // ── save ───────────────────────────────────────────────────────────────────
  async function handleSave({ longSummary = false } = {}): Promise<boolean> {
    setError(null); setSaveOk(false); setSummaryRefused(false);
    // A summary past 100 words is kept whole, never cut; it saves once it
    // fits — rephrased with KripaX or edited by hand — or when the user
    // keeps their own version with "Save my version" (longSummary).
    const kept = keptSummary !== null && sameSummary(sections.summary, keptSummary);
    const overCap = longSummary || kept ? null : summaryCapError(sections.summary);
    if (overCap) { setError(overCap); setSummaryRefused(true); return false; }
    // A LinkedIn or GitHub link typed or uploaded here has to be a profile
    // link. One saved before the rule, left as it is, still saves (the
    // database allows it too) — it's shown as needing a fix.
    for (const [field, name] of [["linkedin", "LinkedIn"], ["github", "GitHub"]] as const) {
      const raw = (contact[field] ?? "").trim();
      if (!isSocialLinkOk(field, raw) && raw !== savedLinks.current[field]) {
        setError(`Fix the ${name} link before saving. ${SOCIAL_HINT[field]}.`);
        return false;
      }
    }
    // The picker won't take an end before its start, but a start moved later
    // can leave one behind.
    const backwards =
      experiences.find(e => !e.current && endsBeforeStart(e.start, e.end))?.title ||
      experiences.flatMap(e => (e.workProjects ?? []).filter(p => endsBeforeStart(p.start, p.end))
        .map(p => p.client || p.name || e.company))[0] ||
      projects.find(p => endsBeforeStart(p.start, p.end))?.name;
    if (backwards !== undefined) {
      setError(`An end date comes before its start${backwards ? ` (${backwards})` : ""}. Fix it before saving.`);
      return false;
    }
    setSaving(true); setSummaryAdded(false);
    try {
      // A profile always has a professional summary: one is written when
      // there's none, and shows in the form with the save.
      const summary = await writeMissingSummary("profile", summarySource());
      const savedSections = summary ? { ...sections, summary } : sections;
      if (summary) {
        setSections((prev) => (prev.summary?.trim() ? prev : { ...prev, summary }));
        setSummaryAdded(true);
        queryClient.invalidateQueries({ queryKey: ["subscription"] });
      }
      // A new upload is saved first, so the profile points at it.
      let resumeId = masterResumeId;
      if (pendingUpload) {
        const saved = await apiClient.saveUploadedResume(
          pendingUpload.file,
          summary && !pendingUpload.content.summary ? { ...pendingUpload.content, summary } : pendingUpload.content,
          pendingUpload.templateId, liveMasterId() ?? undefined,
        );
        resumeId = saved.id;
        setMasterResumeId(saved.id);
        setMasterResumeTitle(saved.title);
        setMasterResumeTemplateId(saved.template_id);
        setMasterResumeDeleted(false);
        setPendingUpload(null);
        setMiscToKeep([]);
        // The Builder opens this copy straight away instead of the one it
        // held before the upload (lib/use-hydrated-resume).
        queryClient.setQueryData(["resume", saved.id], saved);
        // The Builder's list marks the master (no Delete there).
        void queryClient.invalidateQueries({ queryKey: ["resumes"] });
      }
      const profileInput: CareerProfileInput = {
        master_resume_id: resumeId,
        contact: { ...contact, name: lockedName(contact.name, savedName), email: lockedEmail(contact.email, accountEmail) },
        headline: headline || null,
        experience: experiences,
        projects,
        education,
        skills,
        certifications,
        role_status: roleStatus || null,
        photo_url: photoUrl,
        photo_path: photoPath,
        ...savedSections,
      };
      const savedRow = await upsertCareerProfile(profileInput);
      if (longSummary) { keepSummary(sections.summary); setKeptSummary(sections.summary); }
      setSavedName(profileInput.contact.name ?? "");
      setSavedPhone((profileInput.contact.phone ?? "").trim());
      if (savedRow && "phone_changed_at" in savedRow) setPhoneChangedAt(savedRow.phone_changed_at ?? null);
      // The new résumé's loose points go to Miscellaneous, in place of the
      // previous résumé's (bar those kept). Once the profile row exists.
      if (pendingUpload) {
        await fileUnplacedPoints(pendingUpload.unplaced, { replace: true, keep: miscToKeep })
          .then((p) => p && queryClient.setQueryData(["careerProfile"], p))
          .catch(console.error);
      }
      // Everything in the form now matches the DB — clear the dirty flag so
      // the unsaved-changes guards stand down.
      savedSnapshotRef.current = JSON.stringify({ ...formFields, sections: savedSections, masterResumeId: resumeId, upload: null });
      rememberSavedLinks(contact);
      // An offer left unanswered was kept as the profile's own.
      setContactOffers([]);
      // Deliberately NOT syncing this back into the resume's stored content:
      // profileToResumeContent reconstructs bullets from the profile form's
      // split Responsibilities/Achievements/Projects/Impact fields, which
      // mangles the resume's real bullets into labeled text blobs. The
      // resume (resume.content, edited in Studio) and the career profile
      // (this page, used by JD Analyzer/tailoring) are intentionally
      // separate — Preview/Open must show the resume exactly as stored.
      // Invalidate resumes cache so Resume Builder sees the latest, and
      // careerProfile so JD Analyzer picks up the change too
      // instead of showing stale data until a hard refresh.
      await queryClient.invalidateQueries({ queryKey: ["resumes"] });
      await queryClient.invalidateQueries({ queryKey: ["careerProfile"] });
      setSaveOk(true);
      setTimeout(() => setSaveOk(false), 3000);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
      return false;
    } finally {
      setSaving(false);
    }
  }

  // One click is one save. A field just left may still be putting in the
  // list's spelling ("google" → "Google", SuggestInput): the save waits for
  // it and then runs on the form as it is after, instead of saving the typed
  // text and leaving the form "unsaved" for a second click. A click while a
  // save is starting or running does nothing.
  const latestSave = useRef(handleSave);
  latestSave.current = handleSave;
  const saveRunning = useRef(false);
  async function saveOnce(options?: { longSummary?: boolean }): Promise<boolean> {
    if (saveRunning.current) return false;
    saveRunning.current = true;
    try {
      if (await settleSuggestions()) {
        // Let the tidied values render, so latestSave reads them.
        await new Promise<void>((done) => setTimeout(done, 0));
      }
      return await latestSave.current(options);
    } finally {
      saveRunning.current = false;
    }
  }

  // ── resume upload ──────────────────────────────────────────────────────────
  /** The résumé an upload replaces: the master, unless it's been deleted.
   * Read through a ref: the file picker's handler (acceptFile) is made once,
   * and its closure saw no master at all, so Replace made a new résumé. */
  const masterRef = useRef({ id: masterResumeId, deleted: masterResumeDeleted });
  masterRef.current = { id: masterResumeId, deleted: masterResumeDeleted };
  const liveMasterId = () => (masterRef.current.deleted ? null : masterRef.current.id);

  const acceptFile = useCallback((f: File) => {
    if (!f.name.match(/\.pdf$/i)) {
      setError("Only PDF files are supported. Convert your resume to PDF and re-upload."); return;
    }
    if (f.size > 10 * 1024 * 1024) { setError("File must be under 10 MB."); return; }
    handleUpload(f);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleUpload(file: File, templateId: string = STANDARD_TEMPLATE) {
    setUploading(true); setError(null);
    try {
      // Read only: nothing is stored until Save Profile (pendingUpload).
      // The save then overwrites the master résumé in place (instead of
      // creating a new, orphaned one the rest of the app might still be
      // pointing at).
      const read = await apiClient.readResumeFile(file, liveMasterId() ?? undefined);
      // Reading the PDF is a model call: it costs a credit.
      queryClient.invalidateQueries({ queryKey: ["subscription"] });
      // Points the résumé printed under no job go to Miscellaneous with
      // the save, under their heading, for a later review to place.
      setPendingUpload({ file, title: read.title, content: read.content, templateId, unplaced: read.unplaced });
      setMiscToKeep([]);
      // Fully replace the form with the newly parsed resume — a "Replace"
      // that only fills in fields the new file happens to have, and leaves
      // old values sitting in everything else, isn't a replace.
      const c = read.content;
      // Contact details are the user's own, not the résumé's: a parsed value
      // only fills a field that is still empty, and the email stays the
      // sign-in email (lib/contact-lock.ts). Everything else is replaced.
      const parsedContact = c.contact as Partial<ContactInfo> | undefined;
      const newHeadline = (c.headline as string) ?? "";
      const newSkills = Array.isArray(c.skills) ? (c.skills as string[]) : [];
      const newExperiences: ExperienceEntry[] = Array.isArray(c.experience)
        ? (c.experience as Array<{company:string;title:string;title_check?:boolean;location?:string;start:string;end?:string;bullets?:string[];projects?:WorkProject[]}>).map(e => ({
            id: newId(), type: inferExpType(e.title, e.company),
            company: e.company, title: e.title,
            ...(e.title_check ? { titleCheck: true } : {}),
            location: e.location ?? "",
            start: tidyDate(e.start), ...uploadedEnd(e),
            responsibilities: pointLines(e.bullets),
            achievements: "", projects: "", impact: "",
            workProjects: (e.projects ?? []).map(resumeProjectToWork),
          }))
        : [];
      const newProjects: ProjectEntry[] = Array.isArray(c.projects)
        ? (c.projects as Array<{name:string;tech_stack?:string;link?:string;link_label?:string;live_link?:string;live_link_label?:string;start?:string;end?:string;bullets?:string[]}>).map(p => ({
            id: newId(), name: p.name, techStack: p.tech_stack ?? "", link: p.link ?? "",
            linkLabel: p.link_label ?? "", liveLink: p.live_link ?? "", liveLinkLabel: p.live_link_label ?? "",
            start: tidyDate(p.start), end: tidyDate(p.end),
            description: pointLines(p.bullets),
          }))
        : [];
      const newEducation: EducationEntry[] = Array.isArray(c.education)
        ? (c.education as Array<{institution:string;degree:string;year:string;gpa?:string;honors?:string}>).map(e => ({
            id: newId(), institution: e.institution, degree: e.degree,
            year: e.year, gpa: e.gpa ?? "", honors: e.honors ?? "",
          }))
        : [];
      const newCertifications: CertEntry[] = Array.isArray(c.certifications)
        ? (c.certifications as string[]).map(name => ({ id: newId(), name, issuer: "", year: "" }))
        : [];

      // Fill the form only — deliberately NOT persisted yet. The uploaded
      // file is the user's master copy; auto-filling parsed fields is a
      // convenience, but overwriting their saved career profile before they
      // can review what the AI extracted is not. It persists when they click
      // "Save Profile" — leaving with these changes unsaved triggers the
      // unsaved-changes prompt, same as any other edit here.
      // Merged against the contact as it is now, not as this handler's
      // closure saw it on first render (that read empty, and the parsed
      // résumé then replaced everything).
      setContact((prev) => {
        const merged = mergeParsedContact(prev, parsedContact, accountEmailRef.current);
        // A phone that can't change yet stays as it is, even empty.
        if (phoneFixedRef.current) {
          if (prev.phone) merged.phone = prev.phone; else delete merged.phone;
        }
        return { ...emptyContact(), ...merged };
      });
      // A detail the profile already has stays; one the résumé prints
      // differently is offered beside the form, never applied for them.
      setContactOffers(contactDifferences(contactRef.current, parsedContact)
        .filter(d => !(d.field === "phone" && phoneFixedRef.current)));
      setHeadline(newHeadline);
      setSkills(newSkills);
      setExperiences(newExperiences);
      setUploadedWork(new Set(newExperiences.flatMap(e => (e.workProjects ?? []).map(p => p.id))));
      setProjects(newProjects);
      setEducation(newEducation);
      setCertifications(newCertifications);
      // Summary, Objective, Languages, Awards… fill their own sections,
      // replaced like everything else here.
      showSections(resumeSectionsToProfile(c));
    } catch (e) {
      if (!isResumeLimitCancelled(e)) setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  // ── download original resume ───────────────────────────────────────────────
  // Pulls the untouched PDF the user uploaded (stored in Supabase Storage at
  // resumes/{user}/{resume}/original.pdf) via a short-lived signed URL, then
  // saves it locally. Fetched as a blob rather than linked directly because a
  // plain <a download> pointing at the cross-origin storage URL opens the PDF
  // instead of downloading it.
  async function handleDownloadResume() {
    if (!masterResumeId) return;
    setDownloading(true);
    setError(null);
    try {
      const { signed_url, file_name } = await apiClient.getOriginalResumeFile(masterResumeId);
      const res = await fetch(signed_url);
      if (!res.ok) throw new Error("Could not fetch the resume file.");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = file_name || `${masterResumeTitle ?? "resume"}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 404
          ? "This resume has no uploaded file to download."
          : e instanceof Error ? e.message : "Download failed"
      );
    } finally {
      setDownloading(false);
    }
  }

  // ── delete the master résumé ───────────────────────────────────────────────
  // The only place it can be deleted (the user's rule, 2026-12-08): the
  // Builder's list and the résumé-limit dialog refuse it. The server unlinks
  // it from the profile in the same step; the profile's details stay.
  async function handleDeleteMaster() {
    if (!masterResumeId) return;
    if (!deleteArmed) { setDeleteArmed(true); return; }
    const id = masterResumeId;
    setDeleteArmed(false);
    setDeletingMaster(true);
    setError(null);
    try {
      await apiClient.deleteResume(id, { fromProfile: true });
      setMasterResumeId(null);
      setMasterResumeTitle(null);
      setMasterResumeDeleted(false);
      // The server already cleared master_resume_id, so this isn't an
      // unsaved change.
      if (savedSnapshotRef.current) {
        savedSnapshotRef.current = JSON.stringify({ ...JSON.parse(savedSnapshotRef.current), masterResumeId: null });
      }
      queryClient.removeQueries({ queryKey: ["resume", id] });
      for (const key of [["resumes"], careerProfileQuery.queryKey, ["jds"], ["jdDetails"]]) {
        void queryClient.invalidateQueries({ queryKey: key });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't delete the résumé. Try again.");
    } finally {
      setDeletingMaster(false);
    }
  }

  // ── re-parse the stored resume ─────────────────────────────────────────────
  // Re-runs AI extraction on the original PDF already in storage — no
  // re-upload needed. Fills the form with the fresh parse (same in-place
  // "replace" semantics as an upload), which the user then reviews and saves.
  async function handleReparse() {
    if (!masterResumeId) return;
    setReparsing(true);
    setError(null);
    try {
      const { signed_url, file_name } = await apiClient.getOriginalResumeFile(masterResumeId);
      const res = await fetch(signed_url);
      if (!res.ok) throw new Error("Could not fetch the stored resume file.");
      const blob = await res.blob();
      const file = new File([blob], file_name || "resume.pdf", { type: "application/pdf" });
      await handleUpload(file, masterResumeTemplateId);
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 404
          ? "This resume has no stored file to re-parse."
          : e instanceof Error ? e.message : "Re-parse failed"
      );
    } finally {
      setReparsing(false);
    }
  }

  // ── profile photo ──────────────────────────────────────────────────────────
  async function handleProfilePhoto(file: File) {
    setPhotoUploading(true);
    setPhotoError(null);
    try {
      const { url, path } = await uploadProfilePhoto(file);
      setPhotoUrl(url);
      setPhotoPath(path);
    } catch (e) {
      setPhotoError(e instanceof Error ? e.message : "Photo upload failed");
    } finally {
      setPhotoUploading(false);
    }
  }

  function removeProfilePhoto() {
    // Leaves the storage object in place (it is overwritten on the next
    // upload) — only the profile's pointer to it is cleared, persisted on Save.
    setPhotoUrl(null);
    setPhotoPath(null);
    setPhotoError(null);
  }

  // ── experience helpers ─────────────────────────────────────────────────────
  // An edited role is a checked one (lib/role-check), as is one kept.
  const updateExp = (id: string, field: keyof ExperienceEntry, value: string | ExpType | boolean) =>
    setExperiences(prev => prev.map(e => e.id !== id ? e
      : field === "title" ? { ...withoutRoleCheck(e), title: value as string } : { ...e, [field]: value }));
  const keepRole = (id: string) => setExperiences(prev => prev.map(e => e.id === id ? withoutRoleCheck(e) : e));
  const removeExp = (id: string) => setExperiences(prev => prev.filter(e => e.id !== id));
  const addExp = () => {
    // A student's "Add Internship" starts the entry as one; the type can
    // still be changed on the entry (nothing is locked to the status).
    const e = profileLayout(roleStatus).student ? blankExperienceEntry({ type: "internship" }) : emptyExp();
    setExperiences(prev => [...prev, e]);
    setCollapsedExp(prev => ({ ...prev, [e.id]: false }));
  };
  // Insert a second role at the same company directly below `idx` so the two
  // sit adjacent — the arrangement the "Multiple roles at {company}" grouping
  // (and the PDF / résumé generator) recognise. New entry defaults to expanded
  // via `collapsedExp[id] ?? false`.
  const addRoleAtCompany = (idx: number) =>
    setExperiences(prev => insertRoleAfter(prev, idx));
  const moveExp = (idx: number, dir: "up" | "down") =>
    setExperiences(prev => moveExperience(prev, idx, dir));

  // ── project helpers ────────────────────────────────────────────────────────
  const updateProj = (id: string, field: keyof ProjectEntry, value: string) =>
    setProjects(prev => prev.map(p => p.id === id ? { ...p, [field]: value } : p));
  const removeProj = (id: string) => setProjects(prev => prev.filter(p => p.id !== id));
  const addProj = () => {
    const p = emptyProject();
    setProjects(prev => [...prev, p]);
    setCollapsedProj(prev => ({ ...prev, [p.id]: false }));
  };

  // ── education helpers ──────────────────────────────────────────────────────
  const updateEdu = (id: string, field: keyof EducationEntry, value: string) =>
    setEducation(prev => prev.map(e => e.id === id ? { ...e, [field]: value } : e));
  const removeEdu = (id: string) => setEducation(prev => prev.filter(e => e.id !== id));
  const addEdu = () => {
    const e = emptyEdu();
    setEducation(prev => [...prev, e]);
    setCollapsedEdu(prev => ({ ...prev, [e.id]: false }));
  };

  // ── cert helpers ───────────────────────────────────────────────────────────
  const updateCert = (id: string, field: keyof CertEntry, value: string) =>
    setCertifications(prev => prev.map(c => c.id === id ? { ...c, [field]: value } : c));
  const removeCert = (id: string) => setCertifications(prev => prev.filter(c => c.id !== id));
  const addCert = () => {
    const c = emptyCert();
    setCertifications(prev => [...prev, c]);
    setCollapsedCert(prev => ({ ...prev, [c.id]: false }));
  };

  if (!ready) {
    return (
      <Page>
        <PinnedTitle title="My Profile" description="Source of truth for your career - used by JD Analyzer and Resume Builder." />
        <div className={COLUMNS}>
          <div aria-hidden className="hidden xl:block" />
          <div className="flex min-w-0 flex-col gap-section">
            <SkeletonCard lines={2} />
            <SkeletonCard lines={2} />
            <SkeletonCard lines={5} />
          </div>
        </div>
      </Page>
    );
  }

  // ── skill add/remove ─────────────────────────────────────────────────────────
  /** Adds what's typed, or a suggestion picked from the list. Typed text
   * that is exactly a known skill or its alias ("js") goes in under the
   * list's name ("JavaScript"). */
  async function addSkill(picked?: string) {
    const typed = (picked ?? skillDraft).trim();
    if (!typed) return;
    const trimmed = picked ?? (await canonicalFor("skill", typed).catch(() => null)) ?? typed;
    // Never twice — "js" when JavaScript is there, "node js" for Node.js.
    const already = await findRepeat("skill", trimmed, skills);
    if (already) setSkillNote(`${already} is already in your skills.`);
    else setSkills(prev => [...prev, trimmed]);
    setSkillDraft("");
  }
  const removeSkill = (skill: string) => setSkills(prev => prev.filter(s => s !== skill));
  // A certification named twice is flagged, not removed: a renewal is real.
  const repeatedCerts = repeatedAt(certifications.map(c => c.name));

  const layout = profileLayout(roleStatus);

  // The always-on sections, in the order lib/profile-layout gives the
  // status (a student's Education and Projects lead). One element each,
  // so reordering never re-creates a card's inputs while typing.
  const mainSections: Record<MainSection, React.ReactNode> = {
    skills: (
      <>
          {/* ── Skills ──────────────────────────────────────────────────────────── */}
          <section className={cardCls}>
            <SectionHeader title="Skills" />
            <div className="flex flex-col gap-sm">
              <div className="flex gap-xs">
                <div className="relative flex-1">
                  <MagnifyingGlass size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant" />
                  <SuggestInput kind="skill" value={skillDraft} onValueChange={v => { setSkillDraft(v); setSkillNote(null); }} onPick={addSkill}
                    exclude={skills}
                    aria-label="Add a skill" aria-describedby={skillNote ? "profile-skill-note" : undefined}
                    onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); addSkill(); } }}
                    placeholder="Add a skill - e.g. React, AWS, Figma…"
                    className={iconInputCls} />
                </div>
                <button type="button" onClick={() => addSkill()} disabled={!skillDraft.trim()}
                  aria-label="Add skill"
                  className={`${BTN_PRIMARY} h-10 w-10`}>
                  <Plus size={16} weight="bold" />
                </button>
              </div>
              <p id="profile-skill-note" role="status" className="text-caption text-on-surface-variant empty:hidden">{skillNote}</p>
              {skills.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {skills.map(s => (
                    <span key={s} className="flex items-center gap-xs rounded-md bg-surface-container py-1 pl-sm pr-1 text-label-sm font-medium text-on-surface">
                      {s}
                      <button type="button" onClick={() => removeSkill(s)} aria-label={`Remove ${s}`}
                        className="relative rounded-full p-0.5 before:absolute before:-inset-1.5 before:content-[''] text-on-surface-variant hover:bg-surface-container-highest hover:text-error transition-colors">
                        <X size={11} weight="bold" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <CertSkillOffers certifications={certifications} skills={skills}
                onAdd={picked => setSkills(prev => [...prev, ...picked.filter(s => !isListed(s, prev))])} />
              <SkillOverlapNotes skills={skills} onRemove={removeSkill} />
            </div>
          </section>
      </>
    ),
    experience: (
      <>
          {/* ── Experience ─────────────────────────────────────────────────────── */}
          <section className={cardCls}>
            <SectionHeader
              title="Experience"
              info="Add roles in any order. If you add a second role at the same company, they're grouped together automatically and their combined time there is totaled."
              onAdd={addExp}
              addLabel={layout.addExperienceLabel}
            />
            {experiences.length === 0 ? (
              <button type="button" onClick={addExp}
                className="flex w-full flex-col items-center gap-sm rounded-xl border border-dashed border-outline-variant bg-surface-container-low py-lg text-on-surface-variant transition-colors hover:border-outline hover:text-on-surface">
                <Plus size={20} />
                <span className="text-label-sm">{layout.firstExperienceLabel}</span>
              </button>
            ) : (
              <div className="relative [--rail:24px] md:[--rail:32px] pl-[var(--rail)] flex flex-col gap-md">
                {/* The timeline: one width, --rail, places both the line and the
                    dots, so they stay centred on each other at every size (they
                    were set with separate numbers and drifted 3-13px apart). Each
                    entry draws the line from its own dot down to the next one's,
                    so it starts and ends on a dot. */}
                {experiences.map((exp, idx) => {
                  const collapsed = collapsedExp[exp.id] ?? false;
                  const roleDuration = formatRoleDuration(exp.start, exp.current ? undefined : exp.end, exp.current);
                  // A role belongs to a "company group" when it's adjacent to
                  // another entry with the same company — same rule the Resume
                  // Builder's merge offer uses, so both screens agree on which
                  // roles "belong together" (the PDF prints each role as its
                  // own entry, per the ATS reference). The
                  // group total is only shown once, on the group's first (most
                  // recent) entry, not repeated on every role in it.
                  const isContinuationOfPrevious = sameCompany(exp.company, experiences[idx - 1]?.company);
                  const isStartOfMultiRoleGroup = !isContinuationOfPrevious
                    && sameCompany(exp.company, experiences[idx + 1]?.company);
                  let companyTotalDuration: string | null = null;
                  if (isStartOfMultiRoleGroup) {
                    const groupRoles = [exp];
                    for (let j = idx + 1; j < experiences.length && sameCompany(experiences[j].company, exp.company); j++) {
                      groupRoles.push(experiences[j]);
                    }
                    companyTotalDuration = formatCompanyTotalDuration(
                      groupRoles.map(r => ({ start: r.start, end: r.current ? undefined : r.end, current: r.current }))
                    );
                  }
                  return (
                    <div key={exp.id} className="relative">
                      {idx < experiences.length - 1 && (
                        <div
                          aria-hidden
                          className="absolute left-[calc(var(--rail)_/_-2_-_1px)] top-7 h-[calc(100%_+_var(--spacing-md))] w-0.5 bg-line"
                        />
                      )}
                      <div
                        aria-hidden
                        className={`absolute left-[calc(var(--rail)_/_-2_-_8px)] top-5 h-4 w-4 rounded-full border-4 border-surface-container-lowest ${collapsed ? "bg-outline" : "bg-primary"}`}
                      />
                      {isStartOfMultiRoleGroup && (
                        <p className="text-caption text-primary/80 font-medium mb-xs flex items-center gap-xs">
                          <Buildings size={11} />
                          Multiple roles at {exp.company}{companyTotalDuration ? ` · ${companyTotalDuration} total` : ""}
                        </p>
                      )}
                      <div className="rounded-2xl border border-line overflow-hidden bg-surface-container-lowest transition-colors">
                      {/* Header */}
                      <div className="flex flex-wrap items-center gap-xs sm:flex-nowrap sm:gap-sm px-sm sm:px-lg py-sm sm:py-md border-b border-line bg-surface-container-low">
                        <div className="flex rounded-lg overflow-hidden border border-line shrink-0 text-caption">
                          {(["full-time", "internship"] as const).map(t => (
                            <button key={t} type="button" onClick={() => updateExp(exp.id, "type", t)}
                              className={`px-xs sm:px-sm py-xs font-medium transition-colors ${
                                exp.type === t
                                  ? "bg-on-surface text-surface-container-lowest"
                                  : "bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container-high"
                              }`}>
                              {t === "full-time" ? "Full-time" : <><span className="sm:hidden">Intern</span><span className="hidden sm:inline">Internship</span></>}
                            </button>
                          ))}
                        </div>
                        {/* Its own row on a phone, above the controls. */}
                        <div className="min-w-0 flex-1 max-sm:order-first max-sm:basis-full">
                          {exp.company || exp.title ? (
                            <>
                              <p className="text-label-md font-semibold text-on-surface truncate">{exp.title || "Untitled Role"}</p>
                              <p className="text-caption text-on-surface-variant mt-0.5 truncate">
                                <Buildings size={12} className="inline -mt-0.5 mr-xs text-on-surface-variant" />
                                {exp.company}{(exp.start || exp.end) ? ` · ${exp.start}${exp.current ? " - Present" : exp.end && exp.end !== exp.start ? ` - ${exp.end}` : ""}` : ""}
                                {roleDuration ? ` · ${roleDuration}` : ""}
                              </p>
                            </>
                          ) : (
                            <span className="text-caption text-on-surface-variant">#{idx + 1} - new entry</span>
                          )}
                        </div>
                        <div className="flex items-center gap-0.5 sm:gap-xs ml-auto shrink-0">
                          <button type="button" onClick={() => moveExp(idx, "up")} disabled={idx === 0}
                            title="Move up" aria-label="Move up"
                            className={`${BTN_ICON} disabled:pointer-events-none disabled:opacity-30`}>
                            <ArrowUp size={13} />
                          </button>
                          <button type="button" onClick={() => moveExp(idx, "down")} disabled={idx === experiences.length - 1}
                            title="Move down" aria-label="Move down"
                            className={`${BTN_ICON} disabled:pointer-events-none disabled:opacity-30`}>
                            <ArrowDown size={13} />
                          </button>
                          <button type="button" onClick={() => setCollapsedExp(p => ({ ...p, [exp.id]: !collapsed }))}
                            aria-label={collapsed ? "Expand" : "Collapse"} aria-expanded={!collapsed}
                            className={BTN_ICON}>
                            <CaretDown size={14} className={`transition-transform duration-200 ${collapsed ? "" : "rotate-180"}`} />
                          </button>
                          <button type="button" onClick={() => removeExp(exp.id)}
                            aria-label="Delete experience"
                            className={`${BTN_ICON} hover:text-error`}>
                            <X size={14} />
                          </button>
                        </div>
                      </div>
                      {/* Fields */}
                      {!collapsed && (
                        <div className="p-sm sm:p-lg flex flex-col gap-sm bg-surface-container-lowest">
                          <div className="grid grid-cols-2 max-sm:flex max-sm:flex-col gap-sm">
                            <div className="flex flex-col gap-xs">
                              <label className="text-caption text-on-surface-variant">Company *</label>
                              <input value={exp.company ?? ""} onChange={e => updateExp(exp.id, "company", e.target.value)}
                                placeholder="Google" className={inputCls} />
                            </div>
                            <div className="flex flex-col gap-xs">
                              <label className="text-caption text-on-surface-variant">Role / Title *</label>
                              <SuggestInput kind="jobTitle" value={exp.title ?? ""} onValueChange={v => updateExp(exp.id, "title", v)}
                                placeholder="Software Engineer" className={inputCls} />
                              <RoleNote title={exp.title} check={exp.titleCheck} onKeep={() => keepRole(exp.id)} />
                            </div>
                            <div className="flex flex-col gap-xs col-span-2">
                              <label className="text-caption text-on-surface-variant">Location</label>
                              <SuggestInput kind="city" value={exp.location ?? ""} onValueChange={v => updateExp(exp.id, "location", v)}
                                placeholder="London, UK or Remote" className={inputCls} />
                            </div>
                            {/* Start and End side by side, with one plain checkbox
                                under them for a role that hasn't ended. Ticking it
                                leaves the typed end date alone, so unticking brings
                                it back instead of leaving "Present" in the box. */}
                            <div className="flex flex-col gap-xs">
                              <label htmlFor={`exp-start-${exp.id}`} className="text-caption text-on-surface-variant">Start</label>
                              <MonthYearField id={`exp-start-${exp.id}`} label="Start" value={exp.start ?? ""}
                                onChange={v => updateExp(exp.id, "start", v)} placeholder="Jan 2022" className={inputCls} />
                            </div>
                            <div className="flex flex-col gap-xs">
                              <label htmlFor={`exp-end-${exp.id}`} className="text-caption text-on-surface-variant">End</label>
                              {exp.current ? (
                                <input id={`exp-end-${exp.id}`} value="Present" readOnly tabIndex={-1}
                                  className={`${inputCls} bg-surface-container! focus:bg-surface-container! hover:border-outline-variant text-on-surface-variant cursor-default`} />
                              ) : (
                                <MonthYearField id={`exp-end-${exp.id}`} label="End" value={exp.end === "Present" ? "" : exp.end ?? ""}
                                  start={exp.start} onChange={v => updateExp(exp.id, "end", v)}
                                  placeholder="Dec 2023" className={inputCls} />
                              )}
                            </div>
                            <label className="col-span-2 -mt-xs flex items-center gap-sm self-start min-h-8 pr-sm cursor-pointer text-body-sm text-on-surface">
                              <input type="checkbox" checked={exp.current}
                                onChange={e => updateExp(exp.id, "current", e.target.checked)}
                                className="w-4 h-4 shrink-0 accent-primary cursor-pointer" />
                              I work here now
                            </label>
                          </div>
                          <div className="flex flex-col gap-xs">
                            <label htmlFor={`exp-responsibilities-${exp.id}`} className="text-caption text-on-surface-variant">Responsibilities & Roles</label>
                            <PointsTextarea id={`exp-responsibilities-${exp.id}`} value={exp.responsibilities ?? ""} onChange={v => updateExp(exp.id, "responsibilities", v)}
                              placeholder="• Led backend API development, mentored junior engineers…" />
                          </div>
                          <div className="flex flex-col gap-xs">
                            <label htmlFor={`exp-achievements-${exp.id}`} className="text-caption text-on-surface-variant">Achievements</label>
                            <PointsTextarea id={`exp-achievements-${exp.id}`} value={exp.achievements ?? ""} onChange={v => updateExp(exp.id, "achievements", v)}
                              placeholder="• Reduced API latency by 40%, shipped 3 major features…" />
                          </div>
                          <div className="flex flex-col gap-xs">
                            <label htmlFor={`exp-impact-${exp.id}`} className="text-caption text-on-surface-variant">Impact</label>
                            <PointsTextarea id={`exp-impact-${exp.id}`} value={exp.impact ?? ""} onChange={v => updateExp(exp.id, "impact", v)}
                              placeholder="• Saved $200k/yr, improved NPS by 15pts…" />
                          </div>
                          {/* The role's projects — the old free-text Projects box
                              became the first card (withWorkProjects). */}
                          <WorkProjects
                            entryId={exp.id}
                            projects={exp.workProjects ?? []}
                            startOpen={uploadedWork}
                            onChange={workProjects => setExperiences(prev => prev.map(e => e.id === exp.id ? { ...e, workProjects } : e))}
                          />
                        </div>
                      )}
                      </div>
                      {exp.company.trim() && (
                        <button type="button" onClick={() => addRoleAtCompany(idx)}
                          className="-mt-xs -mb-sm py-sm ml-md flex items-center gap-xs text-left text-label-sm font-medium text-primary hover:underline">
                          <Plus size={11} weight="bold" />
                          Add another role at {exp.company.trim()}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
      </>
    ),
    projects: (
      <>
          {/* ── Projects ───────────────────────────────────────────────────────── */}
          <section className={cardCls}>
            <SectionHeader title="Projects" onAdd={addProj} addLabel="Add Project" />
            <p className="hidden sm:block text-caption text-on-surface-variant -mt-sm mb-md">
              {roleStatus === "student"
                ? "Since you may not have work experience yet, this is often the most important section on your resume."
                : "Personal, open-source, or side projects worth showing alongside your work experience."}
            </p>
            <ProjectsInJobs
              experiences={experiences}
              onShow={id => setCollapsedExp(prev => ({ ...prev, [id]: false }))}
            />
            {projects.length === 0 ? (
              <button type="button" onClick={addProj}
                className="flex w-full flex-col items-center gap-sm rounded-xl border border-dashed border-outline-variant bg-surface-container-low py-lg text-on-surface-variant transition-colors hover:border-outline hover:text-on-surface">
                <Plus size={20} />
                <span className="text-label-sm">
                  {experiences.some(e => e.workProjects?.length) ? "Add a project outside your jobs" : "Add your first project"}
                </span>
              </button>
            ) : (
              <div className="grid grid-cols-2 gap-sm sm:gap-md">
                {projects.map((proj, idx) => {
                  const collapsed = collapsedProj[proj.id] ?? false;
                  return (
                    <div key={proj.id} className={`rounded-2xl border border-line overflow-hidden bg-surface-container-lowest transition-colors ${collapsed ? "min-w-0" : "col-span-2"}`}>
                      {collapsed ? (
                        <div onClick={() => setCollapsedProj(p => ({ ...p, [proj.id]: false }))}
                          className="p-md sm:p-lg flex flex-col h-full cursor-pointer group">
                          <div className="flex items-start justify-between mb-sm sm:mb-md">
                            <div className="grid h-9 w-9 place-items-center rounded-xl border border-line bg-surface-container-lowest text-on-surface-variant shadow-sm sm:h-12 sm:w-12">
                              <Code size={22} />
                            </div>
                            <div className="flex items-center gap-xs [@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
                              <button type="button" onClick={e => { e.stopPropagation(); setCollapsedProj(p => ({ ...p, [proj.id]: false })); }}
                                aria-label="Edit project"
                                className={BTN_ICON}>
                                <PencilSimple size={14} />
                              </button>
                              <button type="button" onClick={e => { e.stopPropagation(); removeProj(proj.id); }}
                            aria-label="Delete project"
                                className={`${BTN_ICON} hover:text-error`}>
                                <Trash size={14} />
                              </button>
                            </div>
                          </div>
                          <h3 className="text-label-md font-semibold text-on-surface mb-xs truncate">{proj.name || `Untitled Project #${idx + 1}`}</h3>
                          <p className="text-caption text-on-surface-variant line-clamp-2 flex-1">
                            {resumePoints(proj.description).join(" · ") || proj.techStack || "No description yet - click to edit"}
                          </p>
                          {safeHref(proj.liveLink || proj.link) && (
                            <a href={safeHref(proj.liveLink || proj.link)!} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()}
                              className={`mt-md w-fit flex items-center gap-xs text-label-sm font-semibold rounded-lg px-md py-xs transition-all ${
                                "bg-surface-container text-on-surface hover:bg-surface-container-high"
                              }`}>
                              View Project <ArrowSquareOut size={12} />
                            </a>
                          )}
                        </div>
                      ) : (
                        <>
                          {/* Header */}
                          <div className="flex items-center gap-sm px-sm sm:px-lg py-sm sm:py-md border-b border-line bg-surface-container-low">
                            <span className="text-caption text-on-surface-variant shrink-0">#{idx + 1}</span>
                            {proj.name && <span className="text-label-sm text-on-surface font-semibold truncate flex-1">{proj.name}{proj.techStack ? ` · ${proj.techStack}` : ""}</span>}
                            <div className="flex items-center gap-xs ml-auto shrink-0">
                              <button type="button" onClick={() => setCollapsedProj(p => ({ ...p, [proj.id]: !collapsed }))}
                            aria-label={collapsed ? "Expand" : "Collapse"} aria-expanded={!collapsed}
                                className={BTN_ICON}>
                                <CaretDown size={14} className={`transition-transform duration-200 ${collapsed ? "" : "rotate-180"}`} />
                              </button>
                              <button type="button" onClick={() => removeProj(proj.id)}
                            aria-label="Delete project"
                                className={`${BTN_ICON} hover:text-error`}>
                                <X size={14} />
                              </button>
                            </div>
                          </div>
                          {/* Fields */}
                          <div className="p-sm sm:p-lg flex flex-col gap-sm bg-surface-container-lowest">
                            <div className="grid grid-cols-2 max-sm:flex max-sm:flex-col gap-sm">
                              <div className="flex flex-col gap-xs">
                                <label className="text-caption text-on-surface-variant">Project Name *</label>
                                <input value={proj.name ?? ""} onChange={e => updateProj(proj.id, "name", e.target.value)}
                                  placeholder="Campus Marketplace" className={inputCls} />
                              </div>
                              <div className="flex flex-col gap-xs">
                                <label className="text-caption text-on-surface-variant">Tech Stack</label>
                                <SuggestInput kind="skill" list value={proj.techStack ?? ""} onValueChange={v => updateProj(proj.id, "techStack", v)}
                                  placeholder="React, Node.js, PostgreSQL" className={inputCls} />
                              </div>
                              <div className="flex flex-col gap-xs">
                                <label htmlFor={`proj-start-${proj.id}`} className="text-caption text-on-surface-variant">Start</label>
                                <MonthYearField id={`proj-start-${proj.id}`} label="Start" value={proj.start ?? ""}
                                  onChange={v => updateProj(proj.id, "start", v)} placeholder="Jan 2024" className={inputCls} />
                              </div>
                              <div className="flex flex-col gap-xs">
                                <label htmlFor={`proj-end-${proj.id}`} className="text-caption text-on-surface-variant">End</label>
                                <MonthYearField id={`proj-end-${proj.id}`} label="End" value={proj.end ?? ""} start={proj.start} allowPresent
                                  onChange={v => updateProj(proj.id, "end", v)} placeholder="May 2024 or Present" className={inputCls} />
                              </div>
                              <div className="flex flex-col gap-xs">
                                <label className="text-caption text-on-surface-variant flex items-center gap-xs"><LinkIcon size={12} /> Code link (optional)</label>
                                <input type="url" value={proj.link ?? ""} onChange={e => updateProj(proj.id, "link", e.target.value)}
                                  placeholder="https://github.com/you/project" className={inputCls} />
                              </div>
                              <div className="flex flex-col gap-xs">
                                <label className="text-caption text-on-surface-variant flex items-center gap-xs"><LinkIcon size={12} /> Live link (optional)</label>
                                <input type="url" value={proj.liveLink ?? ""} onChange={e => updateProj(proj.id, "liveLink", e.target.value)}
                                  placeholder="https://project.vercel.app" className={inputCls} />
                              </div>
                            </div>
                            <div className="flex flex-col gap-xs">
                              <label htmlFor={`proj-desc-${proj.id}`} className="text-caption text-on-surface-variant">What did you build / achieve?</label>
                              <PointsTextarea id={`proj-desc-${proj.id}`} value={proj.description ?? ""} onChange={v => updateProj(proj.id, "description", v)}
                                placeholder={"• Built a full-stack listings app used by 200+ students\n• Implemented real-time chat with WebSockets"} />
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
      </>
    ),
    education: (
      <>
          {/* ── Education ──────────────────────────────────────────────────────── */}
          <section className={cardCls}>
            <SectionHeader title="Education" onAdd={addEdu} addLabel="Add Education" />
            {education.length === 0 ? (
              <button type="button" onClick={addEdu}
                className="flex w-full flex-col items-center gap-sm rounded-xl border border-dashed border-outline-variant bg-surface-container-low py-lg text-on-surface-variant transition-colors hover:border-outline hover:text-on-surface">
                <Plus size={20} />
                <span className="text-label-sm">Add education history</span>
              </button>
            ) : (
              <div className="flex flex-col gap-sm">
                {education.map((edu, idx) => {
                  const collapsed = collapsedEdu[edu.id] ?? false;
                  return (
                    <div key={edu.id} className="rounded-2xl border border-line overflow-hidden bg-surface-container-lowest transition-colors">
                      <div className="flex items-center gap-sm px-md py-sm border-b border-line bg-surface-container-low">
                        <span className="text-caption text-on-surface-variant shrink-0">#{idx + 1}</span>
                        {edu.institution && (
                          <span className="text-label-sm text-on-surface font-semibold truncate flex-1">
                            {edu.institution}{edu.degree ? ` · ${edu.degree}` : ""}
                          </span>
                        )}
                        <div className="flex items-center gap-xs ml-auto shrink-0">
                          <button type="button" onClick={() => setCollapsedEdu(p => ({ ...p, [edu.id]: !collapsed }))}
                            aria-label={collapsed ? "Expand" : "Collapse"} aria-expanded={!collapsed}
                            className={BTN_ICON}>
                            <CaretDown size={14} className={`transition-transform duration-200 ${collapsed ? "" : "rotate-180"}`} />
                          </button>
                          <button type="button" onClick={() => removeEdu(edu.id)}
                            aria-label="Delete education"
                            className={`${BTN_ICON} hover:text-error`}>
                            <X size={14} />
                          </button>
                        </div>
                      </div>
                      {!collapsed && (
                        <div className="p-sm sm:p-md grid grid-cols-2 gap-sm bg-surface-container-lowest">
                          <div className="flex flex-col gap-xs col-span-2">
                            <label className="text-caption text-on-surface-variant">Institution *</label>
                            <SuggestInput kind="college" value={edu.institution ?? ""} onValueChange={v => updateEdu(edu.id, "institution", v)}
                              placeholder="Stanford University" className={inputCls} />
                          </div>
                          <div className="flex flex-col gap-xs col-span-2">
                            <label className="text-caption text-on-surface-variant">Degree</label>
                            <SuggestInput kind="degree" value={edu.degree ?? ""} onValueChange={v => updateEdu(edu.id, "degree", v)}
                              placeholder="Bachelor of Technology (B.Tech) in Computer Science" className={inputCls} />
                            <DegreeFullName value={edu.degree ?? ""} onUse={v => updateEdu(edu.id, "degree", v)} />
                          </div>
                          <div className="flex flex-col gap-xs">
                            <label className="text-caption text-on-surface-variant">Graduation Year</label>
                            <input value={edu.year ?? ""} onChange={e => updateEdu(edu.id, "year", e.target.value)}
                              placeholder="2020" className={inputCls} />
                          </div>
                          <div className="flex flex-col gap-xs">
                            <label className="text-caption text-on-surface-variant">GPA / CGPA (optional)</label>
                            <input value={edu.gpa ?? ""} onChange={e => updateEdu(edu.id, "gpa", e.target.value)}
                              placeholder="e.g. 3.8/4.0 or 8.5/10" className={inputCls} />
                          </div>
                          <div className="flex flex-col gap-xs col-span-2">
                            <label className="text-caption text-on-surface-variant">Honors / Activities (optional)</label>
                            <input value={edu.honors ?? ""} onChange={e => updateEdu(edu.id, "honors", e.target.value)}
                              placeholder="Magna Cum Laude, Dean's List, Hackathon winner…" className={inputCls} />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
      </>
    ),
    certifications: (
      <>
          {/* ── Certifications ─────────────────────────────────────────────────── */}
          <section className={cardCls}>
            <SectionHeader title="Certifications" onAdd={addCert} addLabel="Add Certification" />
            {certifications.length === 0 ? (
              <button type="button" onClick={addCert}
                className="flex w-full flex-col items-center gap-sm rounded-xl border border-dashed border-outline-variant bg-surface-container-low py-lg text-on-surface-variant transition-colors hover:border-outline hover:text-on-surface">
                <Plus size={20} />
                <span className="text-label-sm">Add a certification</span>
              </button>
            ) : (
              <div className="grid grid-cols-2 gap-sm sm:gap-md">
                {certifications.map((cert, idx) => {
                  const collapsed = collapsedCert[cert.id] ?? false;
                  return (
                    <div key={cert.id} className={`rounded-2xl border border-line overflow-hidden bg-surface-container-lowest transition-colors ${collapsed ? "min-w-0" : "col-span-2"}`}>
                      {collapsed ? (
                        <div onClick={() => setCollapsedCert(p => ({ ...p, [cert.id]: false }))}
                          className="p-md sm:p-lg flex flex-col h-full cursor-pointer group">
                          <div className="flex items-start justify-between mb-sm sm:mb-md">
                            <div className="grid h-9 w-9 place-items-center rounded-xl border border-line bg-surface-container-lowest text-on-surface-variant shadow-sm sm:h-12 sm:w-12">
                              <Certificate size={22} />
                            </div>
                            <div className="flex items-center gap-xs [@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
                              <button type="button" onClick={e => { e.stopPropagation(); setCollapsedCert(p => ({ ...p, [cert.id]: false })); }}
                                aria-label="Edit certification"
                                className={BTN_ICON}>
                                <PencilSimple size={14} />
                              </button>
                              <button type="button" onClick={e => { e.stopPropagation(); removeCert(cert.id); }}
                            aria-label="Delete certification"
                                className={`${BTN_ICON} hover:text-error`}>
                                <Trash size={14} />
                              </button>
                            </div>
                          </div>
                          <h3 className="text-label-md font-semibold text-on-surface mb-xs truncate">{cert.name || `Untitled Certification #${idx + 1}`}</h3>
                          {cert.issuer && (
                            <p className="mb-xs flex items-center gap-xs text-caption font-semibold text-on-surface-variant">
                              <Buildings size={12} /> {cert.issuer}
                            </p>
                          )}
                          {cert.year && <p className="text-caption text-on-surface-variant">Issued: {cert.year}</p>}
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center gap-sm px-sm sm:px-lg py-sm sm:py-md border-b border-line bg-surface-container-low">
                            <span className="text-caption text-on-surface-variant shrink-0">#{idx + 1}</span>
                            {cert.name && <span className="text-label-sm text-on-surface font-semibold truncate flex-1">{cert.name}{cert.issuer ? ` · ${cert.issuer}` : ""}</span>}
                            <div className="flex items-center gap-xs ml-auto shrink-0">
                              <button type="button" onClick={() => setCollapsedCert(p => ({ ...p, [cert.id]: !collapsed }))}
                            aria-label={collapsed ? "Expand" : "Collapse"} aria-expanded={!collapsed}
                                className={BTN_ICON}>
                                <CaretDown size={14} className={`transition-transform duration-200 ${collapsed ? "" : "rotate-180"}`} />
                              </button>
                              <button type="button" onClick={() => removeCert(cert.id)}
                            aria-label="Delete certification"
                                className={`${BTN_ICON} hover:text-error`}>
                                <X size={14} />
                              </button>
                            </div>
                          </div>
                          <div className="p-sm sm:p-lg grid grid-cols-3 gap-sm bg-surface-container-lowest">
                            <div className="flex flex-col gap-xs col-span-3 md:col-span-1">
                              <label className="text-caption text-on-surface-variant">Certification Name *</label>
                              <SuggestInput kind="certification" value={cert.name ?? ""} onValueChange={v => updateCert(cert.id, "name", v)}
                                exclude={certifications.filter(c => c.id !== cert.id).map(c => c.name)}
                                aria-invalid={repeatedCerts.has(certifications.indexOf(cert)) || undefined}
                                placeholder="AWS Solutions Architect"
                                className={`${inputCls} ${repeatedCerts.has(certifications.indexOf(cert)) ? "border-error!" : ""}`} />
                              {repeatedCerts.has(certifications.indexOf(cert)) && (
                                <p className="text-caption text-error">Already listed. A renewal can stay; otherwise remove one.</p>
                              )}
                            </div>
                            <div className="flex flex-col gap-xs col-span-2 md:col-span-1">
                              <label className="text-caption text-on-surface-variant">Issuing Organisation</label>
                              <input value={cert.issuer ?? ""} onChange={e => updateCert(cert.id, "issuer", e.target.value)}
                                placeholder="Amazon Web Services" className={inputCls} />
                            </div>
                            <div className="flex flex-col gap-xs col-span-1">
                              <label className="text-caption text-on-surface-variant">Year</label>
                              <input value={cert.year ?? ""} onChange={e => updateCert(cert.id, "year", e.target.value)}
                                placeholder="2023" className={inputCls} />
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
      </>
    ),
  };

  return (
    <Page className="pb-[calc(var(--spacing-xxl)+64px)]">
      <PinnedTitle title="My Profile" description="Source of truth for your career - used by JD Analyzer and Resume Builder." />

      <div className={COLUMNS}>
      <SectionIndex />
      <div data-profile-sections className="flex min-w-0 flex-col gap-section [&>section]:scroll-mt-[calc(var(--pinned-title)+12px)]">
      {error && (
        <div ref={errorRef} role="alert" className="flex flex-col items-start gap-sm rounded-xl border border-error/30 bg-error-container px-md py-sm text-body-sm text-on-error-container sm:px-lg">
          <span>{error}</span>
          {summaryRefused && (
            <button type="button" onClick={() => saveOnce({ longSummary: true })} disabled={saving}
              className={`${BTN_SECONDARY} ${BTN_SM}`}>
              Save my version
            </button>
          )}
        </div>
      )}

      {/* ── Resume upload ─────────────────────────────────────────────────── */}
      <section className={cardCls}>
        <SectionHeader
          title="Resume"
          info="This is your master copy - uploading or re-parsing fills in the profile fields below for you to review, but doesn't touch resumes you've built or tailored in Resume Builder."
        />
        <input ref={fileRef} type="file" accept=".pdf" className="hidden"
          onChange={e => { const f = e.target.files?.[0]; if (f) acceptFile(f); }} />

        {masterResumeDeleted && (
          <div className="flex items-start gap-md p-md rounded-xl border border-tertiary/25 bg-tertiary-container mb-md">
            <FilePdf size={20} className="text-tertiary shrink-0 mt-xs" />
            <div>
              <p className="text-label-md text-on-surface font-semibold">Your uploaded resume was deleted</p>
              <p className="text-caption text-on-surface-variant mt-xs">
                The resume file linked to your profile no longer exists. Your profile details below are
                unaffected; upload a new resume to link one again.
              </p>
            </div>
          </div>
        )}

        {pendingUpload || (masterResumeId && masterResumeTitle) ? (
          <div className="mb-md flex flex-col gap-md rounded-xl border border-line bg-surface-container-low p-3 sm:p-md">
            {/* The title on its own row, the six actions under it: beside
                the title they squeezed it to a few letters at 1440. */}
            <div className="flex items-start gap-md min-w-0">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-line bg-surface-container-lowest text-error">
                <FilePdf size={22} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-label-md text-on-surface font-semibold truncate">{pendingUpload?.title ?? masterResumeTitle}</p>
                {pendingUpload ? (
                  <p className="text-caption text-primary mt-xs font-semibold">Not saved · saved with Save Profile</p>
                ) : (
                  <p className="text-caption text-on-surface-variant mt-xs"><span className="sm:hidden">Active resume</span><span className="hidden sm:inline">Active resume · fields auto-populated from this file</span></p>
                )}
              </div>
            </div>
            <div className={pendingUpload
              ? "flex justify-end"
              : "grid grid-cols-3 gap-sm sm:flex sm:flex-wrap sm:items-center"}>
              {/* The saved résumé's actions; an unsaved upload has only Replace. */}
              {!pendingUpload && <>
              <button
                onClick={() => setShowPreview(true)}
                className={`${BTN_SECONDARY} ${BTN_SM}`}>
                <Eye size={14} /> View
              </button>
              <button
                onClick={handleDownloadResume}
                disabled={downloading}
                className={`${BTN_SECONDARY} ${BTN_SM}`}>
                {downloading ? <Spinner size={14} className="animate-spin" /> : <DownloadSimple size={14} />}
                {downloading ? "Saving…" : "Download"}
              </button>
              <button onClick={() => router.push(`/studio/${masterResumeId}`)}
                className={`${BTN_SECONDARY} ${BTN_SM}`}>
                <ArrowSquareOut size={14} /> Open
              </button>
              <button
                onClick={handleReparse}
                disabled={uploading || reparsing}
                title="Re-run AI extraction on the stored file"
                className={`${BTN_SECONDARY} ${BTN_SM}`}>
                <ArrowsClockwise size={14} className={reparsing ? "animate-spin" : ""} />
                {reparsing ? "Parsing…" : "Re-parse"}
              </button>
              </>}
              <button
                onClick={() => fileRef.current?.click()}
                disabled={uploading || reparsing}
                className={`${BTN_SECONDARY} ${BTN_SM}`}>
                {uploading && !reparsing && <Spinner size={14} className="animate-spin" />}
                {uploading && !reparsing ? "Replacing…" : "Replace"}
              </button>
              {!pendingUpload && (
                <button
                  onClick={handleDeleteMaster}
                  onBlur={() => setDeleteArmed(false)}
                  disabled={uploading || reparsing || deletingMaster}
                  title="Deletes the résumé file and its Builder copy. Profile details stay."
                  className={`${deleteArmed ? BTN_DANGER : `${BTN_SECONDARY} enabled:hover:text-error`} ${BTN_SM}`}>
                  {deletingMaster ? <Spinner size={14} className="animate-spin" /> : <Trash size={14} />}
                  {deletingMaster ? "Deleting…" : deleteArmed ? "Confirm" : "Delete"}
                </button>
              )}
            </div>
          </div>
        ) : (
          <div
            onDragOver={e => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={e => { e.preventDefault(); setDragging(false); const f = e.dataTransfer.files[0]; if (f) acceptFile(f); }}
            onClick={() => fileRef.current?.click()}
            className={`flex cursor-pointer flex-col items-center gap-xs rounded-xl border border-dashed p-xl text-center transition-colors ${
              dragging ? "border-primary bg-primary-fixed/50" : "border-outline-variant bg-surface-container-low hover:border-outline"
            }`}
          >
            <div className={dragging || uploading ? "text-primary" : "text-on-surface-variant"}>
              {uploading ? <Spinner size={26} className="animate-spin" /> : <UploadSimple size={26} />}
            </div>
            <p className="text-label-md text-on-surface font-semibold">
              {uploading ? "Parsing resume…" : dragging ? "Release to upload" : "Drag & drop your new resume here"}
            </p>
            <p className="text-caption text-on-surface-variant">
              PDF only · AI reads every section
            </p>
          </div>
        )}
        {/* For the drop zone, Re-parse and Replace alike. */}
        <p className="mt-sm text-caption text-on-surface-variant">{UPLOAD_COST}</p>
      </section>

      {/* ── Profile photo ────────────────────────────────────────────────── */}
      <ProfilePhotoCard
        photoUrl={photoUrl}
        uploading={photoUploading}
        error={photoError}
        onFileSelected={handleProfilePhoto}
        onRemove={removeProfilePhoto}
      />

      {/* ── Contact information ───────────────────────────────────────────── */}
      <section className={cardCls}>
        <SectionHeader title="Contact Information" />
        <ContactOffers
          offers={contactOffers}
          contact={contact}
          onUse={(picked) => {
            setContact(p => ({
              ...p,
              ...Object.fromEntries(picked.map(({ field, value }) => [
                field,
                field === "phone" ? tidyPhone(value)
                  : (field === "linkedin" || field === "github" ? tidySocialLink(field, value) : null) || value,
              ])),
            }));
            setContactOffers(o => o.filter(d => !picked.includes(d)));
          }}
          onDismiss={() => setContactOffers([])}
        />
        <div className="grid grid-cols-2 max-sm:flex max-sm:flex-col gap-x-sm sm:gap-x-lg gap-y-sm sm:gap-y-md">
          <div className="flex flex-col gap-xs">
            <label htmlFor="profile-name" className={fieldLabelCls}><User size={14} className="text-on-surface-variant" /> Full Name</label>
            {savedName ? (
              <input id="profile-name" value={savedName} readOnly aria-describedby="profile-name-note"
                className={`${inputCls} cursor-default bg-surface-container! text-on-surface-variant!`} />
            ) : (
              <input id="profile-name" value={contact.name ?? ""} onChange={e => setContact(p => ({ ...p, name: e.target.value }))}
                aria-describedby="profile-name-note" placeholder="Jane Smith" className={inputCls} />
            )}
            <p id="profile-name-note" className="text-caption text-on-surface-variant">
              {savedName ? "Set when the profile was created. It cannot be changed." : "Cannot be changed after saving."}
            </p>
          </div>
          <div className="flex flex-col gap-xs">
            <label htmlFor="profile-experience-level" className={fieldLabelCls}><Briefcase size={14} className="text-on-surface-variant" /> Experience Level</label>
            <select id="profile-experience-level" value={roleStatus} onChange={e => setRoleStatus(e.target.value as RoleStatus | "")}
              className={`${inputCls} select-field min-h-10 cursor-pointer max-md:h-[46px]`}>
              <option value="">Select…</option>
              <option value="working">Working Professional</option>
              <option value="student">Student</option>
            </select>
          </div>
          <div className="flex flex-col gap-xs col-span-2">
            <label className={fieldLabelCls}>Professional Headline</label>
            <input value={headline} onChange={e => setHeadline(e.target.value)}
              placeholder="Senior Software Engineer · Open to Work" className={inputCls} />
          </div>
          <div className="flex flex-col gap-xs">
            <label htmlFor="profile-email" className={fieldLabelCls}><EnvelopeSimple size={14} className="text-on-surface-variant" /> Email Address</label>
            <input id="profile-email" type="email" value={lockedEmail(contact.email, accountEmail)} readOnly
              aria-describedby="profile-email-note"
              className={`${inputCls} cursor-default bg-surface-container! text-on-surface-variant!`} />
            <p id="profile-email-note" className="text-caption text-on-surface-variant">
              The sign-in email for this account. It cannot be changed.
            </p>
          </div>
          <div className="flex flex-col gap-xs">
            <label className={fieldLabelCls}><Phone size={14} className="text-on-surface-variant" /> Phone Number</label>
            {phoneFixedUntil ? (
              <input aria-label="Phone number" type="tel" value={contact.phone ?? ""} readOnly aria-describedby="profile-phone-note"
                className={`${inputCls} cursor-default bg-surface-container! text-on-surface-variant!`} />
            ) : (
              <input aria-label="Phone number" type="tel" value={contact.phone ?? ""} onChange={e => setContact(p => ({ ...p, phone: e.target.value }))}
                // In the standard form on leaving the field (lib/phone).
                onBlur={e => { const tidy = tidyPhone(e.target.value); if (tidy !== e.target.value) setContact(p => ({ ...p, phone: tidy })); }}
                aria-describedby={savedPhone ? "profile-phone-note" : undefined}
                placeholder="+91 98765 43210" className={inputCls} />
            )}
            {(phoneFixedUntil || savedPhone) && (
              <p id="profile-phone-note" className="text-caption text-on-surface-variant">
                {phoneFixedUntil
                  ? `Can be changed again on ${formatDate(phoneFixedUntil)}.`
                  : `After a change, it stays for ${PHONE_CHANGE_DAYS} days.`}
              </p>
            )}
          </div>
          <div className="flex flex-col gap-xs col-span-2">
            <label className={fieldLabelCls}><MapPin size={14} className="text-on-surface-variant" /> Location</label>
            <SuggestInput kind="city" value={contact.location ?? ""} onValueChange={v => setContact(p => ({ ...p, location: v }))}
              placeholder="San Francisco, CA" className={inputCls} />
          </div>
          <div className="flex flex-col gap-sm col-span-2 mt-xs">
            <label className={fieldLabelCls}><LinkIcon size={14} className="text-on-surface-variant" /> Social Links</label>
            <div className="grid grid-cols-2 max-sm:flex max-sm:flex-col gap-sm sm:gap-md items-start">
              {([
                ["linkedin", LinkedinLogo, "LinkedIn", "linkedin.com/in/you"],
                ["github", GithubLogo, "GitHub", "github.com/you"],
              ] as const).map(([field, Logo, name, placeholder]) => {
                const bad = !isSocialLinkOk(field, contact[field]);
                return (
                  <div key={field} className="flex flex-col gap-xs min-w-0">
                    <div className="relative">
                      <Logo size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant" />
                      <input type="url" inputMode="url" aria-label={`${name} profile link`}
                        value={contact[field] ?? ""}
                        onChange={e => setContact(p => ({ ...p, [field]: e.target.value }))}
                        // Put in the standard form on leaving the field.
                        onBlur={e => {
                          const tidy = tidySocialLink(field, e.target.value);
                          if (tidy !== null && tidy !== e.target.value) setContact(p => ({ ...p, [field]: tidy }));
                        }}
                        aria-invalid={bad || undefined}
                        aria-describedby={bad ? `profile-${field}-hint` : undefined}
                        placeholder={placeholder}
                        className={`${iconInputCls} ${bad ? "border-error! focus:ring-error/15!" : ""}`} />
                    </div>
                    {bad && (
                      <p id={`profile-${field}-hint`} className="text-caption text-error">
                        {contact[field]?.trim() === savedLinks.current[field] ? "Needs a fix. " : ""}
                        {SOCIAL_HINT[field]}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          <div className="flex flex-col gap-xs col-span-2">
            <label className={fieldLabelCls}><Globe size={14} className="text-on-surface-variant" /> Website / Portfolio</label>
            <input type="url" value={contact.website ?? ""} onChange={e => setContact(p => ({ ...p, website: e.target.value }))}
              placeholder="https://yoursite.com" className={inputCls} />
          </div>
        </div>
      </section>

      {/* ── Professional summary — always shown, every status
             (lib/profile-layout) ─────────────────────────────────────── */}
      <SummaryCard
        value={sections.summary ?? ""}
        onChange={(summary) => updateSections({ summary })}
        onSaveAsIs={() => saveOnce({ longSummary: true })}
        kept={keptSummary !== null && sameSummary(sections.summary, keptSummary)}
        saving={saving}
        writeFrom={summarySource}
        placeholder={layout.summaryPlaceholder}
      />

      {summaryAdded && (
        <p role="status" className="rounded-xl border border-primary/20 bg-primary-fixed/50 px-md py-sm text-body-sm text-on-surface">
          KripaX wrote the missing professional summary ({WRITE_SUMMARY_CREDITS} credits). Edit it here if needed.
        </p>
      )}

      {layout.main.map((key) => <Fragment key={key}>{mainSections[key]}</Fragment>)}

      {/* ── Objective, Languages, Awards… — added from the sheet ───────────── */}
      {layout.optional.filter((s) => shownSections.includes(s)).map((s) => (
        <ExtraSectionCard
          key={s}
          section={s}
          sections={sections}
          onChange={updateSections}
          onRemove={() => removeSection(s)}
        />
      ))}
      <AddSectionButton
        options={layout.optional.filter((s) => !shownSections.includes(s))}
        onPick={addSection}
        open={addSectionOpen}
        setOpen={setAddSectionOpen}
      />

      {/* ── Miscellaneous ── */}
      <section id="miscellaneous" className={cardCls}>
        <SectionHeader
          title="Miscellaneous"
          info="Things you saved from the notes box while analysing a job or tailoring a résumé. Each is offered in every tailoring review, off until you add it. Changes here save straight away."
        />
        <MiscellaneousPoints replacing={pendingUpload ? {
          incoming: pendingUpload.unplaced,
          keeping: miscToKeep,
          onKeep: (ids, keep) => setMiscToKeep((prev) =>
            keep ? [...new Set([...prev, ...ids])] : prev.filter((id) => !ids.includes(id))),
        } : undefined} />
      </section>

      </div>
      </div>

      {/* Floating save — above the phone's bottom tab bar, which otherwise
          covered it and left the profile with no way to save. */}
      <div className="fixed bottom-[calc(84px+env(safe-area-inset-bottom))] md:bottom-xl right-gutter left-gutter z-50 pointer-events-none flex flex-col items-end gap-xs">
        {!saving && summaryWillBeWritten("profile", summarySource()) && (
          <SummaryCostNote
            action="Saving"
            className="rounded-lg border border-line bg-surface-container-lowest px-md py-xs shadow-md"
          />
        )}
        {/* The button's own box never moves: the lift and press are drawn on
            the span inside. Pressed near its edge, a button that shrank
            under the pointer lost the click (it ended outside), and the
            save took a second click. */}
        <button
          onClick={() => saveOnce()}
          disabled={saving}
          className="group pointer-events-auto block rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed"
        >
          <span className="flex h-12 items-center gap-sm rounded-xl bg-primary px-lg text-label-md font-semibold text-on-primary shadow-lg transition-[background-color,transform] duration-150 group-enabled:group-hover:bg-primary-container group-active:scale-[0.98] group-disabled:opacity-60">
            {saving ? <Spinner size={18} className="animate-spin" /> : saveOk ? <CheckCircle size={18} weight="fill" /> : <FloppyDisk size={18} />}
            {saving ? "Saving…" : saveOk ? "Saved!" : "Save Profile"}
          </span>
        </button>
      </div>

      {showPreview && masterResumeId && (
        <ResumePreviewModal
          resumeId={masterResumeId}
          templateId={masterResumeTemplateId}
          title={masterResumeTitle ?? "Resume"}
          onClose={() => setShowPreview(false)}
        />
      )}
    </Page>
  );
}
