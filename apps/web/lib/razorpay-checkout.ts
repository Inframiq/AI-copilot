// Razorpay Standard Checkout in the browser. Loads checkout.js once, when
// someone is about to pay (never on page load), and opens it for an order
// the API made. Nothing here decides a payment succeeded: the handler's
// three values go to POST /billing/verify, and only the API's answer (and
// the subscription it returns) says Premium was added.

const SRC = "https://checkout.razorpay.com/v1/checkout.js";

export interface CheckoutSuccess {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

export interface CheckoutFailure {
  error?: { code?: string; description?: string; reason?: string };
}

interface CheckoutInstance {
  open: () => void;
  on: (event: "payment.failed", cb: (r: CheckoutFailure) => void) => void;
}

type CheckoutCtor = new (options: Record<string, unknown>) => CheckoutInstance;

declare global {
  interface Window {
    Razorpay?: CheckoutCtor;
  }
}

let loading: Promise<CheckoutCtor> | null = null;

/** checkout.js, loaded once. The page's CSP lets it in: a script our own
 * nonced code adds is trusted ('strict-dynamic'), and lib/csp allows the
 * frames and requests it makes. */
export function loadCheckout(): Promise<CheckoutCtor> {
  if (typeof window !== "undefined" && window.Razorpay) return Promise.resolve(window.Razorpay);
  if (loading) return loading;
  loading = new Promise<CheckoutCtor>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SRC;
    script.async = true;
    script.onload = () => (window.Razorpay ? resolve(window.Razorpay) : reject(new Error("Checkout did not load.")));
    script.onerror = () => {
      loading = null;
      script.remove();
      reject(new Error("Checkout could not load. Check the connection and try again."));
    };
    document.head.appendChild(script);
  });
  return loading;
}

export interface OpenCheckout {
  key: string;
  orderId: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  prefill: { name?: string; email?: string; contact?: string };
  onSuccess: (r: CheckoutSuccess) => void;
  onFailure: (r: CheckoutFailure) => void;
  onDismiss: () => void;
}

/**
 * What Checkout is opened with. Card details are never saved (the user,
 * 2026-12-09: "not even if the user wants to"): remember_customer is off,
 * so Checkout has no "Save this card" box and no "Save your card" prompt
 * (checked against the test checkout), and nothing here names a Razorpay
 * customer, a saved card or a recurring payment.
 * __tests__/card-details-never-saved.test.ts fails the build if that
 * changes.
 */
export function checkoutOptions(o: OpenCheckout): Record<string, unknown> {
  return {
    key: o.key,
    order_id: o.orderId,
    amount: o.amount,
    currency: o.currency,
    name: o.name,
    description: o.description,
    prefill: { name: o.prefill.name, email: o.prefill.email, contact: o.prefill.contact },
    theme: { color: "#1b3a8f" },
    remember_customer: false,
    // The handler, not callback_url: a standard web integration (the docs).
    handler: o.onSuccess,
    modal: { ondismiss: o.onDismiss, confirm_close: true },
  };
}

export async function openCheckout(o: OpenCheckout): Promise<void> {
  const Razorpay = await loadCheckout();
  const checkout = new Razorpay(checkoutOptions(o));
  checkout.on("payment.failed", o.onFailure);
  checkout.open();
}
