"use client";
import { use, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Improvement } from "@career-copilot/types";
import { ImproveProgress } from "@/components/improve/ImproveProgress";
import { PointRow, WhichWording } from "@/components/improve/PointRow";
import { ScoreCard } from "@/components/improve/ScoreCard";
import { CreateGlyph } from "@/components/ui/glyphs";
import { BTN_MD, BTN_PRIMARY, BTN_SECONDARY } from "@/components/ui/controls";
import { EmptyState, Page, PageHeader, Panel } from "@/components/ui/Page";
import { SkeletonCard } from "@/components/ui/SkeletonCard";
import { apiClient } from "@/lib/api-client";
import { byPlace, keepDecisions, loadDecisions, offered, toChoices, using, usingSummary, type Decisions } from "@/lib/improve-choices";
import { settled, usePageReady } from "@/lib/reveal";
import { isResumeLimitCancelled } from "@/stores/resume-limit-store";

const BACK = { label: "Improve Resume", href: "/improve" };
/** Clicking through several points scores once, at the end. */
const SCORE_AFTER_MS = 500;
const message = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

/** One improved résumé: the work while it runs, then every change to keep or
 * leave, with the score they make, and saving it as a new résumé. */
export default function ImprovementPage({ params }: { params: Promise<{ runId: string }> }) {
  const { runId } = use(params);
  const queryClient = useQueryClient();
  const query = useQuery<Improvement>({
    queryKey: ["improvement", runId],
    queryFn: () => apiClient.getImprovement(runId),
    refetchInterval: (q) => (q.state.data?.status === "pending" ? 2000 : false),
  });
  const ready = usePageReady(settled(query));
  const run = query.data;

  // Done or given back: the credit balance has moved.
  const status = run?.status;
  useEffect(() => {
    if (status && status !== "pending") void queryClient.invalidateQueries({ queryKey: ["subscription"] });
  }, [status, queryClient]);

  if (!ready) return <Page><SkeletonCard lines={6} /></Page>;
  if (!run) {
    return (
      <Page>
        <PageHeader title="Improve Resume" back={BACK} />
        <Panel>
          <EmptyState
            icon={<CreateGlyph />}
            title="This result didn't open"
            action={<button type="button" onClick={() => void query.refetch()} className={`${BTN_PRIMARY} ${BTN_MD}`}>Try again</button>}
          >
            {message(query.error, "Check the connection and try again.")}
          </EmptyState>
        </Panel>
      </Page>
    );
  }
  if (run.status === "completed") return <Review run={run} />;
  return (
    <Page>
      <PageHeader title="Improve Resume" back={BACK} />
      {run.status === "nothing" ? (
        <Panel>
          <EmptyState
            icon={<CreateGlyph />}
            title="No new wording would raise the score"
            action={
              <div className="flex flex-wrap justify-center gap-sm">
                <Link href="/jd" className={`${BTN_PRIMARY} ${BTN_MD}`}>Tailor to a job</Link>
                <Link href="/ats-check" className={`${BTN_SECONDARY} ${BTN_MD}`}>Check ATS score</Link>
              </div>
            }
          >
            {run.title} is best left as it is. The credits were returned.
          </EmptyState>
        </Panel>
      ) : (
        <ImproveProgress name={run.title} failed={run.status === "failed"} />
      )}
    </Page>
  );
}

