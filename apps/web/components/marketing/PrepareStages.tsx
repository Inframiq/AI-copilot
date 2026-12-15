"use client";
import { useState } from "react";
import { Check } from "@phosphor-icons/react";
import { EXAMPLE_TAG, LABEL } from "./cta";
import { JOB_STATUSES } from "./site/examples";

/**
 * After applying, in three parts: the questions, the job's status and the
 * gaps. The list says what each is; the panel shows it, with example
 * content. The status panel works: moving the job to Interview brings up the
 * offer to prepare, as it does in the app.
 */
const STAGES = [
  { name: "Interview prep", text: "Questions from the job and your résumé, each with a suggested answer and a likely follow-up.", Panel: Questions },
  { name: "Job tracking", text: "Every saved job keeps its status. Move one to Interview and KripaX offers to prepare you.", Panel: Tracking },
  { name: "Learning Path", text: "Skills a job asks for that your résumé does not show, kept as a plan.", Panel: Learning },
];

export function PrepareStages() {
  const [index, setIndex] = useState(0);
  const { Panel, name, text } = STAGES[index];
  return (
    <div className="grid gap-md md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-[calc(var(--columns)*0.9)]">
      <div role="group" aria-label="After the application" className="grid grid-cols-3 gap-[6px] md:grid-cols-1 md:gap-0">
        {STAGES.map((s, i) => (
          <button
            key={s.name}
            type="button"
            aria-pressed={i === index}
            onClick={() => setIndex(i)}
            className={`group relative min-h-[52px] border-t-2 pt-sm text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] md:border-l-2 md:border-t-0 md:py-md md:pl-md lg:py-lg lg:pl-lg ${
              i === index ? "border-[var(--blue)]" : "border-[#d4d4d4] hover:border-[var(--slate)]"
            }`}
          >
            <span className={`block text-[14px] font-semibold tracking-[-0.01em] transition-colors sm:text-[18px] lg:text-[22px] ${i === index ? "text-[var(--ink)]" : "text-[var(--slate)] group-hover:text-[var(--ink)]"}`}>
              {s.name}
            </span>
            <span className="mt-[6px] block max-w-[26rem] text-[16px] leading-[1.55] text-[var(--slate)] max-md:hidden md:max-lg:text-[14px]">{s.text}</span>
          </button>
        ))}
      </div>
      <p className="text-[15px] leading-[1.55] text-[var(--slate)] md:hidden">{text}</p>

      <div key={name} className="kx-fade min-h-[400px] rounded-[18px] bg-white p-md ring-1 ring-inset ring-[var(--line)] sm:p-lg lg:min-h-[512px] lg:p-xl">
        <div className="flex items-center justify-between gap-sm border-b border-[var(--line)] pb-md">
          <span className="text-[14px] font-semibold text-[var(--ink)]">{index === 1 ? "Saved jobs" : index === 2 ? "Learning Path" : "Data Analyst, Example Foods"}</span>
          <span className={`${EXAMPLE_TAG} text-[var(--slate)]`}>Example</span>
        </div>
        <Panel />
      </div>
    </div>
  );
}

function Questions() {
  return (
    <ol className="divide-y divide-[var(--line)]">
      <li className="py-lg">
        <p className={`${LABEL} text-[var(--slate)]`}>Where you overlap</p>
        <p className="mt-[6px] text-[16px] font-semibold leading-[1.45] text-[var(--ink)] sm:text-[19px]">
          Walk us through a SQL query behind your weekly delay reports. How did you check the numbers?
        </p>
        <p className="mt-sm text-[14px] leading-[1.55] text-[var(--slate)] sm:text-[15px]">
          <span className="font-medium text-[var(--ink)]">Likely follow-up:</span> What did the operations team do with the report?
        </p>
      </li>
      <li className="pt-lg">
        <p className={`${LABEL} text-[var(--blue)]`}>From a gap: Dashboarding</p>
        <p className="mt-[6px] text-[16px] font-semibold leading-[1.45] text-[var(--ink)] sm:text-[19px]">
          How would you turn a weekly report into a dashboard the team checks every day?
        </p>
        <div className="mt-md rounded-[10px] bg-[var(--mist)] p-md text-[14px] leading-[1.55] text-[var(--ink)] sm:text-[15px]">
          <p className={`${LABEL} mb-[4px] text-[var(--slate)]`}>Suggested answer</p>
          I have not built a dashboard yet. I do write the queries behind our weekly delay report, so I would start from those and ask the
          team which figures they need each day.
        </div>
      </li>
    </ol>
  );
}

