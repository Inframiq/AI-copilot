"use client";
import Link from "next/link";
import { ArrowRight } from "@phosphor-icons/react";
import { CARD_LINK } from "@/components/ui/controls";
import { AnalyzeGlyph, CreateGlyph, GlyphTile, PracticeGlyph, ScoreGlyph } from "@/components/ui/glyphs";
import { SectionTitle } from "./SectionTitle";

// The one tinted surface on the page: these are the cards that start work.
const TILE = `group relative flex h-full w-full min-w-0 flex-col gap-3 rounded-2xl border border-tint-line bg-tint p-3 text-left sm:flex-row sm:items-center sm:p-md xl:gap-md ${CARD_LINK}`;

/**
 * The four ways in: a drawing, what it does, and the section it opens. No
 * description (the user, 2026-12-16): the name says it. Three are links; a
 * new résumé is a button, because it is made on the click and then opened.
 */
export function QuickActions({ onCreateResume, error }: { onCreateResume: () => void; error: string | null }) {
  const actions = [
    { title: "Analyze a job", opens: "JD Analyzer", glyph: <AnalyzeGlyph />, href: "/jd" },
    { title: "Create a resume", opens: "Resume Builder", glyph: <CreateGlyph />, onClick: onCreateResume },
    { title: "Check ATS score", opens: "ATS Checker", glyph: <ScoreGlyph />, href: "/ats-check" },
    { title: "Practice interviews", opens: "Interview Center", glyph: <PracticeGlyph />, href: "/interview" },
  ];

  return (
    <section aria-labelledby="quick-actions-title" className="flex min-w-0 flex-col">
      <SectionTitle id="quick-actions-title">Quick actions</SectionTitle>
      <ul className="grid auto-rows-fr grid-cols-2 gap-sm sm:gap-3">
        {actions.map(({ title, opens, glyph, href, onClick }) => {
          const body = (
            <>
              <GlyphTile>{glyph}</GlyphTile>
              <span className="min-w-0 flex-1">
                <span className="block text-label-md font-semibold text-on-surface xl:text-body-lg xl:font-semibold">
                  {title}
                </span>
                <span className="mt-0.5 block text-label-sm font-normal text-on-surface-variant">{opens}</span>
              </span>
              <ArrowRight
                size={16}
                className="shrink-0 text-on-surface-variant transition-[color,translate] duration-150 group-hover:translate-x-0.5 group-hover:text-primary max-sm:absolute max-sm:right-3 max-sm:top-3 motion-reduce:translate-x-0"
              />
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
