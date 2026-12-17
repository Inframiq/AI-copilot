"use client";
import { useState } from "react";
import { CTA_PRIMARY } from "@/components/marketing/cta";
import { ApiError, submitDeletionRequest, type DeletionRequestInput } from "@/lib/api-client";

const CONTACT_EMAIL = "support@inframiq.com";

const EMPTY: DeletionRequestInput = {
  email: "",
  name: "",
  requester_type: "account_holder",
  details: "",
  website: "",
};

const inputCls =
  "w-full rounded-[8px] border border-[var(--line)] bg-white px-md py-sm text-[16px] text-[var(--ink)] outline-none transition-[border-color,box-shadow] placeholder:text-[var(--slate-2)] hover:border-[var(--slate-2)] focus:border-[var(--blue)] focus:ring-3 focus:ring-[var(--blue)]/15";

export function DeletionRequestForm() {
  const [form, setForm] = useState(EMPTY);
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");

  const set = <K extends keyof DeletionRequestInput>(key: K, value: DeletionRequestInput[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setState("sending");
    setError("");
    try {
      await submitDeletionRequest(form);
      setState("sent");
    } catch (e) {
      setState("idle");
      setError(
        e instanceof ApiError && e.status === 429
          ? `Too many requests from this network. Please try again later, or email ${CONTACT_EMAIL}.`
          : `That didn't send. Please try again, or email ${CONTACT_EMAIL}.`,
      );
    }
  }

  if (state === "sent") {
    return (
      <div role="status" className="rounded-[8px] bg-[var(--mist)] p-lg">
        <p className="font-semibold text-[var(--ink)]">Request received.</p>
        <p className="mt-xs">
          We&apos;ll email <strong>{form.email}</strong> from {CONTACT_EMAIL} within
          7 days to confirm the request came from you. Nothing is deleted until you reply.
        </p>
      </div>
    );
  }

  return (
    <form
      onSubmit={submit}
      className="flex flex-col gap-lg rounded-[8px] bg-white p-md shadow-[0_0_0_1px_var(--line),0_32px_64px_-48px_rgba(0,0,0,0.4)] sm:p-xl"
    >
      <div className="flex flex-col gap-xs">
        <label htmlFor="dr-email" className="text-[15px] font-semibold text-[var(--ink)]">
          Your email address
        </label>
        <input
          id="dr-email"
          type="email"
          required
          maxLength={255}
          autoComplete="email"
          value={form.email}
          onChange={(e) => set("email", e.target.value)}
          className={inputCls}
        />
        <p className="text-[13px] leading-[1.55] text-[var(--slate)]">
          If you have an account, use the email you signed in with. We&apos;ll reply to this address.
        </p>
      </div>

      <div className="flex flex-col gap-xs">
        <label htmlFor="dr-name" className="text-[15px] font-semibold text-[var(--ink)]">
          Your name <span className="font-normal text-[var(--slate)]">(optional)</span>
        </label>
        <input
          id="dr-name"
          maxLength={255}
          autoComplete="name"
          value={form.name}
          onChange={(e) => set("name", e.target.value)}
          className={inputCls}
        />
      </div>

      <fieldset className="flex flex-col gap-xs">
        <legend className="text-[15px] font-semibold text-[var(--ink)] mb-xs">Which describes you?</legend>
        <label className="flex items-start gap-sm text-[15px] leading-[1.55] text-[var(--slate)] cursor-pointer">
          <input
            type="radio"
            name="requester_type"
            checked={form.requester_type === "account_holder"}
            onChange={() => set("requester_type", "account_holder")}
            className="mt-[4px] h-4 w-4 shrink-0 accent-[var(--blue)]"
          />
          I have, or had, a KripaX account and can&apos;t delete it myself
        </label>
        <label className="flex items-start gap-sm text-[15px] leading-[1.55] text-[var(--slate)] cursor-pointer">
          <input
            type="radio"
            name="requester_type"
            checked={form.requester_type === "not_a_user"}
            onChange={() => set("requester_type", "not_a_user")}
            className="mt-[4px] h-4 w-4 shrink-0 accent-[var(--blue)]"
          />
          I don&apos;t use KripaX, but I think a user entered my details
        </label>
      </fieldset>

      <div className="flex flex-col gap-xs">
        <label htmlFor="dr-details" className="text-[15px] font-semibold text-[var(--ink)]">
          What should we delete? <span className="font-normal text-[var(--slate)]">(optional)</span>
        </label>
        <textarea
          id="dr-details"
          rows={4}
          maxLength={2000}
          value={form.details}
          onChange={(e) => set("details", e.target.value)}
          placeholder="For example: my whole account, or my details in someone's contact list."
          className={`${inputCls} resize-none`}
        />
        <p className="text-[13px] leading-[1.55] text-[var(--slate)]">
          Please don&apos;t include passwords, ID numbers or other sensitive details. We&apos;ll never ask for them.
        </p>
      </div>

      {/* Hidden from people and screen readers. Bots fill every field. */}
      <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
        <label htmlFor="dr-website">Website</label>
        <input
          id="dr-website"
          tabIndex={-1}
          autoComplete="off"
          value={form.website}
          onChange={(e) => set("website", e.target.value)}
        />
      </div>

      {error && <p role="alert" className="text-[14px] text-[#9b1c1c]">{error}</p>}

      <button
        type="submit"
        disabled={state === "sending"}
        className={`${CTA_PRIMARY} h-12 self-start px-[24px] disabled:opacity-50`}
      >
        {state === "sending" ? "Sending…" : "Send deletion request"}
      </button>
    </form>
  );
}
