import { Check } from "@phosphor-icons/react";

/** What is being done. Each keeps what the ones before it left behind. */
export type TailoringMoment = "read" | "match" | "rewrite" | "check" | "score";
const ORDER: TailoringMoment[] = ["read", "match", "rewrite", "check", "score"];

/** What a run changes: its points, its headline and skills, or points it adds. */
export type TailoringTarget = "points" | "headline" | "new";

/** The job's lines, its keyword in the middle: [before, keyword, after]. */
const JOB = [
  ["Own weekly ", "reporting", ""],
  ["Support ", "project planning", ""],
  ["Manage ", "client communication", ""],
  ["Keep ", "budget tracking", " accurate"],
] as const;

/** A sample résumé's points: as they were, and reworded around the keyword. */
const POINTS = [
  { was: "Did the weekly reports", now: ["Prepared weekly ", "reporting", " for managers"] },
  { was: "Helped with planning projects", now: ["Supported ", "project planning", " across teams"] },
  { was: "Talked to clients about updates", now: ["Handled ", "client communication", " on progress"] },
  { was: "Looked after the budget sheet", now: ["Maintained ", "budget tracking", " records"] },
] as const;

const SKILLS = ["Reporting", "Scheduling", "Client communication", "Budget tracking"];

/** Seconds one line takes to be rewritten. */
const SLOT = 2.6;

/**
 * The tailoring wait, as a document being worked on: a job description beside
 * a résumé. The job's keywords are picked out, found in the résumé, its lines
 * reworded one at a time, then checked and scored. A fixed sample, not the
 * user's own text: nothing here is live, and the steps beside it say the same
 * in words. Sized in em from its own width, so it scales as one picture.
 */
export function TailoringScene({ moment, target = "points", className = "" }: { moment: TailoringMoment; target?: TailoringTarget; className?: string }) {
  const at = ORDER.indexOf(moment);
  const writing = moment === "rewrite";
  const written = at > 2;
  const rows = target === "new" ? POINTS.slice(0, 2).map((p) => ({ ...p, added: false })).concat(POINTS.slice(2).map((p) => ({ ...p, added: true }))) : POINTS.map((p) => ({ ...p, added: false }));
  const changes = (i: number) => target === "points" || (target === "new" && i >= 2);
  const turn = (i: number) => (target === "new" ? i - 2 : i) * SLOT + 0.3;

  return (
    <div aria-hidden="true" data-moment={moment} className={`[container-type:inline-size] ${className}`}>
      <div className="relative h-[39.5em] w-[52em] select-none text-[#16181d]" style={{ fontSize: "calc(100cqw / 52)" }}>
        {/* The résumé */}
        <div className="absolute right-0 top-0 h-[39.5em] w-[32em] overflow-hidden rounded-[0.9em] bg-white px-[2.4em] pt-[2.6em] shadow-[0_2em_4em_-1em_rgba(3,10,40,0.55)]">
          <p className="h-[1.1em] w-[11em] rounded-full bg-[#16181d]" />
          <div className="mt-[0.9em] flex h-[1.5em] items-center text-[1.15em] font-medium leading-none text-[#5c6270]">
            {target === "headline" && at >= 2
              ? <Line was="Team member" now={["", "Project Coordinator", ""]} writing={writing} delay={0.3} />
              : <span>Team member</span>}
          </div>

          <Heading>Experience</Heading>
          <p className="mt-[0.9em] h-[0.7em] w-[14em] rounded-full bg-[#c9ced9]" />
          <ul className="mt-[0.9em] flex flex-col gap-[0.35em]">
            {rows.map(({ was, now, added }, i) => {
              const live = changes(i) && at >= 2;
              if (added && !live) return null;
              return (
                <li key={was} className="relative flex h-[2.3em] items-center gap-[0.7em] text-[1.12em] leading-none">
                  {writing && live && <span className="tl-focus absolute -inset-x-[0.8em] inset-y-0 rounded-[0.4em] bg-[#eef2ff] shadow-[inset_0.2em_0_0_#2952ff]" style={{ animationDelay: `${turn(i)}s` }} />}
                  <span className="relative h-[0.35em] w-[0.35em] shrink-0 rounded-full bg-[#8a909d]" />
                  {live ? <Line was={added ? "" : was} now={now} writing={writing} delay={turn(i)} /> : <span className="relative whitespace-nowrap text-[#4a505d]">{was}</span>}
                  {at >= 3 && changes(i) && (
                    <span
                      className={`absolute right-0 grid h-[1.4em] w-[1.4em] place-items-center rounded-full bg-[#12885f] text-white ${moment === "check" ? "tl-pop" : ""}`}
                      style={{ animationDelay: `${0.6 + (target === "new" ? i - 2 : i) * 1.4}s` }}
                    >
                      <Check weight="bold" className="h-[0.85em] w-[0.85em]" />
                    </span>
                  )}
                </li>
              );
            })}
          </ul>

          <Heading>Skills</Heading>
          <div className="mt-[1em] flex flex-wrap gap-[0.6em]">
            {SKILLS.map((skill, i) => {
              const asked = i !== 1 && at >= 1;
              return (
                <span key={skill} className="relative overflow-hidden rounded-[0.5em] bg-[#f0f2f6] px-[0.8em] py-[0.55em] text-[0.98em] font-medium leading-none text-[#4a505d]">
                  {skill}
                  {asked && (
                    <span className={`absolute inset-0 bg-[#2952ff] px-[0.8em] py-[0.55em] text-white ${moment === "match" ? "tl-appear" : ""}`} style={{ animationDelay: `${0.7 + i * 0.7}s` }}>{skill}</span>
                  )}
                </span>
              );
            })}
          </div>
          <p className="mt-[1.8em] h-[0.7em] w-[24em] rounded-full bg-[#e6e9ef]" />
          <p className="mt-[0.8em] h-[0.7em] w-[19em] rounded-full bg-[#e6e9ef]" />

          {/* A light going over it: to find what matches, and again to check */}
          {(moment === "match" || moment === "check") && <Light tone={moment === "check" ? "check" : "find"} />}
        </div>

        {/* The job description */}
        <div className="absolute left-0 top-0 w-[18.5em] overflow-hidden rounded-[0.9em] bg-white px-[1.5em] py-[1.8em] shadow-[0_1.6em_3.4em_-0.6em_rgba(3,10,40,0.6)]">
          <p className="text-[1.15em] font-semibold leading-none">Job description</p>
          <p className="mt-[1em] h-[0.65em] w-[9em] rounded-full bg-[#d3d8e2]" />
          <ul className="mt-[1.5em] flex flex-col gap-[1.15em]">
            {JOB.map(([before, word, after], i) => (
              <li key={word} className="whitespace-nowrap text-[1.02em] leading-none text-[#4a505d]">
                {before}
                <mark className={`tl-mark rounded-[0.2em] text-inherit ${at === 0 ? "" : "tl-marked"}`} style={{ animationDelay: `${0.6 + i * 0.8}s` }}>{word}</mark>
                {after}
              </li>
            ))}
          </ul>
          <p className="mt-[1.6em] h-[0.65em] w-[14em] rounded-full bg-[#e6e9ef]" />
          <p className="mt-[0.8em] h-[0.65em] w-[11em] rounded-full bg-[#e6e9ef]" />
          {at === 0 && <Light tone="find" />}
        </div>

        {moment === "score" && (
          <div className="tl-rise absolute bottom-0 left-0 flex w-[18.5em] items-center gap-[1.1em] rounded-[0.9em] bg-white py-[1.2em] pl-[1.3em] pr-[1.9em] shadow-[0_1.6em_3.4em_-0.6em_rgba(3,10,40,0.6)]">
            <svg viewBox="0 0 48 48" className="h-[4.6em] w-[4.6em]">
              <circle cx="24" cy="24" r="19" fill="none" stroke="#e6e9ef" strokeWidth="6" />
              <circle className="tl-ring" cx="24" cy="24" r="19" pathLength={1} fill="none" stroke="#2952ff" strokeWidth="6" strokeLinecap="round" transform="rotate(-90 24 24)" />
            </svg>
            <span className="text-[1.15em] font-semibold leading-none">JD match</span>
          </div>
        )}
      </div>
    </div>
  );
}

