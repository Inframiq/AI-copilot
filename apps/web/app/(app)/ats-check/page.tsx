"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { AtsScoreOut, JobDescription, Resume, Subscription } from "@career-copilot/types";
import { AtsPicker } from "@/components/ats/AtsPicker";
import { AtsReportView } from "@/components/ats/AtsReportView";
import { ReportLoading } from "@/components/ats/Reading";
import { ScoreSheet } from "@/components/ats/ScoreSheet";
import { TailorSheet, type TailorJob } from "@/components/ats/TailorSheet";
import { ConnectionErrorBanner } from "@/components/ui/ConnectionErrorBanner";
import { SkeletonCard } from "@/components/ui/SkeletonCard";
import { ApiError, apiClient } from "@/lib/api-client";
import { fileUnplacedPoints } from "@/lib/career-profile-client";
import { UPLOAD_COST } from "@/lib/missing-summary";
import { PRICING } from "@/lib/pricing";
import { STANDARD_TEMPLATE } from "@/lib/resume-templates";
import { settled, subscriptionQuery, usePageReady } from "@/lib/reveal";
import { isResumeLimitCancelled } from "@/stores/resume-limit-store";
import { useTailoringStore } from "@/stores/tailoring-store";
import { openUpgrade } from "@/stores/upgrade-store";

/** What was checked: a file from this device (not stored anywhere until it
 * is tailored or opened in the Builder), or a résumé saved in KripaX. */
interface Checked {
  name: string;
  file: File | null;
  /** Its saved résumé, once there is one: a file is read (and paid for) once. */
  resumeId: string | null;
  result: AtsScoreOut;
}

const message = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

/**
 * The ATS checker: a résumé in, its ATS score in a popup, then either what
 * to fix or straight on to tailoring that résumé to a job. A check costs
 * credits on every plan; the score is everyone's and the report Premium's
 * (the user, 2026-12-14; the API decides, services/ats_access.py).
 */
