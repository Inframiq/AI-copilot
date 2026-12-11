"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle, Check, Copy, EnvelopeSimple, Question, X } from "@phosphor-icons/react";
import type { SupportCategory, SupportRequest } from "@career-copilot/types";
import { apiClient } from "@/lib/api-client";

export const SUPPORT_EMAIL = "support@inframiq.com";
/** A mail link with the subject filled in, so requests arrive labelled. */
export const SUPPORT_MAILTO = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("KripaX support request")}`;

export const SUPPORT_CATEGORIES: { value: SupportCategory; label: string }[] = [
  { value: "payment", label: "Payment or invoice" },
  { value: "credits", label: "Credits" },
  { value: "account", label: "Account or sign-in" },
  { value: "bug", label: "Something is not working" },
  { value: "other", label: "Other question" },
];
export const categoryLabel = (c: SupportCategory) => SUPPORT_CATEGORIES.find((x) => x.value === c)?.label ?? c;

const MIN_LENGTH = 10;
const MAX_LENGTH = 4000;
const QUERY_KEY = ["support-requests"];

const STATUS_LABEL: Record<SupportRequest["status"], string> = {
  open: "Waiting for a reply",
  answered: "Answered",
  closed: "Closed",
};

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/**
 * "Need help?" in the top bar, beside "Send feedback", on every page and at
 * every width. A customer raises a request here (a topic and a message) and
 * reads the reply under "Your requests"; a dot on the button marks a reply
 * not yet read. The support address stays at the foot for anyone who
 * prefers email.
 */
export function HelpButton() {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"new" | "mine">("new");
  const queryClient = useQueryClient();

  const { data: requests } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => apiClient.getSupportRequests(),
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const unread = requests?.some((r) => r.unread) ?? false;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // Opening the list reads every reply in it.
  useEffect(() => {
    if (!open || view !== "mine" || !unread) return;
    apiClient
      .markSupportRepliesSeen()
      .then(() =>
        queryClient.setQueryData<SupportRequest[]>(QUERY_KEY, (old) => old?.map((r) => ({ ...r, unread: false }))),
      )
      .catch(() => {});
  }, [open, view, unread, queryClient]);

  function show() {
    setView(unread ? "mine" : "new");
    setOpen(true);
  }

  return (
    <>
      {/* A labelled pill, not a bare icon: as an icon testers did not find
          where to raise a request (the user, 2026-12-11). "Help" where the top
          bar is full (phones, tablets, small laptops with the sidebar open);
          "Help & support" from 1280px up. */}
      <button
        type="button"
        onClick={show}
        aria-label={unread ? "Help and support: a reply is waiting" : "Help and support"}
        title="Raise a request or read replies"
        className="relative shrink-0 inline-flex items-center gap-1 sm:gap-xs rounded-full border border-outline-variant/50 bg-surface-container-lowest px-1.5 min-[380px]:px-2 sm:px-sm lg:px-md py-1 sm:py-xs text-label-sm font-semibold text-on-surface hover:bg-surface-container hover:border-outline-variant transition-colors"
      >
        <Question size={16} weight="bold" className="text-primary shrink-0" />
        <span className="xl:hidden">Help</span>
        <span className="hidden xl:inline">Help &amp; support</span>
        {unread && (
          <span
            data-testid="support-unread-dot"
            className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-error ring-2 ring-surface"
          />
        )}
      </button>

      {open &&
        createPortal(
          <>
            <div className="fixed inset-0 z-40 bg-on-surface/30 backdrop-blur-sm" onClick={() => setOpen(false)} />
            <div className="fixed inset-0 z-50 flex items-center justify-center p-md md:p-lg pointer-events-none">
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="help-title"
                className="pointer-events-auto w-full max-w-[30rem] max-h-[calc(100dvh-2rem)] overflow-y-auto bg-surface-container-lowest rounded-2xl border border-outline-variant/20 shadow-2xl p-lg flex flex-col gap-md"
              >
                <div className="flex items-center justify-between gap-md">
                  <div className="flex items-center gap-sm">
                    <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                      <Question size={18} weight="fill" className="text-primary" />
                    </div>
                    <h2 id="help-title" className="text-body-lg text-on-surface font-semibold">
                      Need help?
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Close"
                    className="text-on-surface-variant hover:bg-surface-container-high/50 p-xs rounded-full transition-colors"
                  >
                    <X size={18} />
                  </button>
                </div>

                <div role="tablist" aria-label="Support" className="grid grid-cols-2 gap-xs p-1 rounded-xl bg-surface-container">
                  {(
                    [
                      ["new", "New request"],
                      ["mine", "Your requests"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={view === key}
                      onClick={() => setView(key)}
                      className={`relative py-xs rounded-lg text-label-md font-semibold transition-colors ${
                        view === key
                          ? "bg-surface-container-lowest text-on-surface shadow-sm"
                          : "text-on-surface-variant hover:text-on-surface"
                      }`}
                    >
                      {label}
                      {key === "mine" && requests && requests.length > 0 && (
                        <span className="ml-xs text-on-surface-variant font-normal">({requests.length})</span>
                      )}
                      {key === "mine" && unread && (
                        <span className="absolute top-1.5 right-2 h-1.5 w-1.5 rounded-full bg-error" aria-hidden />
                      )}
                    </button>
                  ))}
                </div>

                {view === "new" ? <NewRequest onSent={() => setView("mine")} /> : <YourRequests requests={requests} />}

                <EmailFooter />
              </div>
            </div>
          </>,
          document.body,
        )}
    </>
  );
}

function NewRequest({ onSent }: { onSent: () => void }) {
  const queryClient = useQueryClient();
  const pathname = usePathname();
  const [category, setCategory] = useState<SupportCategory | "">("");
  const [message, setMessage] = useState("");
  const trimmed = message.trim();
  const ready = category !== "" && trimmed.length >= MIN_LENGTH;

  const send = useMutation({
    mutationFn: () =>
      apiClient.raiseSupportRequest({ category: category as SupportCategory, message: trimmed, page: pathname ?? undefined }),
    onSuccess: (created) => {
      queryClient.setQueryData<SupportRequest[]>(QUERY_KEY, (old) => [created, ...(old ?? [])]);
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
  });

  if (send.isSuccess) {
    return (
      <div className="flex flex-col items-center gap-sm text-center py-sm">
        <CheckCircle size={36} weight="fill" className="text-primary" />
        <p className="text-label-md text-on-surface font-semibold">Request sent</p>
        <p className="text-body-sm text-on-surface-variant max-w-[22rem]">
          The reply appears under Your requests, marked with a dot on the help button.
        </p>
        <button
          type="button"
          onClick={onSent}
          className="mt-xs px-lg py-sm rounded-lg text-label-sm font-semibold text-primary hover:bg-primary/5 transition-colors"
        >
          View your requests
        </button>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-sm"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready && !send.isPending) send.mutate();
      }}
    >
      <label className="flex flex-col gap-xs">
        <span className="text-label-sm text-on-surface-variant font-semibold">Topic</span>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value as SupportCategory | "")}
          className="w-full px-md py-sm bg-surface-container border border-outline-variant/40 rounded-xl text-body-sm text-on-surface outline-none focus:ring-2 focus:ring-primary focus:border-primary"
        >
          <option value="" disabled>
            Choose a topic
          </option>
          {SUPPORT_CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-xs">
        <span className="text-label-sm text-on-surface-variant font-semibold">Question or issue</span>
        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder={
            category === "payment"
              ? "What happened, and when. The payment date and amount help."
              : "Describe the question or issue."
          }
          rows={5}
          maxLength={MAX_LENGTH}
          className="w-full px-md py-sm bg-surface-container border border-outline-variant/40 rounded-xl text-body-sm text-on-surface outline-none focus:ring-2 focus:ring-primary focus:border-primary resize-none"
        />
      </label>
      {category === "payment" && (
        <p className="text-label-sm text-on-surface-variant">
          Never share card numbers, CVV, UPI PIN or OTPs. Support never asks for them.
        </p>
      )}
      {send.isError && (
        <p role="alert" className="text-label-sm text-error">
          {send.error instanceof Error ? send.error.message : "The request could not be sent. Try again."}
        </p>
      )}
      <div className="flex items-center justify-between gap-sm">
        <span className="text-label-sm text-on-surface-variant">
          {trimmed.length > 0 && trimmed.length < MIN_LENGTH ? `At least ${MIN_LENGTH} characters` : ""}
        </span>
        <button
          type="submit"
          disabled={!ready || send.isPending}
          className="px-lg py-sm rounded-lg text-label-sm font-semibold text-on-primary bg-primary hover:opacity-90 transition-opacity disabled:opacity-40"
        >
          {send.isPending ? "Sending..." : "Send request"}
        </button>
      </div>
    </form>
  );
}

function YourRequests({ requests }: { requests: SupportRequest[] | undefined }) {
  if (!requests) return <p className="text-body-sm text-on-surface-variant py-sm">Loading...</p>;
  if (requests.length === 0) {
    return <p className="text-body-sm text-on-surface-variant py-sm">No requests yet.</p>;
  }
  return (
    <ul className="flex flex-col gap-sm">
      {requests.map((r) => (
        <li key={r.id} className="rounded-xl border border-outline-variant/30 p-md flex flex-col gap-xs">
          <div className="flex items-center justify-between gap-sm">
            <span className="text-label-sm font-semibold text-on-surface">{categoryLabel(r.category)}</span>
            <span
              className={`text-label-sm font-semibold ${
                r.status === "answered" ? "text-primary" : r.status === "open" ? "text-on-surface-variant" : "text-outline"
              }`}
            >
              {STATUS_LABEL[r.status]}
            </span>
          </div>
          <span className="text-label-sm text-on-surface-variant">Sent {formatDate(r.created_at)}</span>
          <p className="text-body-sm text-on-surface whitespace-pre-wrap break-words">{r.message}</p>
          {r.reply && (
            <div className="mt-xs rounded-lg bg-primary/5 border border-primary/15 p-sm flex flex-col gap-xs">
              <span className="text-label-sm font-semibold text-primary">
                Reply{r.replied_at ? `, ${formatDate(r.replied_at)}` : ""}
                {r.unread && <span className="ml-xs text-error">New</span>}
              </span>
              <p className="text-body-sm text-on-surface whitespace-pre-wrap break-words">{r.reply}</p>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

function EmailFooter() {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(SUPPORT_EMAIL);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // No clipboard access: the address is on screen to copy by hand.
    }
  }

  return (
    <div className="border-t border-outline-variant/20 pt-md flex flex-col gap-sm">
      <p className="text-label-sm text-on-surface-variant">
        Or email <span className="font-semibold text-on-surface">{SUPPORT_EMAIL}</span>
      </p>
      <div className="grid grid-cols-2 gap-sm">
        <a
          href={SUPPORT_MAILTO}
          className="flex items-center justify-center gap-xs py-xs rounded-xl text-label-sm font-semibold border border-outline-variant/40 text-on-surface hover:bg-surface-container-high/50 transition-colors"
        >
          <EnvelopeSimple size={16} />
          Email support
        </a>
        <button
          type="button"
          onClick={copy}
          className="flex items-center justify-center gap-xs py-xs rounded-xl text-label-sm font-semibold border border-outline-variant/40 text-on-surface hover:bg-surface-container-high/50 transition-colors"
        >
          {copied ? <Check size={16} /> : <Copy size={16} />}
          {copied ? "Copied" : "Copy address"}
        </button>
      </div>
    </div>
  );
}
