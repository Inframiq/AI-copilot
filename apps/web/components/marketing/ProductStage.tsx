import { ArrowRight, Check, MinusCircle } from "@phosphor-icons/react/dist/ssr";
import { EXAMPLE_TAG, MONO } from "./cta";

/**
 * The hero's product window: KripaX's tailoring view with a job description
 * beside a résumé. It plays once, in CSS (globals.css, "Landing hero"): the
 * window enters, the job's terms light up, the matching requirements check
 * off, the accepted point is marked, a suggestion for the next point
 * appears and the match estimate rises. Without script or with reduced
 * motion it simply shows the settled state. Example content, labelled so.
 */

const d = (s: number) => ({ animationDelay: `${s}s` });

const REQUIREMENTS = [
  { term: "CI/CD pipelines", weight: "High", met: true },
  { term: "REST APIs", weight: "High", met: true },
  { term: "Cross-team delivery", weight: "Medium", met: true },
  { term: "Kubernetes", weight: "Medium", met: false },
];

/** Starting and settled match estimate. */
const FROM = 58;
const TO = 72;

export function ProductStage() {
  return (
    <div className="relative">
      {/* The light behind the window. */}
      <div
        aria-hidden
        className="pointer-events-none absolute -inset-x-[12%] -top-[18%] bottom-[-6%] bg-[radial-gradient(closest-side,rgba(41,82,255,0.34),transparent)]"
      />

      <figure
        aria-label="Example: KripaX matching a résumé to a job description"
        style={d(0.15)}
        className="kx-stage relative overflow-hidden rounded-[14px] bg-[#0f1218] text-white shadow-[0_0_0_1px_rgba(255,255,255,0.08),0_60px_120px_-40px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.06)]"
      >
        {/* Top bar */}
        <div className="flex h-11 items-center gap-sm border-b border-white/[0.07] px-md sm:h-12 sm:gap-md sm:px-lg lg:pr-[calc(var(--kx-bleed,0px)+8px)]">
          <span className="text-[12px] font-semibold sm:text-[13px]">Tailor</span>
          <span className="truncate text-[12px] text-[var(--slate-2)] sm:text-[13px]">Senior Backend Engineer</span>
          <span className="ml-auto flex shrink-0 items-center gap-sm">
            <span className="hidden text-[12px] text-[#b9bec8] sm:inline">Job match estimate</span>
            <span aria-hidden className="relative h-[4px] w-[56px] overflow-hidden rounded-full bg-white/10 sm:w-[88px]">
              <span
                className="kx-grow absolute inset-y-0 left-0 rounded-full bg-[var(--blue)]"
                style={{ width: `${TO}%`, ["--kx-from" as string]: FROM / TO, ...d(1.75) }}
              />
            </span>
            <span className={`${MONO} text-[13px] font-medium tabular-nums sm:text-[14px]`}>{TO}</span>
            <span
              className={`kx-pop ${MONO} rounded-full bg-[var(--blue)]/20 px-[6px] py-px text-[10px] text-[var(--blue-on-dark)] sm:text-[11px]`}
              style={d(2.1)}
            >
              +{TO - FROM}
            </span>
          </span>
        </div>

        <div className="grid grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:pr-[calc(var(--kx-bleed,0px)-16px)]">
          {/* The job description */}
          <div className="border-r border-white/[0.07] p-sm sm:p-lg">
            <div className="hidden items-center justify-between gap-xs sm:flex">
              <p className={`${MONO} text-[11px] uppercase tracking-[0.14em] text-[var(--slate-2)]`}>Job description</p>
              <span className={`${EXAMPLE_TAG} hidden text-[var(--slate-2)] sm:inline`}>Example</span>
            </div>
            <p className="mt-sm hidden text-[13px] leading-[1.7] text-[#b9bec8] sm:block">
              You will own our{" "}
              <span className="kx-mark px-[2px] text-white" style={d(0.8)}>CI/CD pipelines</span>, design{" "}
              <span className="kx-mark px-[2px] text-white" style={d(0.95)}>REST APIs</span> for partner teams and lead{" "}
              <span className="kx-mark px-[2px] text-white" style={d(1.1)}>cross-team delivery</span>. Experience with{" "}
              <span className="text-white">Kubernetes</span> is a plus.
            </p>
            <p className={`${MONO} text-[9px] uppercase tracking-[0.14em] text-[var(--slate-2)] sm:mt-lg sm:text-[11px]`}>The job asks for</p>
            <ul className="mt-[6px] divide-y divide-white/[0.06]">
              {REQUIREMENTS.map((r, i) => (
                <li key={r.term} className="flex items-center gap-[6px] py-[6px] text-[10px] sm:gap-sm sm:py-[9px] sm:text-[13px]">
                  {r.met ? (
                    <span
                      aria-hidden
                      className="kx-light flex h-[13px] w-[13px] shrink-0 items-center justify-center rounded-full bg-[var(--blue)] sm:h-4 sm:w-4"
                      style={d(1.0 + i * 0.12)}
                    >
                      <Check size={9} weight="bold" />
                    </span>
                  ) : (
                    <MinusCircle size={15} className="shrink-0 text-[var(--slate-2)]" aria-hidden />
                  )}
                  <span className={`min-w-0 flex-1 truncate ${r.met ? "text-white" : "text-[#b9bec8]"}`}>
                    {r.term}
                    <span className="sr-only">{r.met ? ", shown on the résumé" : ", not on the résumé"}</span>
                  </span>
                  <span className={`${MONO} hidden text-[10px] uppercase tracking-[0.08em] text-[var(--blue-on-dark)] sm:inline`}>{r.weight}</span>
                </li>
              ))}
            </ul>
            <p className="kx-pop mt-[6px] text-[9px] leading-snug text-[var(--slate-2)] sm:mt-sm sm:text-[12px]" style={d(1.55)}>
              Kubernetes is not on the résumé, so it is left out.
            </p>
          </div>

          {/* The résumé */}
          <div className="relative bg-white/[0.02] p-sm sm:p-lg">
            <div className="rounded-[4px] bg-white p-sm text-[var(--ink)] shadow-[0_20px_40px_-20px_rgba(0,0,0,0.6)] sm:p-lg">
              <div aria-hidden className="flex flex-col gap-[5px]">
                <span className="block h-[7px] w-[44%] rounded-full bg-[var(--ink)] sm:h-[9px]" />
                <span className="block h-[4px] w-[64%] rounded-full bg-[var(--line)] sm:h-[5px]" />
              </div>
              <p className={`${MONO} mt-sm text-[8px] uppercase tracking-[0.14em] text-[var(--slate-2)] sm:mt-md sm:text-[10px]`}>Experience</p>
              <p className="mt-[3px] text-[10px] font-semibold sm:text-[13px]">Backend Engineer, 2021 to present</p>
              <ul className="mt-[6px] flex flex-col gap-[6px] text-[10px] leading-[1.5] sm:gap-[9px] sm:text-[13px]">
                <li className="relative pl-[9px] sm:pl-[12px]">
                  <span aria-hidden className="kx-pop absolute bottom-[2px] left-0 top-[2px] w-[2px] rounded-full bg-[var(--blue)]" style={d(1.35)} />
                  Built{" "}
                  <span className="kx-mark px-[2px] text-[var(--blue)]" style={{ ...d(1.35), ["--kx-mark" as string]: "var(--blue-soft)" }}>
                    CI/CD pipelines
                  </span>{" "}
                  that cut release time from 2 hours to 15 minutes
                </li>
                <li className="relative rounded-[3px] pl-[9px] outline-dashed outline-1 outline-offset-2 outline-[var(--blue)]/50 sm:pl-[12px]">
                  Wrote backend services and APIs used by the mobile app and partner integrations
                </li>
                <li className="pl-[9px] text-[#4a505b] sm:pl-[12px]">Worked with product to plan quarterly engineering priorities</li>
              </ul>
              <p className="mt-sm text-[10px] font-semibold sm:mt-md sm:text-[13px]">Software Engineer, 2018 to 2021</p>
              <div aria-hidden className="mt-[6px] flex flex-col gap-[6px] sm:gap-[8px]">
                <span className="block h-[4px] w-[92%] rounded-full bg-[var(--mist)] sm:h-[5px]" />
                <span className="block h-[4px] w-[78%] rounded-full bg-[var(--mist)] sm:h-[5px]" />
                <span className="block h-[4px] w-[86%] rounded-full bg-[var(--mist)] sm:h-[5px]" />
                <span className="block h-[4px] w-[64%] rounded-full bg-[var(--mist)] sm:h-[5px]" />
              </div>
            </div>

            {/* The suggestion for the dashed point */}
            <div
              className="kx-pop relative mt-sm rounded-[8px] bg-[var(--ink)] p-sm shadow-[0_0_0_1px_rgba(125,153,255,0.35),0_30px_60px_-20px_rgba(0,0,0,0.9)] sm:absolute sm:-left-[4%] sm:bottom-[4%] sm:mt-0 sm:w-[84%] sm:p-md"
              style={d(1.85)}
            >
              <div className="flex items-center gap-xs">
                <span className={`${MONO} text-[8px] uppercase tracking-[0.14em] text-[var(--slate-2)] sm:text-[10px]`}>Suggested</span>
                <span className="ml-auto flex items-center gap-[5px] text-[9px] font-medium text-[var(--blue-on-dark)] sm:text-[11px]">
                  <span aria-hidden className="flex gap-[2px]">
                    {[0, 1, 2].map((i) => (
                      <span key={i} className="h-[4px] w-[4px] rounded-full bg-[var(--blue-on-dark)]" />
                    ))}
                  </span>
                  High impact
                </span>
              </div>
              <p className="mt-[6px] text-[10px] leading-[1.5] text-white sm:text-[13px]">
                Designed and shipped{" "}
                <span className="kx-mark px-[2px] text-[var(--blue-on-dark)]" style={d(2.05)}>REST APIs</span> used by the
                mobile app and partner integrations
              </p>
              <div className="mt-[8px] flex items-center gap-sm sm:mt-sm">
                <span className="inline-flex items-center gap-[4px] rounded-full bg-[var(--blue)] px-sm py-[3px] text-[9px] font-semibold sm:text-[12px]">
                  Use this <ArrowRight size={10} weight="bold" aria-hidden />
                </span>
                <span className="text-[9px] text-[#b9bec8] sm:text-[12px]">Keep original</span>
              </div>
            </div>
          </div>
        </div>
      </figure>
    </div>
  );
}