export default function AtsCheckPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [checking, setChecking] = useState<string | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [checked, setChecked] = useState<Checked | null>(null);
  const [sheet, setSheet] = useState<"score" | "tailor" | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const [workError, setWorkError] = useState<string | null>(null);
  // One paid action at a time, held outside state: a second click lands
  // before React has drawn the button disabled.
  const busy = useRef(false);

  const resumesQuery = useQuery<Resume[]>({ queryKey: ["resumes"], queryFn: () => apiClient.getResumes() });
  const jdsQuery = useQuery<JobDescription[]>({ queryKey: ["jds"], queryFn: () => apiClient.getJds() });
  const { data: subscription } = useQuery<Subscription>(subscriptionQuery);
  const checkCost = subscription?.costs?.ats_check ?? PRICING.costs.atsCheck;

  // Premium bought while a score is on screen: its report opens by itself,
  // paid for already. The file isn't kept, so it is sent again.
  const receipt = checked?.result.locked ? checked.result.receipt : null;
  const fullReport = useQuery<AtsScoreOut>({
    queryKey: ["atsFullReport", receipt],
    queryFn: () =>
      checked!.file
        ? apiClient.atsCheckUpload(checked!.file, receipt!)
        : apiClient.atsScore(checked!.resumeId!, { receipt: receipt! }),
    enabled: !!receipt && subscription?.plan === "premium" && subscription.status === "active",
    staleTime: Infinity,
    retry: false,
  });
  const result = fullReport.data ?? checked?.result;
  const ready = usePageReady(settled(resumesQuery, jdsQuery));

  // The check under way. Cancelling it closes its connection, which is how
  // the API knows not to charge for it; so does leaving the page.
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => running.current?.abort(), []);
  function letGo() {
    running.current = null;
    busy.current = false;
    setChecking(null);
  }
  function cancel() {
    running.current?.abort();
    letGo();
  }

  async function check(name: string, file: File | null, resumeId: string | null) {
    if (busy.current) return;
    busy.current = true;
    const control = new AbortController();
    running.current = control;
    setChecking(name);
    setCheckError(null);
    try {
      const result = file
        ? await apiClient.atsCheckUpload(file, undefined, control.signal)
        : await apiClient.atsScore(resumeId!, undefined, control.signal);
      if (control.signal.aborted) return;
      setChecked({ name, file, resumeId, result });
      setWorkError(null);
      setSheet("score");
    } catch (e) {
      if (!control.signal.aborted) setCheckError(message(e, "The check didn't run. Try again."));
    } finally {
      // A cancelled check has let go already, and another may be running.
      if (running.current === control) letGo();
      void queryClient.invalidateQueries({ queryKey: ["subscription"] });
    }
  }

  /** The checked résumé as one saved in KripaX, reading the file in if it
   * isn't yet. The page shows what that costs beside every button here. */
  async function savedResume(c: Checked): Promise<string> {
    if (c.resumeId) return c.resumeId;
    const resume = await apiClient.parseResumeFile(c.file!, STANDARD_TEMPLATE);
    setChecked({ ...c, resumeId: resume.id });
    void queryClient.invalidateQueries({ queryKey: ["subscription"] });
    void queryClient.invalidateQueries({ queryKey: ["resumes"] });
    // Points the résumé printed under no job wait in the profile's
    // Miscellaneous, under their heading, for a later review to place.
    fileUnplacedPoints(resume.unplaced)
      .then((p) => p && queryClient.setQueryData(["careerProfile"], p))
      .catch(console.error);
    return resume.id;
  }

  async function run(what: string, work: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    setWorkError(null);
    setWorking(what);
    try {
      await work();
    } catch (e) {
      if (!isResumeLimitCancelled(e)) setWorkError(message(e, "That didn't work. Try again."));
    } finally {
      busy.current = false;
      setWorking(null);
    }
  }

  const edit = () =>
    run("Opening…", async () => {
      if (checked) router.push(`/studio/${await savedResume(checked)}`);
    });

  const tailor = (job: TailorJob) =>
    run(checked?.resumeId ? "Starting…" : "Reading the resume…", async () => {
      if (!checked) return;
      // The résumé first: if that fails, no saved job has been replaced.
      const resumeId = await savedResume(checked);
      setWorking("Starting…");
      if (job.replaceId) {
        // Gone already when an earlier try deleted it and then failed.
        await apiClient.deleteJd(job.replaceId).catch((e) => {
          if (!(e instanceof ApiError && e.status === 404)) throw e;
        });
      }
      const jd = await apiClient.createJd({
        title: job.name, raw_text: job.text, ...(job.company ? { company_name: job.company } : {}),
      });
      void queryClient.invalidateQueries({ queryKey: ["jds"] });
      // The review page starts the run on arrival, from the store. setJd
      // clears the company, so it goes in after.
      const store = useTailoringStore.getState();
      store.setJd(jd.id, job.text);
      store.setCompanyName(job.company || jd.company_name || "");
      store.discardPending();
      router.push(`/studio/${resumeId}/review`);
    });

  const uploadCost = checked && !checked.resumeId ? UPLOAD_COST : null;

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-[1440px] flex-col gap-section p-gutter pb-xxl">
      <ConnectionErrorBanner
        show={resumesQuery.isError}
        onRetry={() => void resumesQuery.refetch()}
        isRetrying={resumesQuery.isFetching}
      />
      <header>
        <h1 className="mb-xs text-headline-xl font-bold text-on-surface" style={{ letterSpacing: "-0.02em" }}>
          ATS Checker
        </h1>
        <p className="text-body-sm text-on-surface-variant sm:text-body-lg">
          See how an ATS reads a resume. {checkCost} credits a check.
        </p>
      </header>

      {!ready ? (
        <SkeletonCard lines={4} />
      ) : checking !== null ? (
        <ReportLoading name={checking} />
      ) : checked && result ? (
        <AtsReportView
          name={checked.name}
          result={result}
          opening={fullReport.isFetching}
          openError={fullReport.isError ? message(fullReport.error, "The report didn't open. Try again.") : null}
          onOpen={() => void fullReport.refetch()}
          subscription={subscription}
          onTailor={() => { setWorkError(null); setSheet("tailor"); }}
          onAnother={() => { setChecked(null); setCheckError(null); }}
          onEdit={edit}
          editCost={uploadCost}
          editing={working !== null && sheet === null}
          editError={sheet === null ? workError : null}
        />
      ) : (
        <AtsPicker
          resumes={resumesQuery.data ?? []}
          cost={checkCost}
          error={checkError}
          onFile={(f) => void check(f.name, f, null)}
          onResume={(r) => void check(r.title, null, r.id)}
        />
      )}

      {(checking !== null || (checked && result && sheet === "score")) && (
        <ScoreSheet
          name={checking ?? checked!.name}
          report={checking !== null ? null : result!.report}
          locked={result?.locked ?? false}
          onCancel={cancel}
          onFixes={() => setSheet(null)}
          onUpgrade={() => { setSheet(null); openUpgrade(); }}
          onTailor={() => setSheet("tailor")}
        />
      )}
      {checked && sheet === "tailor" && (
        <TailorSheet
          resumeName={checked.name}
          jds={jdsQuery.data ?? []}
          cost={subscription?.costs?.tailor ?? 10}
          uploadCost={uploadCost}
          working={working}
          error={workError}
          onClose={() => setSheet(null)}
          onStart={tailor}
        />
      )}
    </div>
  );
}
