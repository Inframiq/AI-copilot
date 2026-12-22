import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { INR_ADDED, INR_PRICE, INR_TOTAL, INR_WAS, PREMIUM_PRICE, PRICE_BREAKDOWN, PRICING, USD_PRICE, USD_WAS, percentOff } from "@/lib/pricing";

// The public pages (Pricing, Refunds, Shipping, Terms) state the price from
// lib/pricing.ts; the signed-in Plans page reads it from the API's catalog.
// A payment reviewer compares them, so they must never disagree.
const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const credits = read("../api/app/core/credits.py");

function catalogEntry(id: string): string {
  const start = credits.indexOf(`"id": "${id}"`);
  expect(start, id).toBeGreaterThan(-1);
  return credits.slice(start, credits.indexOf("}", start));
}

describe("one price everywhere", () => {
  it("matches the API catalog's Premium prices in rupees and dollars", () => {
    // The catalog shows the price before taxes and fees, like every page.
    expect(catalogEntry("premium")).toMatch(/"price_usd": PREMIUM_USD_BASE_CENTS \/ 100,/);
    expect(catalogEntry("premium")).toMatch(/"price_inr": PREMIUM_INR_BASE_PAISE \/ 100,/);
    // The rupee price is built from named parts (the GST invoice prints each).
    const constant = (name: string) => Number(credits.match(new RegExp(`^${name} = ([\\d_]+)\\s*$`, "m"))?.[1].replace(/_/g, ""));
    expect(credits).toMatch(/PREMIUM_INR_PAISE = _all_in\(PREMIUM_INR_BASE_PAISE, PREMIUM_INR_FEE_PERCENT, GST_PERCENT\)/);
    expect([constant("PREMIUM_INR_BASE_PAISE"), constant("PREMIUM_INR_FEE_PERCENT"), constant("GST_PERCENT")]).toEqual([
      PRICING.inr.base,
      PRICING.inrFeePercent,
      PRICING.gstPercent,
    ]);
    // No GST in dollars: an export, zero-rated under a LUT (the user, 2026-12-18).
    expect(credits).toMatch(/PREMIUM_USD_CENTS = _all_in\(PREMIUM_USD_BASE_CENTS, PREMIUM_USD_FEE_PERCENT, 0\)/);
    expect(constant("PREMIUM_USD_FEE_PERCENT")).toBe(PRICING.usdFeePercent);
    expect(constant("PREMIUM_USD_BASE_CENTS")).toBe(PRICING.usd.base);
    // The struck-through prices (the user, 2026-12-19), the same both sides.
    expect([constant("PREMIUM_INR_WAS_PAISE"), constant("PREMIUM_USD_WAS_CENTS")]).toEqual([PRICING.inrWas, PRICING.usdWas]);
    expect(catalogEntry("premium")).toMatch(/"was_usd": PREMIUM_USD_WAS_CENTS \/ 100,/);
    expect(catalogEntry("premium")).toMatch(/"was_inr": PREMIUM_INR_WAS_PAISE \/ 100,/);
    expect(catalogEntry("free")).toMatch(/"price_usd": 0,/);
    expect(catalogEntry("free")).toMatch(/"price_inr": 0,/);
  });

  it("matches the API's credit allowances and costs", () => {
    const plan = credits.match(/PLAN_CREDITS[^=]*= \{"free": (\d+), "premium": (\d+)\}/);
    expect(plan?.slice(1).map(Number)).toEqual([PRICING.freeCredits, PRICING.premiumCredits]);
    const cost = (action: string) => Number(credits.match(new RegExp(`"${action}": (\\d+),`))?.[1]);
    expect(cost("tailor")).toBe(PRICING.costs.tailor);
    expect(cost("tailor_basics")).toBe(PRICING.costs.tailorBasics);
    expect(cost("tailor_new_points")).toBe(PRICING.costs.tailorNewPoints);
    expect(cost("cover_letter")).toBe(PRICING.costs.coverLetter);
    expect(cost("analyze")).toBe(PRICING.costs.analyze);
    expect(cost("parse_resume")).toBe(PRICING.costs.parseResume);
    expect(cost("ats_check")).toBe(PRICING.costs.atsCheck);
    expect(cost("improve_resume")).toBe(PRICING.costs.improveResume);
    expect(cost("prep_questions")).toBe(PRICING.costs.prepQuestions);
    expect(cost("followup_answer")).toBe(PRICING.costs.followupAnswer);
    expect(cost("write_summary")).toBe(PRICING.costs.writeSummary);
    expect(cost("rewrite_bullet")).toBe(PRICING.costs.rewriteBullet);
  });

  it("matches the API's 30-day billing period", () => {
    expect(credits).toMatch(new RegExp(`BILLING_PERIOD = timedelta\\(days=${PRICING.premiumDays}\\)`));
  });
});

