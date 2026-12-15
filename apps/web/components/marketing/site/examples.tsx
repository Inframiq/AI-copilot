import { ArrowRight, Check, FilePdf, MinusCircle, PaperPlaneTilt, WarningCircle, Info } from "@phosphor-icons/react/dist/ssr";
import { FIGURE, MONO } from "../cta";
import { CARD_LABEL, ExampleCard } from "./kit";

/**
 * Example cards for the inner pages, drawn after the app's own screens and
 * filled with example content (each says so). Static markup: they show what
 * a screen holds, the interactive demos live on the landing page.
 */

const DOT = "h-[5px] w-[5px] rounded-full";

/** Upload: a PDF read into the résumé's fields. */
export function UploadCard() {
  const fields = [
    { name: "Contact", detail: "Name, email, phone, links" },
    { name: "Experience", detail: "3 jobs, 14 points" },
    { name: "Education", detail: "2 entries" },
    { name: "Skills", detail: "18 skills" },
  ];
  return (
    <ExampleCard title="Upload">
      <div className="flex items-center gap-sm rounded-[8px] bg-[var(--mist)] px-md py-sm">
        <FilePdf size={22} weight="duotone" className="shrink-0 text-[var(--blue)]" aria-hidden />
        <span className="min-w-0 flex-1 truncate text-[14px] font-medium text-[var(--ink)]">my-resume.pdf</span>
        <span className="text-[12px] text-[var(--slate)]">Read</span>
      </div>
      <ul className="mt-sm divide-y divide-[var(--line)]">
        {fields.map((f) => (
          <li key={f.name} className="flex items-center gap-sm py-[10px] text-[14px]">
            <span aria-hidden className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--blue)] text-white">
              <Check size={9} weight="bold" />
            </span>
            <span className="w-[92px] shrink-0 font-medium text-[var(--ink)]">{f.name}</span>
            <span className="min-w-0 text-[var(--slate)]">{f.detail}</span>
          </li>
        ))}
      </ul>
    </ExampleCard>
  );
}

const REQUIREMENTS: { term: string; weight: "High" | "Medium" | "Low"; status: "stated" | "reworded" | "missing" }[] = [
  { term: "SQL", weight: "High", status: "stated" },
  { term: "Stakeholder reporting", weight: "High", status: "reworded" },
  { term: "Dashboarding", weight: "Medium", status: "missing" },
  { term: "Python", weight: "Low", status: "missing" },
];

const STATUS = {
  stated: "On your résumé",
  reworded: "In your experience, other words",
  missing: "Not on your résumé",
} as const;

/** The JD Analyzer: what the job asks for, how much each matters, and where the résumé stands. */
export function RequirementsCard({ dark = false }: { dark?: boolean }) {
  return (
    <ExampleCard title="JD Analyzer · Data Analyst" dark={dark}>
      <p className={CARD_LABEL}>The job asks for</p>
      <ul className={`mt-[6px] divide-y ${dark ? "divide-[var(--ink-line)]" : "divide-[var(--line)]"}`}>
        {REQUIREMENTS.map((r) => (
          <li key={r.term} className="flex items-center gap-sm py-[10px] text-[14px]">
            {r.status === "missing" ? (
              <MinusCircle size={16} className="shrink-0 text-[var(--slate-2)]" aria-hidden />
            ) : (
              <span aria-hidden className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--blue)] text-white">
                <Check size={9} weight="bold" />
              </span>
            )}
            <span className="min-w-0 flex-1">
              <span className={`block font-medium ${dark ? "text-white" : "text-[var(--ink)]"}`}>{r.term}</span>
              <span className="block text-[12px] text-[var(--slate-2)]">{STATUS[r.status]}</span>
            </span>
            <span className={`shrink-0 text-[12px] font-medium @min-[420px]:text-[13px] ${dark ? "text-[var(--blue-on-dark)]" : "text-[var(--blue)]"}`}>
              {r.weight}
            </span>
          </li>
        ))}
      </ul>
    </ExampleCard>
  );
}

