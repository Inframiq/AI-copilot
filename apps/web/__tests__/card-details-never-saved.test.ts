// @vitest-environment jsdom
// Card details are never saved (the user, 2026-12-09: "Card details should
// not be stored anywhere not even if the user wants to, let us not give
// that option").
//
// What this holds: Razorpay Checkout is opened with card saving off and
// with nothing that names a saved card, a Razorpay customer or a recurring
// payment; Checkout is opened from one file only; and KripaX has no card
// field of its own, so card details are typed into Razorpay's window and
// nowhere else. The API's half is tests/test_billing.py ("card details").
//
// What it can't hold: Razorpay's own record of a payment it processed.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readdirSync, readFileSync, statSync } from "fs";
import { join, relative } from "path";
import { checkoutOptions, openCheckout, type OpenCheckout } from "../lib/razorpay-checkout";

const ROOT = join(__dirname, "..");
const DIRS = ["app", "components", "lib"];
const CHECKOUT_FILE = join("lib", "razorpay-checkout.ts");

const ORDER: OpenCheckout = {
  key: "rzp_test_abc",
  orderId: "order_Test000001",
  amount: 60060,
  currency: "INR",
  name: "KripaX",
  description: "Premium",
  prefill: { name: "A B", email: "a@b.com", contact: "9000000000" },
  onSuccess: () => {},
  onFailure: () => {},
  onDismiss: () => {},
};

// Checkout options that save a card, show a saved one, or set up charging
// it again: none may be passed, at any depth.
const SAVING_OPTIONS = [
  "customer_id", "customer", "save", "token", "token_id", "recurring", "subscription_id",
  "subscription_card_change", "card", "method",
];

function keysOf(value: unknown): string[] {
  if (!value || typeof value !== "object") return [];
  return Object.entries(value as Record<string, unknown>).flatMap(([k, v]) => [k, ...keysOf(v)]);
}

export function savingProblems(options: Record<string, unknown>): string[] {
  const problems: string[] = [];
  if (options.remember_customer !== false) problems.push("remember_customer is not false");
  const keys = keysOf(options);
  for (const key of SAVING_OPTIONS) if (keys.includes(key)) problems.push(`passes ${key}`);
  // A prefilled card would mean KripaX held the card details.
  for (const key of Object.keys((options.prefill as object) ?? {})) {
    if (!["name", "email", "contact"].includes(key)) problems.push(`prefills ${key}`);
  }
  return problems;
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "node_modules" ? [] : sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

// A card field of KripaX's own (browsers fill these from saved cards), a
// second place that opens Checkout, or a saving option switched on.
const CARD_FIELD = /auto[Cc]omplete\s*=\s*\{?\s*["'`]cc-|(?:name|id|type)\s*=\s*\{?\s*["'`](?:card-?number|cardnumber|cc-?number|cvv|cvc|card-?expiry|cc-?exp)["'`]/;
const OPENS_CHECKOUT = /new\s+(?:window\.)?Razorpay\b|checkout\.razorpay\.com\/v1\/checkout/;
const SAVING_ON = /remember_customer\s*:(?!\s*false\b)|\b(?:customer_id|subscription_id|subscription_card_change)\s*:|\brecurring\s*:(?!\s*false\b)/;

export function sourceProblems(files: { path: string; text: string }[]): string[] {
  return files.flatMap(({ path, text }) =>
    text.split("\n").flatMap((line, i) => {
      const where = `${path}:${i + 1}`;
      const found: string[] = [];
      if (CARD_FIELD.test(line)) found.push(`${where}: a card field`);
      if (OPENS_CHECKOUT.test(line) && path !== CHECKOUT_FILE) found.push(`${where}: opens Checkout outside ${CHECKOUT_FILE}`);
      if (SAVING_ON.test(line)) found.push(`${where}: a card-saving option`);
      return found;
    })
  );
}

describe("card details are never saved", () => {
  beforeEach(() => {
    delete window.Razorpay;
  });
  afterEach(() => {
    delete window.Razorpay;
  });

  it("builds Checkout's options with card saving off", () => {
    const options = checkoutOptions(ORDER);
    expect(options.remember_customer).toBe(false);
    expect(savingProblems(options)).toEqual([]);
  });

  it("drops anything extra a caller puts in the prefill", () => {
    const sneaky = { ...ORDER, prefill: { ...ORDER.prefill, "card[number]": "4111111111111111", method: "card" } };
    const options = checkoutOptions(sneaky as OpenCheckout);
    expect(Object.keys(options.prefill as object).sort()).toEqual(["contact", "email", "name"]);
    expect(savingProblems(options)).toEqual([]);
  });

  it("opens Checkout with exactly those options", async () => {
    const seen: Record<string, unknown>[] = [];
    const open = vi.fn();
    window.Razorpay = class {
      constructor(options: Record<string, unknown>) {
        seen.push(options);
      }
      open = open;
      on() {}
    };
    await openCheckout(ORDER);
    expect(open).toHaveBeenCalledOnce();
    expect(seen).toHaveLength(1);
    expect(seen[0].remember_customer).toBe(false);
    expect(savingProblems(seen[0])).toEqual([]);
  });

  it("has no card field, no second Checkout and no saving option anywhere in the web app", () => {
    const files = DIRS.flatMap((d) => sourceFiles(join(ROOT, d))).map((path) => ({
      path: relative(ROOT, path),
      text: readFileSync(path, "utf8"),
    }));
    expect(files.some((f) => f.path === CHECKOUT_FILE)).toBe(true);
    expect(sourceProblems(files)).toEqual([]);
  });

  it("catches the options it exists for", () => {
    expect(savingProblems({ prefill: {} })).toEqual(["remember_customer is not false"]);
    expect(savingProblems({ remember_customer: true })).toEqual(["remember_customer is not false"]);
    expect(savingProblems({ remember_customer: false, customer_id: "cust_1" })).toEqual(["passes customer_id"]);
    expect(savingProblems({ remember_customer: false, recurring: true })).toEqual(["passes recurring"]);
    expect(savingProblems({ remember_customer: false, config: { display: { token: "x" } } })).toEqual(["passes token"]);
    expect(savingProblems({ remember_customer: false, prefill: { "card[number]": "4111" } })).toEqual([
      "prefills card[number]",
    ]);
  });

  it("catches the source patterns it exists for", () => {
    const found = sourceProblems([
      {
        path: join("components", "Bad.tsx"),
        text: [
          '<input autoComplete="cc-number" />',
          '<input name="cardnumber" />',
          "const c = new Razorpay({ key });",
          "const c = new window.Razorpay(options);",
          "remember_customer: true,",
          "customer_id: order.customer,",
          "recurring: true,",
          '<input autoComplete="organization" />',
          "remember_customer: false,",
          "const card = label.closest('div');",
        ].join("\n"),
      },
      { path: CHECKOUT_FILE, text: "const checkout = new Razorpay(checkoutOptions(o));" },
    ]);
    expect(found.map((f) => f.split(":")[1])).toEqual(["1", "2", "3", "4", "5", "6", "7"]);
  });
});