function Tracking() {
  const [status, setStatus] = useState<string>("Interview");
  const jobs = [
    { title: "Data Analyst", company: "Example Foods", status },
    { title: "Operations Analyst", company: "Example Logistics", status: "Applied" },
    { title: "Analytics Engineer", company: "Example Health", status: "Not Applied" },
  ];
  return (
    <>
      <ul className="divide-y divide-[var(--line)]">
        {jobs.map((j, i) => (
          <li key={j.title} className="py-md">
            <div className="flex items-center justify-between gap-md">
              <span className="min-w-0">
                <span className="block truncate text-[16px] font-semibold text-[var(--ink)]">{j.title}</span>
                <span className="block truncate text-[13px] text-[var(--slate)] sm:text-[14px]">{j.company}</span>
              </span>
              <span className={`shrink-0 text-[14px] font-semibold ${i === 0 ? "text-[var(--blue)]" : "text-[var(--slate)]"}`}>{j.status}</span>
            </div>
            {i === 0 && (
              <div role="group" aria-label="Status of the Data Analyst job" className="mt-md flex flex-wrap gap-[6px]">
                {JOB_STATUSES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={s === status}
                    onClick={() => setStatus(s)}
                    className={`min-h-[36px] rounded-[8px] px-[11px] text-[13px] font-medium ring-1 ring-inset transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] ${
                      s === status ? "bg-[var(--blue)] text-white ring-[var(--blue)]" : "text-[var(--ink)] ring-[var(--line)] hover:ring-[var(--ink)]"
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
      <div className="kx-collapse" data-open={status === "Interview"} aria-hidden={status !== "Interview"}>
        <p className="rounded-[10px] bg-[var(--blue-soft)] px-md text-[14px] leading-[1.5] text-[var(--ink)] sm:text-[15px]">
          <span className="block py-md">Data Analyst moved to Interview. Prepare for this interview?</span>
        </p>
      </div>
    </>
  );
}

function Learning() {
  const items = [
    { skill: "Dashboarding", from: "Data Analyst", status: "Learning" },
    { skill: "Python", from: "Data Analyst", status: "Not started" },
    { skill: "Forecasting", from: "Operations Analyst", status: "Not started" },
    { skill: "dbt", from: "Analytics Engineer", status: "Done" },
  ];
  return (
    <ul className="divide-y divide-[var(--line)]">
      {items.map((it) => (
        <li key={it.skill} className="flex items-center gap-md py-[16px]">
          <span
            aria-hidden
            className={`flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full ${
              it.status === "Done" ? "bg-[var(--ink)] text-white" : it.status === "Learning" ? "border-[6px] border-[var(--blue)]" : "border border-[var(--slate-2)]"
            }`}
          >
            {it.status === "Done" && <Check size={12} weight="bold" />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[16px] font-semibold text-[var(--ink)]">{it.skill}</span>
            <span className="block text-[13px] text-[var(--slate)] sm:text-[14px]">Asked for by {it.from}</span>
          </span>
          <span className={`shrink-0 text-[14px] font-semibold ${it.status === "Learning" ? "text-[var(--blue)]" : "text-[var(--slate)]"}`}>{it.status}</span>
        </li>
      ))}
    </ul>
  );
}