function Heading({ children }: { children: string }) {
  return (
    <p className="mt-[1.7em] border-b border-[#dfe3ea] pb-[0.6em] text-[1.1em] font-semibold leading-none">{children}</p>
  );
}

/** One line: what it said struck through, then the new wording written in. */
function Line({ was, now: [before, word, after], writing, delay }: { was: string; now: readonly [string, string, string]; writing: boolean; delay: number }) {
  const text = (
    <>
      {before}
      <span className="font-semibold text-[#2952ff]">{word}</span>
      {after}
    </>
  );
  if (!writing) return <span className="relative whitespace-nowrap">{text}</span>;
  const starts = delay + (was ? 0.75 : 0.2);
  return (
    <span className="relative whitespace-nowrap">
      {was && (
        <span className="tl-was absolute left-0 top-[0.3em] text-[#4a505d]" style={{ animationDelay: `${delay + 0.5}s` }}>
          {was}
          <span className="tl-strike absolute inset-x-0 top-1/2 h-[0.1em] bg-[#c2413a]" style={{ animationDelay: `${delay + 0.1}s` }} />
        </span>
      )}
      <span className="tl-now inline-block py-[0.3em]" style={{ animationDelay: `${starts}s` }}>{text}</span>
      <span className="tl-caret absolute inset-0" style={{ animationDelay: `${starts}s` }}>
        <span className="absolute right-0 top-1/2 h-[1.4em] w-[0.14em] -translate-y-1/2 bg-[#2952ff]" />
      </span>
    </span>
  );
}

function Light({ tone }: { tone: "find" | "check" }) {
  const line = tone === "check" ? "border-[#12885f]/40 to-[#12885f]/15" : "border-[#2952ff]/40 to-[#2952ff]/15";
  return (
    <span className="tl-light absolute inset-0">
      <span className={`absolute inset-x-0 bottom-0 h-[5em] border-b-[0.2em] bg-gradient-to-b from-transparent ${line}`} />
    </span>
  );
}