const POINTS: { text: string; kind: string; impact: number; on: boolean }[] = [
  { text: "Produced weekly stakeholder reports on delivery delays, built from SQL queries", kind: "Reworded", impact: 3, on: true },
  { text: "Automated the monthly returns summary for the finance team", kind: "Adds job terms", impact: 2, on: true },
  { text: "Trained 4 new analysts on the reporting process", kind: "Not changed", impact: 1, on: true },
];

/** The review: each point with what happened to it, its impact, and its own switch. */
export function ReviewCard() {
  return (
    <ExampleCard title="Review · Data Analyst">
      <div className="flex items-center justify-between rounded-[8px] bg-[var(--mist)] px-md py-sm">
        <span className="text-[13px] text-[var(--slate)]">Job match estimate</span>
        <span className="flex items-baseline gap-xs">
          <span className={`${FIGURE} text-[13px] text-[var(--slate-2)] line-through`}>61.0</span>
          <ArrowRight size={12} className="text-[var(--slate-2)]" aria-hidden />
          <span className={`${FIGURE} text-[19px] font-semibold text-[var(--ink)]`}>68.4</span>
        </span>
      </div>
      <ul className="mt-sm flex flex-col gap-xs">
        {POINTS.map((p) => (
          <li key={p.text} className="flex items-start gap-sm rounded-[8px] px-xs py-[10px]">
            <span
              aria-hidden
              className={`mt-[2px] flex h-[18px] w-[32px] shrink-0 items-center rounded-full p-[2px] ${p.on ? "justify-end bg-[var(--blue)]" : "bg-[var(--line)]"}`}
            >
              <span className="h-[14px] w-[14px] rounded-full bg-white" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] leading-[1.5] text-[var(--ink)]">{p.text}</span>
              <span className="mt-[4px] flex items-center gap-sm text-[12px] text-[var(--slate)]">
                <span>{p.kind}</span>
                <span aria-label={`Impact ${p.impact} of 3`} className="flex gap-[3px]">
                  {[0, 1, 2].map((i) => (
                    <span key={i} className={`${DOT} ${i < p.impact ? "bg-[var(--blue)]" : "bg-[var(--line)]"}`} />
                  ))}
                </span>
              </span>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-xs border-t border-[var(--line)] pt-sm text-[12px] leading-[1.5] text-[var(--slate)]">
        Every point keeps a Keep original button. Turning one off puts your wording back.
      </p>
    </ExampleCard>
  );
}

/** The ATS checker's answer: the score, its five areas and what to fix. The
 * figures are what a job with no dates, too few numbers and a short-form degree
 * really score (ats_report.py; test_ats_upload_check.py keeps them true),
 * set in the app's own type, not mono: it is a picture of the app. */
const areas = [
  { name: "Can it be read", points: 10, max: 19 },
  { name: "Format", points: 11, max: 11 },
  { name: "Impact", points: 38, max: 45 },
  { name: "Writing", points: 10, max: 13 },
  { name: "Length and sections", points: 12, max: 12 },
];
const score = 81;
/** The same example for the landing page's ATS section. */
export const ATS_EXAMPLE = { score, areas };

export function AtsScoreCard() {
  const round = 2 * Math.PI * 45;
  return (
    <ExampleCard title="my-resume.pdf">
      <div className="flex items-center gap-md @min-[420px]:gap-lg">
        <div role="img" aria-label={`Example ATS score: ${score} out of 100`} className="relative h-[112px] w-[112px] shrink-0 @max-[300px]:h-[92px] @max-[300px]:w-[92px] @min-[420px]:h-[144px] @min-[420px]:w-[144px]">
          <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden>
            <circle cx="50" cy="50" r="45" fill="none" strokeWidth="7" className="stroke-[var(--line)]" />
            <circle
              cx="50" cy="50" r="45" fill="none" strokeWidth="7" strokeLinecap="round"
              strokeDasharray={`${(round * score) / 100} ${round}`} className="stroke-[var(--blue)]"
            />
          </svg>
          <span aria-hidden className="absolute inset-0 flex flex-col items-center justify-center">
            <span className={`${FIGURE} text-[34px] font-bold leading-none tracking-[-0.03em] text-[var(--ink)] @max-[300px]:text-[28px] @min-[420px]:text-[44px]`}>{score}</span>
            <span className="mt-[4px] text-[11px] text-[var(--slate)] @min-[420px]:text-[12px]">of 100</span>
          </span>
        </div>
        <ul className="flex min-w-0 flex-1 flex-col gap-[9px] @min-[420px]:gap-[11px]">
          {areas.map((a) => (
            <li key={a.name}>
              <div className="flex items-baseline justify-between gap-xs text-[12px] text-[var(--ink)] @min-[420px]:text-[13px]">
                <span className="truncate">{a.name}</span>
                <span className={`shrink-0 ${FIGURE} text-[var(--slate)]`}>
                  <span className="font-semibold text-[var(--ink)]">{a.points}</span>/{a.max}
                </span>
              </div>
              <div aria-hidden className="mt-[4px] h-[4px] overflow-hidden rounded-full bg-[var(--line)]">
                <div className="h-full rounded-full bg-[var(--blue)]" style={{ width: `${(100 * a.points) / a.max}%` }} />
              </div>
            </li>
          ))}
        </ul>
      </div>
      <p className={`${CARD_LABEL} mt-lg`}>Fix first</p>
      <div className="mt-sm flex gap-xs rounded-[8px] bg-[var(--mist)] p-sm text-[13px] leading-[1.5] text-[var(--ink)] @min-[420px]:p-md @min-[420px]:text-[14px]">
        <WarningCircle size={16} weight="fill" className="mt-[2px] shrink-0 text-[#b42318]" aria-hidden />
        <div className="min-w-0">
          This job has no dates a parser can read.
          <span className="mt-[2px] block text-[var(--slate)]">Data Analyst, Example Retail</span>
        </div>
      </div>
      <div className="mt-md grid grid-cols-2 gap-sm text-center text-[13px] font-semibold @min-[420px]:text-[14px]" aria-hidden>
        <span className="rounded-full py-[10px] text-[var(--ink)] ring-1 ring-inset ring-[var(--line)]">See what to fix</span>
        <span className="rounded-full bg-[var(--blue)] py-[10px] text-white">Tailor to a job</span>
      </div>
    </ExampleCard>
  );
}

/** The ATS check: the text a parser reads out of the exported PDF, beside what it found. */
export function AtsCheckCard() {
  const read = ["PRIYA SHARMA", "priya@example.com", "EXPERIENCE", "Data Analyst, Example Retail", "Jan 2023 to Present", "Produced weekly stakeholder reports..."];
  return (
    <ExampleCard title="ATS check">
      <div className="grid grid-cols-2 gap-sm">
        <div className="min-w-0 rounded-[8px] bg-[var(--mist)] p-sm @min-[420px]:p-md">
          <p className={CARD_LABEL}>What a parser reads</p>
          <pre className={`${MONO} mt-sm whitespace-pre-wrap break-words text-[11px] leading-[1.7] text-[var(--ink-2)] @min-[420px]:text-[12px]`}>
            {read.join("\n")}
          </pre>
        </div>
        <div className="min-w-0">
          <p className={CARD_LABEL}>Findings</p>
          <ul className="mt-sm flex flex-col gap-xs text-[12px] leading-[1.5] @min-[420px]:text-[13px]">
            <li className="flex gap-xs rounded-[6px] bg-[var(--mist)] px-sm py-xs text-[var(--ink)]">
              <Check size={14} weight="bold" className="mt-[2px] shrink-0 text-[var(--blue)]" aria-hidden />
              Name is the first line
            </li>
            <li className="flex gap-xs rounded-[6px] bg-[var(--mist)] px-sm py-xs text-[var(--ink)]">
              <Check size={14} weight="bold" className="mt-[2px] shrink-0 text-[var(--blue)]" aria-hidden />
              Email and phone came out in the text
            </li>
            <li className="flex gap-xs rounded-[6px] bg-[var(--mist)] px-sm py-xs text-[var(--ink)]">
              <Info size={14} className="mt-[2px] shrink-0 text-[var(--slate)]" aria-hidden />
              <span>
                <span className="font-semibold">Experience 2: </span>Add a start date.
              </span>
            </li>
          </ul>
        </div>
      </div>
    </ExampleCard>
  );
}

/** After the review: the résumé saved with its job, the PDF, the letter and the questions one click on. */
export function SaveExportCard() {
  const next = [
    { label: "Export PDF", note: "1 page", icon: FilePdf },
    { label: "Cover letter", note: "Written from this résumé", icon: PaperPlaneTilt },
    { label: "Interview questions", note: "On request", icon: ArrowRight },
  ];
  return (
    <ExampleCard title="Saved to Data Analyst · Example Retail">
      <div className="flex items-center gap-sm rounded-[8px] bg-[var(--blue-soft)] px-md py-sm text-[14px] text-[var(--ink)]">
        <span aria-hidden className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--blue)] text-white">
          <Check size={11} weight="bold" />
        </span>
        Tailored résumé kept with the job
      </div>
      <ul className="mt-sm divide-y divide-[var(--line)]">
        {next.map(({ label, note, icon: Icon }) => (
          <li key={label} className="flex items-center gap-sm py-[11px] text-[14px]">
            <Icon size={18} className="shrink-0 text-[var(--ink)]" aria-hidden />
            <span className="flex-1 font-medium text-[var(--ink)]">{label}</span>
            <span className="text-[12px] text-[var(--slate)]">{note}</span>
          </li>
        ))}
      </ul>
    </ExampleCard>
  );
}

