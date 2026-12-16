"use client";
import Link from "next/link";
import { CARD_LINK } from "@/components/ui/controls";
import { AnalyzeGlyph, CreateGlyph, GlyphTile, PracticeGlyph, ScoreGlyph } from "@/components/ui/glyphs";
import { SectionTitle } from "./SectionTitle";
import { Opens } from "./StatusCard";

// The one tinted surface on the page: these are the cards that start work.
const TILE = `group flex h-full w-full min-w-0 flex-col gap-3 rounded-2xl border border-tint-line bg-tint p-3 text-left sm:gap-lg sm:p-lg ${CARD_LINK}`;

/**
 * The four ways in: what each does, why, and the section it opens. Three are
 * links; a new résumé is a button, because the résumé is made on the click
 * and then opened.
 */
export function QuickActions({ onCreateResume, error }: { onCreateResume: () => void; error: string | null }) {
  const actions = [
    {
      title: "Analyze a job description",
      short: "Analyze a job",
      why: "See which of its skills your resume shows, and which are missing.",
      opens: "JD Analyzer",
      glyph: <AnalyzeGlyph />,
      href: "/jd",
    },
    {
      title: "Create a new resume",
      short: "Create a resume",
      why: "Build it one section at a time, on a template an ATS can read.",
      opens: "Resume Builder",
      glyph: <CreateGlyph />,
      onClick: onCreateResume,
    },
    {
      title: "Check your ATS score",
      short: "Check ATS score",
      why: "Find what an ATS would lose or misread before you apply.",
      opens: "ATS Checker",
      glyph: <ScoreGlyph />,
      href: "/ats-check",
    },
    {
      title: "Practice for an interview",
      short: "Practice interviews",
      why: "Rehearse questions made from the jobs you saved.",
      opens: "Interview Center",
      glyph: <PracticeGlyph />,
      href: "/interview",
    },
  ];

  return (
    <section aria-labelledby="quick-actions-title" className="flex min-w-0 flex-col">
      <SectionTitle id="quick-actions-title">Quick actions</SectionTitle>
      <ul className="grid auto-rows-fr grid-cols-2 gap-sm sm:gap-3">
        {actions.map(({ title, short, why, opens, glyph, href, onClick }) => {
          const body = (
            <>
              <span className="flex items-start justify-between gap-sm">
                <GlyphTile>{glyph}</GlyphTile>
                <Opens>
                  <span className="max-sm:hidden">{opens}</span>
                </Opens>
              </span>
              <span className="min-w-0">
                <span className="block text-label-md font-semibold text-on-surface sm:text-body-lg sm:font-semibold">
                  <span className="sm:hidden">{short}</span>
                  <span className="max-sm:hidden">{title}</span>
                </span>
                {/* Held to two even lines, so the four read as one set. */}
                <span className="mt-1 block max-w-[18rem] text-balance text-label-sm font-normal text-on-surface-variant max-sm:hidden">
                  {why}
                </span>
              </span>
            </>
          );
          return (
            <li key={title} className="min-w-0">
              {href ? (
                <Link href={href} className={TILE}>
                  {body}
                </Link>
              ) : (
                <button type="button" onClick={onClick} className={TILE}>
                  {body}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {error && (
        <p role="alert" className="mt-sm text-body-sm text-error">
          {error}
        </p>
      )}
    </section>
  );
}
