"use client";
import type { CSSProperties } from "react";
import Link from "next/link";
import { ArrowRight } from "@phosphor-icons/react";
import { CARD_LINK } from "@/components/ui/controls";
import { SectionTitle } from "./SectionTitle";
import { AnalyzeScene, CreateScene, PracticeScene, ScoreScene } from "./scenes";

const TILE = `group relative isolate flex h-[168px] w-full min-w-0 flex-col items-start justify-between overflow-hidden rounded-2xl bg-(--ground) p-3 text-left sm:h-[148px] sm:p-lg ${CARD_LINK}`;

/** Each card's colour: its ground, its accent and the accent's pale partner.
 *  The first three run along the logo (cobalt, violet, sky); the last is the
 *  app's one warm colour. */
const tone = (ground: string, accent: string, wash: string) =>
  ({ "--ground": ground, "--accent": accent, "--wash": wash }) as CSSProperties;
const COBALT = tone("#e5ebff", "#2952ff", "#d5dfff");
const VIOLET = tone("#ece7ff", "#6a4df5", "#e0d8ff");
const SKY = tone("#dcf1fc", "#0b87d6", "#cde9f9");
const AMBER = tone("#fdeedd", "#e07a2c", "#fbdfc3");

/**
 * The four ways in: what it does, the section it opens, and a picture of the
 * work. No description (the user, 2026-12-16): the picture says it. Three are
 * links; a new résumé is a button, because it is made on the click and then
 * opened.
 */
export function QuickActions({ onCreateResume, error }: { onCreateResume: () => void; error: string | null }) {
  const actions = [
    { title: "Analyze a job", opens: "JD Analyzer", tone: COBALT, scene: <AnalyzeScene />, href: "/jd" },
    {
      title: "Create a resume",
      opens: "Resume Builder",
      tone: VIOLET,
      scene: <CreateScene />,
      onClick: onCreateResume,
    },
    { title: "Check ATS score", opens: "ATS Checker", tone: SKY, scene: <ScoreScene />, href: "/ats-check" },
    {
      title: "Practice interviews",
      opens: "Interview Center",
      tone: AMBER,
      scene: <PracticeScene />,
      href: "/interview",
    },
  ];

  return (
    <section aria-labelledby="quick-actions-title" className="flex min-w-0 flex-col">
      <SectionTitle id="quick-actions-title">Quick actions</SectionTitle>
      <ul className="grid grid-cols-2 gap-sm sm:gap-3">
        {actions.map(({ title, opens, tone, scene, href, onClick }) => {
          const body = (
            <>
              <span className="min-w-0">
                <span className="block font-display text-[15px] font-semibold leading-tight tracking-[-0.015em] text-on-primary-fixed 2xs:whitespace-nowrap sm:text-[17px] xl:text-[18px]">
                  {title}
                </span>
                <span className="mt-1 block text-label-sm font-medium text-on-primary-fixed/75">{opens}</span>
              </span>
              <span
                aria-hidden
                className="grid h-8 w-8 max-2xs:hidden place-items-center rounded-full bg-white text-on-primary-fixed shadow-sm transition-colors duration-200 group-hover:bg-(--accent) group-hover:text-white sm:h-9 sm:w-9"
              >
                <ArrowRight size={16} weight="bold" />
              </span>
              <span className="pointer-events-none absolute -bottom-2 -right-1 -z-10 w-[122px] sm:w-[138px] xl:w-[178px]">
                {scene}
              </span>
            </>
          );
          return (
            <li key={title} className="min-w-0">
              {href ? (
                <Link href={href} style={tone} className={TILE}>
                  {body}
                </Link>
              ) : (
                <button type="button" onClick={onClick} style={tone} className={TILE}>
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