/** Every status a saved job can carry, in order. */
export const JOB_STATUSES = ["Not Applied", "Applied", "Interview", "Final Round", "Offer", "Accepted", "Rejected"] as const;

export function StatusCard() {
  const current = 2;
  return (
    <ExampleCard title="Job tracking">
      <ol className="flex flex-wrap gap-xs">
        {JOB_STATUSES.map((s, i) => (
          <li
            key={s}
            className={`rounded-full px-sm py-[4px] text-[12px] font-medium ${
              i === current
                ? "bg-[var(--blue)] text-white"
                : i < current
                  ? "bg-[var(--blue-soft)] text-[var(--blue)]"
                  : "bg-[var(--mist)] text-[var(--slate)]"
            }`}
          >
            {s}
          </li>
        ))}
      </ol>
      <div className="mt-md flex items-start gap-sm rounded-[8px] bg-[var(--mist)] p-md text-[14px] leading-[1.5] text-[var(--ink)]">
        <WarningCircle size={18} weight="fill" className="mt-[1px] shrink-0 text-[var(--blue)]" aria-hidden />
        Moved to Interview. Prepare interview questions for this job?
      </div>
    </ExampleCard>
  );
}

/** A cover letter drafted from the résumé saved for the job. */
export function CoverLetterCard() {
  return (
    <ExampleCard title="Cover letter · Data Analyst">
      <div className="rounded-[8px] bg-[var(--mist)] p-md">
        <div className="flex flex-col gap-[7px]">
          <span className="h-[6px] w-[34%] rounded-full bg-[var(--ink)]" />
          <span className="mt-sm h-[5px] w-[92%] rounded-full bg-[var(--line)]" />
          <span className="h-[5px] w-[86%] rounded-full bg-[var(--line)]" />
          <span className="h-[5px] w-[74%] rounded-full bg-[var(--blue)]/40" />
          <span className="mt-sm h-[5px] w-[90%] rounded-full bg-[var(--line)]" />
          <span className="h-[5px] w-[64%] rounded-full bg-[var(--line)]" />
        </div>
      </div>
      <p className="mt-sm text-[13px] leading-[1.5] text-[var(--slate)]">
        Drafted from the résumé saved for this job and the job description, and kept with them.
      </p>
    </ExampleCard>
  );
}
