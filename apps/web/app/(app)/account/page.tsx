"use client";
import Link from "next/link";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Crown, SignOut, Trash } from "@phosphor-icons/react";
import { leaveSignedOut, signOutHere } from "@/lib/supabase";
import { DeleteAccountModal } from "@/components/account/DeleteAccountModal";
import { InvoicesCard } from "@/components/account/InvoicesCard";
import { SUPPORT_EMAIL, SUPPORT_MAILTO } from "@/components/support/HelpButton";
import { InfoTooltip } from "@/components/ui/InfoTooltip";
import { Page, PageHeader, Panel } from "@/components/ui/Page";
import { BTN_MD, BTN_PRIMARY, BTN_SECONDARY, BTN_SM, PANEL } from "@/components/ui/controls";
import { FOCUS_RING } from "@/lib/focus";
import { SkeletonCard } from "@/components/ui/SkeletonCard";
import { careerProfileQuery, settled, subscriptionQuery, usePageReady } from "@/lib/reveal";
import type { Subscription } from "@career-copilot/types";
import { formatDate } from "@/lib/format-date";
import { openUpgrade } from "@/stores/upgrade-store";

// Every action that calls a model costs credits; the server's price list
// (sub.costs) is the source of truth, these are just its names.
const ACTION_LABELS: Record<string, string> = {
  tailor: "Tailor a resume to a job description",
  tailor_basics: "Update skills and headline for a job outside your field",
  tailor_new_points: "Write new points for a job outside your field",
  generate_resume: "Generate a resume from your profile",
  cover_letter: "Generate a cover letter",
  prep_questions: "Make interview prep questions for a job (Premium)",
  followup_answer: "Answer an interview follow-up (Premium)",
  rewrite_bullet: "Rewrite or humanize a bullet",
  write_summary: "Write a professional summary",
  restructure_notes: "Tidy your notes into resume points",
  analyze: "Analyze a job description",
  parse_resume: "Read an uploaded resume",
  ats_check: "Check a resume's ATS score",
  improve_resume: "Improve a resume without a job description",
};

// Order the cost table so the headline action is first.
const ACTION_ORDER = [
  "tailor", "tailor_basics", "tailor_new_points", "improve_resume", "generate_resume", "cover_letter", "prep_questions", "followup_answer",
  "rewrite_bullet", "write_summary", "restructure_notes", "analyze", "parse_resume", "ats_check",
];

const STATUS_LABEL: Record<string, string> = { working: "Working", student: "Student" };

/** A name and its value, on one line of a list. */
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-md px-md py-3 sm:px-lg">
      <dt className="text-label-md font-normal text-on-surface-variant">{label}</dt>
      <dd className="min-w-0 truncate text-right text-label-md text-on-surface">{children}</dd>
    </div>
  );
}

const LINK = `rounded-sm font-medium text-primary hover:underline ${FOCUS_RING}`;

