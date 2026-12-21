import { Certificate, Check, Minus } from "@phosphor-icons/react";

export const verdictFor = (score: number) =>
  score >= 80 ? "Strong fit" : score >= 60 ? "Good fit" : "Needs tailoring";

/**
 * An analysis in one look: the score, what it means, and how far it is from
 * the next band, on a scale with the bands marked. The one dark surface on
 * the JD pages, so the result is what is seen first.
 */
export function MatchVerdict({ score, matched, missing, of = "skills" }: {
  score: number;
  matched: number;
  missing: number;
  /** What the two numbers count. */
  of?: string;
}) {
  const total = matched + missing;
  const next =
    score < 60 ? `${60 - score} points to a good fit` : score < 80 ? `${80 - score} points to a strong fit` : null;
  return (
    <div className="rounded-xl bg-on-primary-fixed p-md text-white sm:p-lg">
      <div className="flex items-end justify-between gap-md">
        <div className="min-w-0">
          {/* Says what the number measures: the résumé against this JD. */}
          <p className="text-label-sm font-normal text-white/75">Résumé match</p>
          <p className="mt-0.5 font-display text-[22px] font-semibold leading-tight tracking-[-0.02em] sm:text-[26px]">
            {verdictFor(score)}
          </p>
        </div>
        <p className="tabular shrink-0 font-display text-[44px] font-semibold leading-[0.85] tracking-[-0.04em] sm:text-[56px]">
          {`${score}%`}
        </p>
      </div>

      <div aria-hidden className="relative mt-lg">
        <div className="flex gap-1">
          {[
            [0, 60],
            [60, 80],
            [80, 100],
          ].map(([from, to]) => (
            <span key={from} className="h-2 overflow-hidden rounded-full bg-white/15" style={{ flex: to - from }}>
              <span
                className="jd-fill block h-full rounded-full bg-[#7fe3a6]"
                style={{ width: `${Math.max(0, Math.min(100, ((score - from) / (to - from)) * 100))}%` }}
              />
            </span>
          ))}
        </div>
      </div>
      <div className="mt-sm flex flex-wrap justify-between gap-x-md text-label-sm font-normal text-white/75">
        <span className="tabular">{total > 0 ? `${matched} of ${total} ${of} matched` : "No skills found"}</span>
        {next && <span className="tabular">{next}</span>}
      </div>
    </div>
  );
}

/** The skills of one kind, as the highlighter marks them in the posting. */
export function SkillGroup({
  kind,
  skills,
  action,
}: {
  kind: "matched" | "missing";
  skills: string[];
  action?: (skill: string) => React.ReactNode;
}) {
  const have = kind === "matched";
  const Icon = have ? Check : Minus;
  return (
    <div className="flex min-w-0 flex-col gap-sm">
      <h3 className="flex items-center gap-1.5 text-label-md font-semibold text-on-surface">
        <span
          aria-hidden
          className={`grid h-5 w-5 place-items-center rounded-md ${have ? "jd-chip-have" : "jd-chip-need"}`}
        >
          <Icon size={12} weight="bold" />
        </span>
        {have ? "Matched" : "Not matched"}
        <span className="tabular font-normal text-on-surface-variant">{skills.length}</span>
      </h3>
      {skills.length > 0 ? (
        <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
          {skills.map((skill) => (
            <span
              key={skill}
              className={`flex items-center gap-xs rounded-md py-0.5 text-label-sm font-medium ${
                have ? "jd-chip-have" : "jd-chip-need"
              } ${action ? "pl-sm pr-1" : "px-sm"}`}
            >
              {skill}
              {action?.(skill)}
            </span>
          ))}
        </div>
      ) : (
        <p className="text-body-sm text-on-surface-variant">{have ? "None yet." : "None - full coverage."}</p>
      )}
    </div>
  );
}

/** The certifications the job asks for, apart from its skills: each is held
 * or it isn't, and none is offered as a skill to add. Nothing without any. */
export function CertificationGroup({
  held,
  missing,
  action,
}: {
  held: string[];
  missing: string[];
  action?: (name: string) => React.ReactNode;
}) {
  if (held.length + missing.length === 0) return null;
  return (
    <div className="flex min-w-0 flex-col gap-sm">
      <h3 className="flex items-center gap-1.5 text-label-md font-semibold text-on-surface">
        <span aria-hidden className="grid h-5 w-5 place-items-center rounded-md bg-surface-container text-on-surface-variant">
          <Certificate size={13} />
        </span>
        Certifications
        <span className="tabular font-normal text-on-surface-variant">{`${held.length} of ${held.length + missing.length} on the resume`}</span>
      </h3>
      <ul className="flex flex-wrap gap-1.5">
        {[...held.map((name) => ({ name, has: true })), ...missing.map((name) => ({ name, has: false }))].map(({ name, has }) => (
          <li
            key={name}
            className={`flex items-center gap-xs rounded-md py-0.5 text-label-sm font-medium ${
              has ? "jd-chip-have px-sm" : `jd-chip-need ${action ? "pl-sm pr-1" : "px-sm"}`
            }`}
          >
            {name}
            <span className="sr-only">{has ? " (on the resume)" : " (not on the resume)"}</span>
            {!has && action?.(name)}
          </li>
        ))}
      </ul>
      <p className="text-caption font-normal text-on-surface-variant">
        Asked for in this job. Tailoring can add the ones you hold.
      </p>
    </div>
  );
}

/** A saved job's score at the head of its row. */
export function ScoreRing({ score }: { score: number | null | undefined }) {
  const color =
    score == null ? "" : score >= 80 ? "stroke-success" : score >= 60 ? "stroke-primary" : "stroke-[#e0952c]";
  return (
    <span
      className="relative grid h-11 w-11 shrink-0 place-items-center"
      title={score == null ? "Not scored yet" : `ATS score ${score}%`}
    >
      <svg aria-hidden viewBox="0 0 44 44" className="absolute inset-0 -rotate-90" fill="none" strokeWidth={3.5}>
        <circle cx="22" cy="22" r="19.5" className="stroke-surface-container-high" />
        {score != null && score > 0 && (
          <circle
            cx="22"
            cy="22"
            r="19.5"
            pathLength={100}
            strokeDasharray={`${score} 100`}
            strokeLinecap="round"
            className={color}
          />
        )}
      </svg>
      <span className="tabular text-label-sm font-semibold text-on-surface">
        {score == null ? (
          <span aria-hidden>-</span>
        ) : (
          <>
            <span className="sr-only">ATS score </span>
            {score}
          </>
        )}
      </span>
    </span>
  );
}
