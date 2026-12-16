"use client";
import { ActionTile } from "./ActionTile";
import { SectionTitle } from "./SectionTitle";
import { AnalyzeScene, CreateScene, PracticeScene, ScoreScene } from "./scenes";

/**
 * The four ways in: what it does, the section it opens, and a picture of the
 * work. No description (the user, 2026-12-16): the picture says it. Three are
 * links; a new résumé is a button, because it is made on the click and then
 * opened.
 */
export function QuickActions({ onCreateResume, error }: { onCreateResume: () => void; error: string | null }) {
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
            onClick={onCreateResume}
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
      {error && (
        <p role="alert" className="mt-sm text-body-sm text-error">
          {error}
        </p>
      )}
    </section>
  );
}
