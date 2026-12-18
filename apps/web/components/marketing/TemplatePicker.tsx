"use client";
import { useState } from "react";
import Image from "next/image";
import { RESUME_TEMPLATES, TEMPLATE_SET_LABELS, templatesInSet, type TemplateSet } from "@/lib/resume-templates";
import { H3, LEAD } from "./cta";
import { Segmented } from "./Segmented";

const SETS = Object.values(TEMPLATE_SET_LABELS);
const setFor = (label: string) => (Object.keys(TEMPLATE_SET_LABELS) as TemplateSet[]).find((k) => TEMPLATE_SET_LABELS[k] === label)!;

/**
 * Every template by name, and the real page of whichever is chosen (the
 * Builder's own preview images), with the letter that goes with it.
 */
export function TemplatePicker() {
  const [id, setId] = useState<string>("ats_standard");
  const chosen = RESUME_TEMPLATES.find((t) => t.id === id)!;

  return (
    <div className="grid grid-cols-1 gap-[36px] md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:items-center md:gap-[calc(var(--columns)*0.9)]">
      <div>
        <h3 className={`${H3} text-[var(--ink)]`}>Build the résumé. Then the letter.</h3>
        <p className={`${LEAD} mt-md text-[var(--slate)] sm:hidden`}>
          {RESUME_TEMPLATES.length} templates, exported to PDF, and a cover letter to go with each.
        </p>
        <p className={`${LEAD} mt-md text-[var(--slate)] max-sm:hidden`}>
          {RESUME_TEMPLATES.length} templates for students and working professionals, exported to PDF. Cover letters are drafted from your
          résumé and the job, and kept with it.
        </p>

        <Segmented
          label="Template set"
          options={SETS}
          value={TEMPLATE_SET_LABELS[chosen.set]}
          onChange={(label) => setId(setFor(label) === "professional" ? "ats_standard" : "student_clean")}
          className="mt-lg max-w-[400px]"
        />
        {/* Phones: the real pages themselves, one swipe at a time. */}
        <ul aria-label="Templates" className="-mx-gutter mt-lg flex snap-x snap-mandatory scroll-px-gutter gap-md overflow-x-auto px-gutter pb-md scrollbar-none sm:hidden">
          {templatesInSet(chosen.set).map((t) => (
            <li key={t.id} className="w-[64%] shrink-0 snap-start">
              <div className="relative aspect-[834/1179] overflow-hidden rounded-[10px] bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.07),0_18px_36px_-22px_rgba(0,0,0,0.35)]">
                <Image src={`/resume-templates/${t.id}.png`} alt={`${t.label} résumé template`} fill sizes="64vw" className="object-cover object-top" />
              </div>
              <p className="mt-sm text-[14px] font-semibold text-[var(--ink)]">{t.label}</p>
            </li>
          ))}
        </ul>
        {/* Tall enough for the larger set, so the page does not move when the sets change. */}
        <div className="mt-md max-sm:hidden lg:min-h-[210px]">
          {/* Phones: one row that scrolls sideways, not four rows of chips. */}
          <div
            role="group"
            aria-label="Template"
            className="-mx-gutter flex gap-[6px] overflow-x-auto scroll-px-gutter px-gutter pb-[2px] scrollbar-none sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0"
          >
            {templatesInSet(chosen.set).map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={t.id === id}
                onClick={() => setId(t.id)}
                className={`min-h-[40px] shrink-0 rounded-[8px] px-[13px] text-[13px] font-medium ring-1 ring-inset transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] sm:text-[14px] ${
                  t.id === id ? "bg-[var(--ink)] text-white ring-[var(--ink)]" : "text-[var(--ink)] ring-[var(--line)] hover:ring-[var(--ink)]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <p aria-live="polite" className="mt-md min-h-[3em] text-[14px] leading-[1.5] text-[var(--slate)] max-sm:sr-only">

            <span className="font-semibold text-[var(--ink)]">{chosen.label}.</span> {chosen.description}
          </p>
        </div>
      </div>

      <div className="@container relative aspect-[5/4] overflow-hidden rounded-[18px] bg-[var(--mist)] max-sm:hidden md:aspect-[10/11]
 lg:aspect-auto lg:h-[536px] 3xl:h-[620px]">
        {/* A desk behind the two pages; its leaves show above the letter */}
        <Image src="/photos/desk-with-leaves.jpg" alt="" fill sizes="(min-width: 1680px) 730px, (min-width: 1240px) 612px, (min-width: 768px) 50vw, 100vw" className="object-cover object-right-top" />
        {/* The letter, behind and to the right */}
        <div aria-hidden className="absolute right-[5%] top-[24%] aspect-[834/1179] w-[56%] rounded-[4px] bg-white px-[4%] pt-[6%] font-[Georgia,'Times_New_Roman',serif] text-[1.9cqw] leading-[1.6] text-[#333] shadow-[0_0_0_1px_rgba(0,0,0,0.07)]">
          <div className="pl-[51%]">
            <p className="font-bold text-black">Ada Lovelace</p>
            <p className="mt-[8%]">Dear Hiring Manager,</p>
            <p className="mt-[8%]">I am applying for the Senior Compiler Engineer role.</p>
            <p className="mt-[8%]">At Analytical Engine Co I designed the first compiler backend, which cut build times by 40%, and led a team of six across three time zones.</p>
            <p className="mt-[8%]">I would welcome the chance to discuss the role.</p>
            <p className="mt-[8%]">Ada Lovelace</p>
          </div>
        </div>
        {/* The résumé, in front */}
        <div className="absolute left-[5%] top-[7%] aspect-[834/1179] w-[60%] overflow-hidden rounded-[4px] bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.08),0_30px_60px_-30px_rgba(0,0,0,0.4)]">
          <Image
            key={chosen.id}
            src={`/resume-templates/${chosen.id}.png`}
            alt={`${chosen.label} résumé template`}
            fill
            sizes="(min-width: 1680px) 440px, (min-width: 1240px) 380px, (min-width: 768px) 30vw, 58vw"
            className="kx-fade object-cover object-top"
          />
        </div>
      </div>
    </div>
  );
}