function Review({ run }: { run: Improvement }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [decisions, setDecisions] = useState<Decisions>(() => loadDecisions(run.id));
  useEffect(() => keepDecisions(run.id, decisions), [run.id, decisions]);
  const saved = run.saved_resume_id;

  // ── The score with what is in use ──
  const choices = toChoices(run, decisions);
  const now = JSON.stringify(choices);
  const [toScore, setToScore] = useState(now);
  useEffect(() => {
    const t = setTimeout(() => setToScore(now), SCORE_AFTER_MS);
    return () => clearTimeout(t);
  }, [now]);
  const score = useQuery({
    queryKey: ["improvementScore", run.id, toScore],
    queryFn: () => apiClient.scoreImprovement(run.id, JSON.parse(toScore)),
    staleTime: Infinity,
    placeholderData: keepPreviousData,
  });
  const scoring = toScore !== now || score.isPlaceholderData || score.isPending;

  // The score never goes below the one they came with: a choice that would
  // take it there goes back to the last that didn't. What the run starts
  // with was checked by the server.
  const lastGood = useRef<Decisions>({ points: {} });
  const [undone, setUndone] = useState(false);
  const reached = scoring || score.isError ? null : score.data?.score ?? null;
  const tooLow = reached !== null && reached < run.score_floor
    && JSON.stringify(toChoices(run, lastGood.current)) !== now;
  useEffect(() => {
    if (reached === null) return;
    if (tooLow) {
      setDecisions(lastGood.current);
      setUndone(true);
    } else {
      lastGood.current = decisions;
    }
  }, [reached, tooLow, decisions]);
  const decide = (change: (d: Decisions) => Decisions) => {
    setUndone(false);
    setDecisions(change);
  };

  // ── A figure of their own, fitted in (a credit) ──
  const [adding, setAdding] = useState<string | null>(null);
  const [addError, setAddError] = useState<{ id: string; text: string } | null>(null);
  const addingNow = useRef(false);
  async function addNumber(id: string, figure: string) {
    const point = run.points.find((p) => p.id === id);
    if (!point || addingNow.current) return;
    addingNow.current = true;
    setAdding(id);
    setAddError(null);
    try {
      const out = await apiClient.rewriteBullet({
        bullet_text: (using(point, decisions) && offered(point, decisions)) || point.before,
        mode: "add_number", figure, question: point.question ?? "",
      });
      const reasons = out.reverted_reasons ?? [];
      decide((d) => ({
        ...d, points: { ...d.points, [id]: { use: reasons.length === 0, text: out.rewritten_text, reasons } },
      }));
    } catch (e) {
      setAddError({ id, text: message(e, "The figure wasn't added. Try again.") });
    } finally {
      addingNow.current = false;
      setAdding(null);
      void queryClient.invalidateQueries({ queryKey: ["subscription"] });
    }
  }

  // ── Saving ──
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const savingNow = useRef(false);
  async function save() {
    if (savingNow.current) return;
    savingNow.current = true;
    setSaving(true);
    setSaveError(null);
    try {
      const resume = await apiClient.saveImprovement(run.id, choices);
      queryClient.setQueryData<Improvement>(["improvement", run.id], (r) => r && { ...r, saved_resume_id: resume.id });
      void queryClient.invalidateQueries({ queryKey: ["resumes"] });
      router.push(`/studio/${resume.id}`);
    } catch (e) {
      if (!isResumeLimitCancelled(e)) setSaveError(message(e, "The resume wasn't saved. Try again."));
    } finally {
      savingNow.current = false;
      setSaving(false);
    }
  }

  const changed = run.points.filter((p) => offered(p, decisions) !== null);
  const inUse = changed.filter((p) => using(p, decisions)).length;
  const needed = score.data?.numbers_needed ?? 0;
  const shown = (p: Improvement["points"][number]) => offered(p, decisions) !== null || !!p.question;

  return (
    <Page>
      <PageHeader title={run.title} back={BACK} description="Keep the wording that is true and leave the rest. Adding a figure uses 1 credit." />
      <div className="grid min-w-0 grid-cols-1 items-start gap-section lg:grid-cols-[minmax(0,1fr)_330px] lg:gap-lg">
        <aside className="min-w-0 lg:sticky lg:top-[72px] lg:order-2">
          <ScoreCard
            before={run.score_before}
            scoredFile={run.scored_file}
            after={tooLow ? null : reached}
            scoreError={score.isError && !scoring}
            onRescore={() => void score.refetch()}
            summary={[
              `${inUse} of ${changed.length} ${changed.length === 1 ? "point" : "points"} reworded.`,
              needed > 0 && !saved && `A real figure in ${needed} more ${needed === 1 ? "point" : "points"} raises the score.`,
            ].filter(Boolean).join(" ")}
            undone={undone ? `That change would lower the score below ${run.score_floor}, so it was undone.` : null}
            saving={saving}
            saveError={saveError}
            savedId={saved}
            onSave={() => void save()}
          />
        </aside>
        <div className="flex min-w-0 flex-col gap-3 lg:order-1">
          {run.summary && (
            <Panel title="Professional summary">
              <div className="flex flex-col gap-sm sm:flex-row sm:items-start sm:justify-between sm:gap-lg">
                <p className="min-w-0 flex-1 text-body-md text-on-surface">
                  {usingSummary(run, decisions) ? run.summary.after : run.summary.before || "No summary"}
                </p>
                <WhichWording
                  label="Which summary to use"
                  own={run.summary.before ? "Original" : "None"}
                  on={usingSummary(run, decisions)}
                  disabled={!!saved}
                  onChange={(summary) => decide((d) => ({ ...d, summary }))}
                />
              </div>
            </Panel>
          )}
          {byPlace(run.points).map(({ place, points }) => {
            const rows = points.filter(shown);
            const left = points.length - rows.length;
            return (
              <Panel
                key={points[0].id}
                title={<span className="block py-sm [overflow-wrap:anywhere]">{place}</span>}
                flush
                aside={left > 0 && <span className="whitespace-nowrap">{left} left as written</span>}
              >
                {rows.length > 0 ? (
                  <ul className="divide-y divide-line">
                    {rows.map((p) => (
                      <PointRow
                        key={p.id}
                        point={p}
                        decisions={decisions}
                        disabled={!!saved}
                        adding={adding === p.id}
                        addError={addError?.id === p.id ? addError.text : null}
                        onUse={(use) => decide((d) => ({ ...d, points: { ...d.points, [p.id]: { ...d.points[p.id], use } } }))}
                        onNumber={(figure) => void addNumber(p.id, figure)}
                      />
                    ))}
                  </ul>
                ) : (
                  <p className="px-md py-md text-body-sm text-on-surface-variant sm:px-lg">Nothing here needed rewording.</p>
                )}
              </Panel>
            );
          })}
          {/* On a phone the score card is a long way up by now. */}
          {!saved && (
            <button type="button" onClick={() => void save()} disabled={saving} className={`${BTN_PRIMARY} ${BTN_MD} mt-sm lg:hidden`}>
              {saving ? "Saving…" : "Save as a new resume"}
            </button>
          )}
        </div>
      </div>
    </Page>
  );
}
