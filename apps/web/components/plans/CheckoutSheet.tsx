"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { CaretDown, CheckCircle, CircleNotch, DownloadSimple, WarningCircle } from "@phosphor-icons/react";
import { Sheet, SheetBody, SheetHeader } from "@/components/ui/Sheet";
import { FOCUS_RING } from "@/lib/focus";
import { apiClient, ApiError, type CouponQuote, type OrderDetails, type PaymentStatus } from "@/lib/api-client";
import { openCheckout } from "@/lib/razorpay-checkout";
import { PRICING, money } from "@/lib/pricing";
import type { Subscription } from "@career-copilot/types";
import { formatDate } from "@/lib/format-date";
import { gstinValid, normalizeGstin } from "@/lib/gstin";

type Step =
  | { kind: "ready" }
  | { kind: "starting" }
  | { kind: "paying" }
  | { kind: "confirming" }
  | { kind: "done"; until: string | null; balance: number; orderId: string }
  | { kind: "waiting" }
  | { kind: "failed"; message: string };

// How long the sheet keeps asking before it says the payment is still
// being confirmed. The API asks Razorpay on every poll.
const POLL_MS = 3000;
const POLL_FOR_MS = 60_000;

const dateOf = (sub: Subscription) =>
  sub.current_period_end
    ? formatDate(sub.current_period_end)
    : null;

/**
 * Premium through Razorpay Checkout: the API makes the order at its own
 * price, Checkout takes the payment, and the API decides whether it went
 * through (signature, then Razorpay's own record). Premium shows as added
 * only from the API's answer, never from Checkout's handler alone.
 */
