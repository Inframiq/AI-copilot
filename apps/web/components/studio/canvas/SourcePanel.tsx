"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle, Sparkle } from "@phosphor-icons/react";
import type { JobDescription } from "@career-copilot/types";
import { apiClient } from "@/lib/api-client";
import { queryClient } from "@/lib/query-client";
import { SaveAnalysisModal } from "@/components/jd/SaveAnalysisModal";
import { useResumeStore } from "@/stores/resume-store";
import { useTailoringStore } from "@/stores/tailoring-store";
import { TargetCompanyField } from "@/components/tailoring/TargetCompanyField";

// The canvas surface behind the spine's "Source" and "Match" nodes.
//
// Ported from components/resume/EditorPanel.tsx — both of the ways that
// panel let a user start AI tailoring, which the redesigned canvas would
// otherwise have dropped entirely:
//
//   • the JD-context form (its `TailoringForm` sub-component), shown when
//     the user arrived from the JD Analyzer with a saved JD (`jdId` set):
//     ATS context and the target company;
//   • the manual-paste form (EditorPanel's `jdId`-unset branch): target
//     company plus a textarea for a job description pasted right here.
//
// Every store call and argument is carried over verbatim. The one control
// deliberately left behind is HumanizeSlider: per-bullet Humanize in the
// triage deck is the single model for that knob now, so `humanizeLevel`
// simply keeps the tailoring store's default.
export function SourcePanel() {
  const resumeId = useResumeStore((s) => s.resumeId);

  const jdId = useTailoringStore((s) => s.jdId);
  const jdText = useTailoringStore((s) => s.jdText);
  const setJd = useTailoringStore((s) => s.setJd);
  const companyName = useTailoringStore((s) => s.companyName);
  const setCompanyName = useTailoringStore((s) => s.setCompanyName);
  const atsScore = useTailoringStore((s) => s.atsScore);
  const matchedSkills = useTailoringStore((s) => s.matchedSkills);
  const runTailoring = useTailoringStore((s) => s.runTailoring);
  const isLoading = useTailoringStore((s) => s.isLoading);
  const error = useTailoringStore((s) => s.error);

  const hasJdContext = !!jdId;
  // The pasted JD stays here until Tailor is clicked. Written to the store on
  // every keystroke, the first character already counted as "a JD": the
  // review page starts a run the moment the store has JD text, so typing one
  // letter spent a credit tailoring against it.
  const [draft, setDraft] = useState(jdText);

  // A pasted JD is named before tailoring starts, as the JD Analyzer asks.
  // runTailoring used to save it silently under its first line.
  const [naming, setNaming] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const jdsQuery = useQuery<JobDescription[]>({
    queryKey: ["jds"],
    queryFn: () => apiClient.getJds(),
    enabled: naming,
  });

  function handleTailor() {
    if (!resumeId) return;
    if (!hasJdContext) {
      setSaveError(null);
      setNaming(true);
      return;
    }
    runTailoring(resumeId);
  }

  async function handleNamed(name: string, replaceId?: string) {
    setNaming(false);
    if (!resumeId) return;
    try {
      if (replaceId) await apiClient.deleteJd(replaceId);
      const jd = await apiClient.createJd({
        title: name, raw_text: draft, ...(companyName.trim() ? { company_name: companyName.trim() } : {}),
      });
      queryClient.invalidateQueries({ queryKey: ["jds"] });
      // setJd clears the company; the run reads it from the store.
      const company = companyName;
      setJd(jd.id, draft);
      setCompanyName(company);
      runTailoring(resumeId);
    } catch (e: unknown) {
      setSaveError(e instanceof Error ? e.message : "Couldn't save the job description");
    }
  }

  const companyField = (
    <TargetCompanyField id="source-company" value={companyName} onChange={setCompanyName} />
  );

  const runButton = (
    <div className="flex flex-col gap-sm">
      <button
        type="button"
        onClick={handleTailor}
        disabled={isLoading || !resumeId || (!hasJdContext && !draft.trim())}
        className="flex w-full items-center justify-center gap-sm rounded-xl bg-primary py-md text-label-md text-on-primary shadow-md transition-all hover:shadow-lg active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Sparkle size={18} />
        {isLoading ? "Tailoring your resume…" : "Tailor Resume"}
      </button>

      {isLoading && (
        <p className="text-center text-caption text-on-surface-variant">
          AI is rewriting your bullets — this can take up to a couple of minutes…
        </p>
      )}
      {!isLoading && error && <p className="text-center text-caption text-error">{error}</p>}
      {saveError && <p role="alert" className="text-center text-caption text-error">{saveError}</p>}
      {naming && (
        <SaveAnalysisModal
          defaultName={draft.trim().split("\n")[0].slice(0, 120) || "Untitled JD"}
          existingTitles={(jdsQuery.data ?? []).map((j) => ({ id: j.id, title: j.title }))}
          onCancel={() => setNaming(false)}
          onConfirm={handleNamed}
          title="Save job description as"
          confirmLabel="Save & tailor"
        />
      )}
    </div>
  );

  return (
    <section className="flex flex-col gap-lg rounded-xl border border-outline-variant/30 bg-surface-container-lowest p-xl shadow-sm">
      <div className="flex flex-col gap-xs">
        <h2 className="text-label-caps text-on-surface-variant">
          {hasJdContext ? "Tailor to this job description" : "Tailor to a job description"}
        </h2>
        <p className="text-body-md text-on-surface-variant">
          {hasJdContext
            ? "Your resume's bullets get rewritten against this JD's keywords, weighted toward anything you flag below."
            : "Paste the job posting you're applying to — AI rewrites your bullets to match it, then you review every change."}
        </p>
      </div>

      {hasJdContext ? (
        <>
          {/* ATS context — only once the JD Analyzer has actually scored a match. */}
          {atsScore !== null && (
            <div className="flex items-center gap-lg rounded-xl border border-outline-variant/30 bg-surface-container-low p-lg">
              <div className="shrink-0 text-center">
                <div
                  className={`tabular text-headline-md font-bold ${
                    atsScore >= 80 ? "text-success" : atsScore >= 60 ? "text-primary" : "text-error"
                  }`}
                >
                  {atsScore}%
                </div>
                <p className="text-caption text-on-surface-variant">ATS Match</p>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap gap-xs">
                  {matchedSkills.slice(0, 5).map((s) => (
                    <span
                      key={s}
                      className="flex items-center gap-xs rounded-md border border-success/25 bg-success/10 px-sm py-xs text-caption text-on-surface"
                    >
                      <CheckCircle size={11} weight="fill" className="shrink-0 text-success" />
                      {s}
                    </span>
                  ))}
                  {matchedSkills.length > 5 && (
                    <span className="text-caption text-on-surface-variant">
                      +{matchedSkills.length - 5} more
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          {companyField}
          {runButton}
        </>
      ) : (
        <>
          {companyField}
          {companyName.trim() && (
            <p className="text-caption text-on-surface-variant">
              AI will extract {companyName.trim()}&apos;s culture keywords, tech preferences, and ATS
              filter phrases to further optimise your resume.
            </p>
          )}

          <div className="flex flex-col gap-xs">
            <label htmlFor="source-jd" className="text-label-caps text-on-surface-variant">
              Job Description
            </label>
            <textarea
              id="source-jd"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Paste the job description here — AI will rewrite your bullets to match it…"
              rows={10}
              className="w-full resize-none rounded-xl border border-outline-variant/50 bg-surface px-md py-md text-body-md leading-relaxed text-on-surface transition-all focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>

          {runButton}
        </>
      )}
    </section>
  );
}