export default function AccountPage() {
  const queryClient = useQueryClient();
  const [showDelete, setShowDelete] = useState(false);

  const subQuery = useQuery<Subscription>(subscriptionQuery);
  const { data: sub, isError: subError } = subQuery;
  const profileQuery = useQuery(careerProfileQuery);
  const profile = profileQuery.data;
  // Details, plan, credits and the shell all appear together (lib/reveal) —
  // not "Your profile isn't set up yet" first, then the details, then the plan.
  const ready = usePageReady(settled(subQuery, profileQuery));

  async function handleSignOut() {
    await signOutHere();
    queryClient.clear();
    leaveSignedOut();
  }

  const tailorCost = sub?.costs?.tailor ?? 10;
  const low = !!sub && sub.credits_remaining < tailorCost;
  const tailorsLeft = sub ? Math.floor(sub.credits_remaining / tailorCost) : 0;

  const header = <PageHeader title="Account" description="Your details, plan, and credit balance." />;

  if (!ready) {
    return (
      <Page width="read">
        {header}
        <SkeletonCard lines={3} />
        <SkeletonCard lines={4} />
        <SkeletonCard lines={6} />
      </Page>
    );
  }

  return (
    <Page width="read">
      {header}

      {subError ? (
        <Panel title="Couldn&apos;t load your plan">
          <p className="text-body-sm text-on-surface-variant">Refresh the page to try again.</p>
        </Panel>
      ) : !sub ? null : (
        /* The plan beside its credits, hairline between them; the button
           opens checkout itself (the user, 2026-12-11). */
        <section aria-label="Plan and credits" className={`${PANEL} grid grid-cols-1 divide-y divide-line sm:grid-cols-2 sm:divide-x sm:divide-y-0`}>
          <div className="flex flex-col items-start gap-xs p-md sm:p-lg">
            <div className="flex w-full flex-wrap items-center gap-sm">
              <h2 className="text-headline-md capitalize text-on-surface">{sub.plan} plan</h2>
              <InfoTooltip text="Your plan sets how many credits you get and how long they last." />
              <span
                className={`ml-auto inline-flex items-center gap-1.5 rounded-full px-sm py-0.5 text-label-sm font-medium capitalize ${
                  sub.status === "active"
                    ? "bg-success-container text-on-success-container"
                    : "bg-error-container text-on-error-container"
                }`}
              >
                {sub.status}
              </span>
            </div>
            <p className="text-body-sm text-on-surface-variant">
              {sub.paid && sub.current_period_end ? (
                <>
                  Premium ends on <span className="whitespace-nowrap">{formatDate(sub.current_period_end)}</span> and
                  does not renew automatically.
                </>
              ) : sub.renews && sub.current_period_end ? (
                <>
                  Credits refill on <span className="whitespace-nowrap">{formatDate(sub.current_period_end)}</span>.
                </>
              ) : (
                "One-time credit grant - it does not refill each month."
              )}
            </p>
            <Link href="/plans" className={`mt-auto pt-sm text-label-md ${LINK}`}>Compare plans</Link>
          </div>

          <div className="flex flex-col items-start gap-xs p-md sm:p-lg">
            <div className="flex w-full items-center justify-between gap-sm">
              <h2 className="flex items-center gap-xs text-headline-md text-on-surface">
                Credits left
                <InfoTooltip text="Everything that uses AI spends credits - see the table below for exact costs." />
              </h2>
              <span className={`font-display text-headline-xl tabular ${low ? "text-error" : "text-on-surface"}`}>
                {sub.credits_remaining}
              </span>
            </div>
            <p className="text-body-sm text-on-surface-variant">
              {low
                ? "Not enough for another resume tailor."
                : `Enough for about ${tailorsLeft} more resume ${tailorsLeft === 1 ? "tailor" : "tailors"}.`}
            </p>
            <button
              type="button"
              onClick={openUpgrade}
              className={`${sub.plan === "premium" ? BTN_SECONDARY : BTN_PRIMARY} ${BTN_MD} mt-sm`}
            >
              <Crown size={16} weight="fill" className={sub.plan === "premium" ? "text-primary" : ""} />
              {sub.plan === "premium" ? "Renew Premium" : "Get Premium"}
            </button>
            <p className="text-caption font-normal text-on-surface-variant">Adds 600 credits for 30 days.</p>
          </div>
        </section>
      )}

      <Panel
        flush={!!profile}
        title="Your details"
        info="Pulled from My Profile - edit it there and it updates everywhere, including every resume and cover letter Copilot generates."
        aside={
          <Link href="/profile" className={`${BTN_SECONDARY} ${BTN_SM}`}>
            <span>Edit{" "}<span className="sr-only sm:not-sr-only">in My Profile</span></span>
          </Link>
        }
      >
        {profile ? (
          <dl className="divide-y divide-line">
            <Row label="Name">{profile.contact?.name || "-"}</Row>
            <Row label="Email">{profile.contact?.email || "-"}</Row>
            <Row label="Phone">{profile.contact?.phone || "-"}</Row>
            <Row label="Experience Level">{(profile.role_status && STATUS_LABEL[profile.role_status]) || "-"}</Row>
          </dl>
        ) : (
          <p className="text-body-sm text-on-surface-variant">
            Your profile isn&apos;t set up yet.{" "}
            <Link href="/onboarding" className={LINK}>
              Finish setting it up
            </Link>
            .
          </p>
        )}
      </Panel>

      {sub && !subError && (
        <>
          <Panel flush title="Credit Utilization" info="How many credits each action deducts from your balance.">
            <ul className="divide-y divide-line">
              {ACTION_ORDER.filter((a) => a in sub.costs).map((action) => {
                const cost = sub.costs[action];
                return (
                  <li key={action} className="flex items-baseline justify-between gap-md px-md py-2.5 sm:px-lg">
                    <span className="text-label-md font-normal text-on-surface">{ACTION_LABELS[action] ?? action}</span>
                    <span className="shrink-0 whitespace-nowrap text-label-md tabular text-on-surface-variant">
                      {cost === 0 ? "Free" : `${cost} ${cost === 1 ? "credit" : "credits"}`}
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="rounded-b-2xl border-t border-line bg-surface-container-low px-md py-3 text-body-sm text-on-surface-variant sm:px-lg">
              You&apos;re only charged when AI actually runs: reopening an analysis
              you&apos;ve already done, or interview questions you already have, is free.
            </p>
          </Panel>

          <InvoicesCard />
        </>
      )}

      <Panel flush title={<>Help &amp; support</>}>
        <div className="divide-y divide-line">
          <div className="flex flex-col gap-sm px-md py-3 sm:flex-row sm:items-center sm:justify-between sm:px-lg">
            <p className="min-w-0 text-body-sm text-on-surface-variant">
              Questions about your account, credits or a feature? Email{" "}
              <a href={SUPPORT_MAILTO} className={LINK}>
                {SUPPORT_EMAIL}
              </a>
              .
            </p>
          </div>
          {/* Not on a phone: the guide points at the sidebar, so there it
              opened the dashboard and showed nothing. */}
          <div className="flex items-center justify-between gap-md px-lg py-3 max-md:hidden">
            <p className="text-body-sm text-on-surface-variant">See the quick tour of what each section does, again.</p>
            <Link href="/dashboard?tour=1" className={`${BTN_SECONDARY} ${BTN_SM}`}>
              Replay guide
            </Link>
          </div>
        </div>
      </Panel>

      {/* The two ways out, last: leaving this device, then leaving for good. */}
      <section aria-label="Sign out" className={`${PANEL} flex items-center justify-between gap-md p-md sm:px-lg`}>
        <p className="text-body-sm text-on-surface-variant">Signs out of KripaX on this device.</p>
        <button onClick={handleSignOut} className={`${BTN_SECONDARY} ${BTN_MD}`}>
          <SignOut size={18} />
          Sign out
        </button>
      </section>

      <section aria-labelledby="danger-zone" className="flex flex-col gap-md rounded-2xl border border-error/30 bg-surface-container-lowest p-md sm:flex-row sm:items-center sm:justify-between sm:p-lg">
        <div className="min-w-0">
          <h2 id="danger-zone" className="flex items-center gap-xs text-headline-md text-on-surface">
            <span>Danger zone</span>
            <InfoTooltip text="Deletes your resumes, cover letters, job descriptions, career profile, and plan - immediately and permanently. See the Privacy Policy for exactly what happens to backups." />
          </h2>
          <p className="mt-xs text-body-sm text-on-surface-variant">
            Permanently delete your account and everything in it. This cannot be undone.
          </p>
        </div>
        <button
          onClick={() => setShowDelete(true)}
          className={`${BTN_SECONDARY} ${BTN_MD} border-error/40 text-error enabled:hover:border-error enabled:hover:bg-error-container`}
        >
          <Trash size={18} />
          Delete account
        </button>
      </section>

      {showDelete && <DeleteAccountModal onClose={() => setShowDelete(false)} />}

      <nav aria-label="Legal" className="flex flex-wrap justify-center gap-x-md gap-y-xs text-label-sm font-normal text-on-surface-variant">
        {[
          ["/terms", "Terms of Service"],
          ["/privacy", "Privacy Policy"],
          ["/refunds", "Refund Policy"],
          ["/cookies", "Cookie Policy"],
          ["/data-deletion", "Delete your data"],
        ].map(([href, label]) => (
          <Link key={href} href={href} className={`rounded-sm py-xs hover:text-on-surface hover:underline ${FOCUS_RING}`}>
            {label}
          </Link>
        ))}
      </nav>
    </Page>
  );
}