export function CheckoutSheet({
  mode = "upgrade",
  prefill,
  onClose,
  onPaid,
}: {
  mode?: "upgrade" | "renew";
  prefill?: { name?: string; contact?: string };
  onClose: () => void;
  onPaid?: () => void;
}) {
  const queryClient = useQueryClient();
  const [step, setStep] = useState<Step>({ kind: "ready" });
  const failureRef = useRef<string | null>(null);
  const [business, setBusiness] = useState({ open: false, gstin: "", name: "" });
  // A coupon code: the API works out the price with it (POST /billing/coupon)
  // and again when the order is made; nothing here decides a discount.
  const [coupon, setCoupon] = useState<{
    open: boolean; code: string; applied: CouponQuote | null; error: string | null; checking: boolean;
  }>({ open: false, code: "", applied: null, error: null, checking: false });
  const [invoiceState, setInvoiceState] = useState<"idle" | "busy" | "error">("idle");
  const alive = useRef(true);
  // Set in the effect too, not just the ref's start: React mounts twice in
  // development, and a cleanup-only flag stayed false after the remount.
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const busy = step.kind === "starting" || step.kind === "paying" || step.kind === "confirming";

  function settled(result: PaymentStatus, orderId: string) {
    queryClient.setQueryData(["subscription"], result.subscription);
    void queryClient.invalidateQueries({ queryKey: ["subscription"] });
    void queryClient.invalidateQueries({ queryKey: ["invoices"] });
    if (result.status === "paid" && result.subscription.plan === "premium") {
      setStep({
        kind: "done",
        until: dateOf(result.subscription),
        balance: result.subscription.credits_remaining,
        orderId,
      });
      onPaid?.();
      return true;
    }
    return false;
  }

  async function poll(orderId: string) {
    const until = Date.now() + POLL_FOR_MS;
    while (alive.current && Date.now() < until) {
      await new Promise((r) => setTimeout(r, POLL_MS));
      try {
        const result = await apiClient.getPremiumOrder(orderId);
        if (!alive.current) return;
        if (settled(result, orderId)) return;
      } catch {
        // Keep asking until the time is up.
      }
    }
    if (alive.current) setStep({ kind: "waiting" });
  }

  const gstin = normalizeGstin(business.gstin);
  const businessName = business.name.trim().replace(/\s+/g, " ");
  const wantsBusiness = business.open && (gstin !== "" || businessName !== "");
  const businessError = !wantsBusiness
    ? null
    : !gstinValid(gstin)
      ? "Enter a valid 15-character GSTIN."
      : !businessName
        ? "Enter the business name as registered for GST."
        : null;

  async function downloadInvoice(orderId: string) {
    setInvoiceState("busy");
    try {
      const doc = (await apiClient.listInvoices()).find((d) => d.kind === "invoice" && d.order_id === orderId);
      if (!doc) throw new Error("not issued yet");
      await apiClient.downloadInvoice(doc);
      if (alive.current) setInvoiceState("idle");
    } catch {
      if (alive.current) setInvoiceState("error");
    }
  }

  async function applyCoupon() {
    const code = coupon.code.replace(/\s+/g, "").toUpperCase();
    if (!code || coupon.checking) return;
    setCoupon((c) => ({ ...c, checking: true, error: null }));
    try {
      const quote = await apiClient.quoteCoupon(code);
      if (alive.current) setCoupon((c) => ({ ...c, checking: false, applied: quote, code: quote.code }));
    } catch (err) {
      const message =
        err instanceof ApiError && err.status === 422 && typeof err.detail === "string"
          ? err.detail
          : err instanceof ApiError && err.status === 429
            ? "Too many tries. Wait a minute and try again."
            : "The coupon could not be checked. Try again.";
      if (alive.current) setCoupon((c) => ({ ...c, checking: false, applied: null, error: message }));
    }
  }

  function removeCoupon() {
    setCoupon({ open: true, code: "", applied: null, error: null, checking: false });
  }

  async function pay() {
    if (businessError) return;
    failureRef.current = null;
    setStep({ kind: "starting" });
    const details: OrderDetails = {
      ...(wantsBusiness ? { business_gstin: gstin, business_name: businessName } : {}),
      ...(coupon.applied ? { coupon_code: coupon.applied.code } : {}),
    };
    let order;
    try {
      order = await apiClient.createPremiumOrder(Object.keys(details).length ? details : undefined);
    } catch (err) {
      setStep({ kind: "failed", message: err instanceof Error ? err.message : "Could not start the payment." });
      return;
    }
    if (order.amount !== price.total) {
      // The coupon changed between applying it and paying: never open
      // Checkout at a price the customer hasn't seen.
      setCoupon((c) => ({ ...c, applied: null }));
      setStep({
        kind: "failed",
        message: "The price changed since the coupon was applied. Check the total and pay again.",
      });
      return;
    }
    try {
      await openCheckout({
        key: order.key_id,
        orderId: order.order_id,
        amount: order.amount,
        currency: order.currency,
        name: order.name,
        description: order.description,
        prefill: { name: prefill?.name, email: order.email ?? undefined, contact: prefill?.contact },
        onSuccess: async (response) => {
          setStep({ kind: "confirming" });
          try {
            const result = await apiClient.verifyPremiumPayment(response);
            if (!alive.current || settled(result, order.order_id)) return;
            await poll(order.order_id);
          } catch (err) {
            if (!alive.current) return;
            if (err instanceof ApiError && err.status === 400) {
              setStep({
                kind: "failed",
                message: "This payment could not be verified, so Premium was not added. If money left the account, Razorpay returns it, or contact support.",
              });
            } else {
              // The payment may well have gone through: keep asking.
              await poll(order.order_id);
            }
          }
        },
        onFailure: (r) => {
          failureRef.current = r.error?.description || "The payment did not go through.";
        },
        onDismiss: () => {
          if (!alive.current) return;
          setStep(failureRef.current ? { kind: "failed", message: failureRef.current } : { kind: "ready" });
        },
      });
      setStep((s) => (s.kind === "starting" ? { kind: "paying" } : s));
    } catch (err) {
      setStep({ kind: "failed", message: err instanceof Error ? err.message : "Checkout could not open." });
    }
  }

  const quote = coupon.applied;
  const price = quote
    ? { list: quote.list_base, discount: quote.discount, fee: quote.fee, gst: quote.gst, total: quote.total }
    : { list: PRICING.inr.base, discount: 0, fee: PRICING.inr.fee, gst: PRICING.inr.gst, total: PRICING.inr.total };
  const totalText = `₹${money(price.total)}`;
  return (
    <Sheet labelledBy="checkout-title" describedBy="checkout-help" onClose={onClose} dismissible={!busy}>
      <SheetBody>
        {step.kind === "done" ? (
          <>
            <div className="flex flex-col items-center text-center gap-sm pt-sm">
              <span className="grid h-16 w-16 place-items-center rounded-full bg-primary-fixed" aria-hidden>
                <CheckCircle size={40} weight="fill" className="text-success-accent" />
              </span>
              <p className="font-label-caps text-label-caps uppercase text-primary mt-xs">Payment confirmed</p>
              <h2 id="checkout-title" className="text-headline-md text-on-surface">
                Premium is active
              </h2>
              <p id="checkout-help" className="text-body-md text-on-surface-variant max-w-[28rem]">
                {PRICING.premiumCredits} credits added to your balance. Premium does not renew automatically.
              </p>
            </div>
            <dl className="rounded-xl border border-outline-variant/30 divide-y divide-outline-variant/20 text-body-sm">
              <Row label="Credits now" value={step.balance.toLocaleString("en-IN")} strong />
              {step.until && <Row label="Premium until" value={step.until} />}
            </dl>
            <div className="flex flex-col gap-xs">
              <button type="button" onClick={onClose} data-autofocus className={primaryBtn}>Done</button>
              <button
                type="button"
                onClick={() => downloadInvoice(step.orderId)}
                disabled={invoiceState === "busy"}
                className={secondaryBtn}
              >
                <span className="inline-flex items-center gap-xs">
                  {invoiceState === "busy" ? (
                    <CircleNotch size={16} className="animate-spin" />
                  ) : (
                    <DownloadSimple size={16} />
                  )}
                  Download tax invoice
                </span>
              </button>
              {invoiceState === "error" && (
                <p role="alert" className="text-caption text-on-surface-variant text-center">
                  The invoice could not be downloaded right now. It is also under Account, Invoices.
                </p>
              )}
            </div>
          </>
        ) : step.kind === "waiting" ? (
          <>
            <SheetHeader eyebrow="Premium" titleId="checkout-title" title="Confirming the payment" descriptionId="checkout-help">
              Razorpay has not confirmed the payment yet. Premium is added as soon as it does, usually within a few
              minutes. There is no need to pay again.
            </SheetHeader>
            <button type="button" onClick={onClose} data-autofocus className={primaryBtn}>Close</button>
          </>
        ) : (
          <>
            <SheetHeader
              eyebrow="Premium"
              titleId="checkout-title"
              title={mode === "renew" ? "Renew Premium" : "Upgrade to Premium"}
              descriptionId="checkout-help"
            >
              Adds {PRICING.premiumCredits} credits to your balance, for {PRICING.premiumDays} days. One payment,
              no automatic renewal.
            </SheetHeader>

            <dl className="rounded-xl border border-outline-variant/30 divide-y divide-outline-variant/20 text-body-sm">
              <Row label="Premium, 30 days" value={`₹${money(price.list)}`} />
              {quote && <Row label={`Coupon ${quote.code}`} value={`-₹${money(price.discount)}`} accent />}
              <Row label={`Payment processing (${PRICING.inrFeePercent}%)`} value={`₹${money(price.fee)}`} />
              <Row label={`GST (${PRICING.gstPercent}%)`} value={`₹${money(price.gst)}`} />
              <Row label="Total" value={totalText} strong />
            </dl>

            <div className="rounded-xl border border-outline-variant/30">
              <button
                type="button"
                aria-expanded={coupon.open}
                aria-controls="checkout-coupon"
                onClick={() => setCoupon((c) => ({ ...c, open: !c.open }))}
                disabled={busy}
                className={`w-full flex items-center justify-between gap-sm px-md py-xs text-body-sm text-on-surface rounded-xl ${FOCUS_RING}`}
              >
                {quote ? `Coupon ${quote.code} applied` : "Have a coupon code?"}
                <CaretDown size={14} className={`shrink-0 transition-transform ${coupon.open ? "rotate-180" : ""}`} />
              </button>
              {coupon.open && (
                <div id="checkout-coupon" className="flex flex-col gap-xs px-md pb-sm">
                  {quote ? (
                    <div className="flex items-center justify-between gap-sm">
                      <p className="text-caption text-on-surface-variant">
                        ₹{money(price.discount)} off the price. GST and the processing fee are on the reduced price.
                      </p>
                      <button
                        type="button"
                        onClick={removeCoupon}
                        disabled={busy}
                        className={`shrink-0 text-caption font-semibold text-primary hover:underline rounded ${FOCUS_RING}`}
                      >
                        Remove
                      </button>
                    </div>
                  ) : (
                    <form
                      className="flex items-end gap-xs"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void applyCoupon();
                      }}
                    >
                      <label className="flex flex-col gap-1 text-caption text-on-surface-variant flex-1 min-w-0">
                        Coupon code
                        <input
                          value={coupon.code}
                          onChange={(e) => setCoupon((c) => ({ ...c, code: e.target.value, error: null }))}
                          maxLength={32}
                          autoComplete="off"
                          spellCheck={false}
                          disabled={busy || coupon.checking}
                          className={`${inputCls} uppercase`}
                        />
                      </label>
                      <button
                        type="submit"
                        disabled={busy || coupon.checking || !coupon.code.trim()}
                        className={`shrink-0 px-md py-xs rounded-lg text-label-md font-semibold text-primary border border-outline-variant/40 hover:bg-surface-container-low transition-colors disabled:opacity-60 ${FOCUS_RING}`}
                      >
                        {coupon.checking ? <CircleNotch size={16} className="animate-spin" aria-label="Checking" /> : "Apply"}
                      </button>
                    </form>
                  )}
                  {coupon.error && <p role="alert" className="text-caption text-error">{coupon.error}</p>}
                </div>
              )}
            </div>

            <p className="text-body-sm text-on-surface-variant">
              {mode === "renew"
                ? `Renewing before Premium ends keeps the credits left and adds ${PRICING.premiumDays} days to the end date.`
                : "Credits already on the account are kept."}{" "}
              Credits left when Premium ends expire.
            </p>
            <p className="text-caption text-on-surface-variant">
              Paid in Indian rupees through Razorpay. Card details are not saved. Cards issued outside India
              can&apos;t be used yet. By paying, you
              agree to the <Link href="/terms" className="text-primary hover:underline">Terms</Link> and the{" "}
              <Link href="/refunds" className="text-primary hover:underline">Refund Policy</Link>.{" "}
              <Link href="/plans" onClick={onClose} className="text-primary hover:underline">Compare plans</Link>
            </p>

            <div className="rounded-xl border border-outline-variant/30">
              <button
                type="button"
                aria-expanded={business.open}
                aria-controls="checkout-business"
                onClick={() => setBusiness((b) => ({ ...b, open: !b.open }))}
                disabled={busy}
                className={`w-full flex items-center justify-between gap-sm px-md py-xs text-body-sm text-on-surface rounded-xl ${FOCUS_RING}`}
              >
                Add GST details for a business (optional)
                <CaretDown size={14} className={`shrink-0 transition-transform ${business.open ? "rotate-180" : ""}`} />
              </button>
              {business.open && (
                <div id="checkout-business" className="flex flex-col gap-xs px-md pb-sm">
                  <p className="text-caption text-on-surface-variant">
                    Printed on the tax invoice so the business can claim the GST. Leave empty for a personal invoice.
                  </p>
                  <label className="flex flex-col gap-1 text-caption text-on-surface-variant">
                    GSTIN
                    <input
                      value={business.gstin}
                      onChange={(e) => setBusiness((b) => ({ ...b, gstin: e.target.value }))}
                      maxLength={20}
                      autoComplete="off"
                      spellCheck={false}
                      disabled={busy}
                      placeholder="15 characters"
                      className={`${inputCls} uppercase`}
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-caption text-on-surface-variant">
                    Business name
                    <input
                      value={business.name}
                      onChange={(e) => setBusiness((b) => ({ ...b, name: e.target.value }))}
                      maxLength={200}
                      autoComplete="organization"
                      disabled={busy}
                      className={inputCls}
                    />
                  </label>
                  {businessError && (business.gstin.length >= 15 || business.name) && (
                    <p className="text-caption text-error">{businessError}</p>
                  )}
                </div>
              )}
            </div>

            {step.kind === "failed" && (
              <p role="alert" className="flex items-start gap-xs text-body-sm text-error">
                <WarningCircle size={18} className="shrink-0 mt-0.5" />
                {step.message}
              </p>
            )}

            <button
              type="button"
              onClick={pay}
              disabled={busy || businessError !== null}
              data-autofocus
              className={primaryBtn}
            >
              {busy ? (
                <span className="inline-flex items-center gap-xs">
                  <CircleNotch size={16} className="animate-spin" />
                  {step.kind === "confirming" ? "Confirming the payment..." : "Opening checkout..."}
                </span>
              ) : step.kind === "failed" ? (
                "Try again"
              ) : (
                `Pay ${totalText}`
              )}
            </button>
          </>
        )}
      </SheetBody>
    </Sheet>
  );
}

const primaryBtn = `w-full py-sm rounded-lg text-label-md font-semibold bg-primary text-on-primary hover:bg-primary-container transition-colors disabled:opacity-60 ${FOCUS_RING}`;

const secondaryBtn = `w-full py-sm rounded-lg text-label-md font-semibold text-primary border border-outline-variant/40 hover:bg-surface-container-low transition-colors disabled:opacity-60 ${FOCUS_RING}`;

const inputCls = `w-full rounded-lg border border-outline-variant/50 bg-surface px-sm py-xs text-body-sm text-on-surface ${FOCUS_RING}`;

function Row({ label, value, strong = false, accent = false }: { label: string; value: string; strong?: boolean; accent?: boolean }) {
  return (
    <div
      className={`flex items-center justify-between gap-sm px-md py-xs ${
        strong ? "font-semibold text-on-surface" : accent ? "text-success-accent" : "text-on-surface-variant"
      }`}
    >
      <dt>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}