describe("all-in prices", () => {
  it("adds the processing fee, then GST on the whole", () => {
    // ₹399 + 2% (₹7.98) = ₹406.98, + 18% GST (₹73.26) = ₹480.24 (the user, 2026-12-20).
    expect(PRICING.inr).toEqual({ base: 39_900, fee: 798, gst: 7_326, total: 48_024 });
    // US$6.99 + 3% (US$0.21) = US$7.20, no GST.
    expect(PRICING.usd).toEqual({ base: 699, fee: 21, gst: 0, total: 720 });
  });
});

describe("prices are shown before taxes (the user, 2026-12-11)", () => {
  it("shows ₹399 and US$6.99, and always says what checkout adds", () => {
    expect([INR_PRICE, USD_PRICE, INR_TOTAL]).toEqual(["₹399", "US$6.99", "₹480.24"]);
    expect(PREMIUM_PRICE).toBe("₹399 (in India) or US$6.99 (outside India), plus taxes and fees,");
    // Struck through beside them, with the saving rounded down.
    expect([INR_WAS, USD_WAS]).toEqual(["₹499", "US$11.99"]);
    expect([percentOff(PRICING.inrWas, PRICING.inr.base), percentOff(PRICING.usdWas, PRICING.usd.base)]).toEqual([20, 41]);
    expect(INR_ADDED).toBe("+ 18% GST and 2% processing fee, added at checkout");
    expect(PRICE_BREAKDOWN).toContain("so checkout charges ₹480.24");
  });

  const SHOWN = [
    "lib/pricing.ts", "components/plans/PublicPlanCards.tsx", "components/plans/PlansComparison.tsx",
    "components/plans/PremiumOffer.tsx", "components/plans/CheckoutSheet.tsx", "app/(app)/plans/page.tsx",
    "app/pricing/page.tsx", "app/terms/page.tsx", "app/refunds/page.tsx", "app/shipping/page.tsx",
  ];
  it.each(SHOWN)("%s never calls a price inclusive of taxes", (file) => {
    // Whitespace collapsed: a sentence split over two source lines slipped
    // past the first version of this check.
    const text = read(file).replace(/\s+/g, " ");
    expect(text).not.toMatch(/\bincl\.|inclusive|incl(ude[sd]?)? (of )?(all )?(the )?(taxes|tax|gst)\b/i);
    // ("including the GST" stays allowed: a refund returning everything paid.)
  });
});

describe("policy pages describe a plan that is on sale", () => {
  const POLICIES = ["app/refunds/page.tsx", "app/terms/page.tsx", "app/privacy/page.tsx", "app/shipping/page.tsx", "app/pricing/page.tsx"];

  it.each(POLICIES)("%s never says payments aren't taken", (file) => {
    const text = read(file);
    expect(text).not.toMatch(/not on sale|do not take payment|if and when (we introduce )?paid plans/i);
  });

  it("links every page a payment reviewer checks from the footers", () => {
    for (const file of ["components/marketing/LandingFooter.tsx"]) {
      const text = read(file);
      for (const href of ["/pricing", "/contact", "/terms", "/privacy", "/refunds", "/shipping"]) {
        expect(text, `${file} ${href}`).toContain(`"${href}"`);
      }
    }
  });
});
