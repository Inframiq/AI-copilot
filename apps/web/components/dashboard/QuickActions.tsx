"use client";
import { NEW_RESUME } from "@/lib/new-resume";
import { ActionTile } from "./ActionTile";
import { SectionTitle } from "./SectionTitle";
import { AnalyzeScene, CreateScene, PracticeScene, ScoreScene } from "./scenes";

/**
 * The four ways in: what it does, the section it opens, and a picture of the
 * work. No description (the user, 2026-12-16): the picture says it. All are
 * links: a new résumé is made once its start, name and template are chosen,
 * not on this click, which used to leave an "Untitled Resume" behind.
 */
export function QuickActions() {
  return (
    <section aria-labelledby="quick-actions-title" className="flex min-w-0 flex-col">
      <SectionTitle id="quick-actions-title">Quick actions</SectionTitle>
      <ul className="grid grid-cols-2 gap-sm sm:gap-3">
        <li className="min-w-0">
          <ActionTile title="Analyze a job" note="JD Analyzer" tone="cobalt" scene={<AnalyzeScene />} href="/jd" />
        </li>
        <li className="min-w-0">
          <ActionTile
            title="Create a resume"
            note="Resume Builder"
            tone="violet"
            scene={<CreateScene />}
            href={NEW_RESUME}
          />
        </li>
        <li className="min-w-0">
          <ActionTile title="Check ATS score" note="ATS Checker" tone="sky" scene={<ScoreScene />} href="/ats-check" />
        </li>
        <li className="min-w-0">
          <ActionTile
            title="Practice interviews"
            note="Interview Center"
            tone="amber"
            scene={<PracticeScene />}
            href="/interview"
          />
        </li>
      </ul>
    </section>
  );
}
