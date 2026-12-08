import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PREMIUM_PRICE, PRICING } from "@/lib/pricing";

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
    expect(catalogEntry("premium")).toMatch(/"price_usd": PREMIUM_USD_CENTS \/ 100,/);
    expect(catalogEntry("premium")).toMatch(/"price_inr": PREMIUM_INR_PAISE \/ 100,/);
    const args = (name: string) =>
      credits.match(new RegExp(`${name} = _all_in\\(([\\d_]+), (\\d+), (\\d+)\\)`))?.slice(1).map((n) => Number(n.replace(/_/g, "")));
    // The rupee price is built from named parts (the GST invoice prints each).
    const constant = (name: string) => Number(credits.match(new RegExp(`^${name} = ([\\d_]+)\\s*$`, "m"))?.[1].replace(/_/g, ""));
    expect(credits).toMatch(/PREMIUM_INR_PAISE = _all_in\(PREMIUM_INR_BASE_PAISE, PREMIUM_INR_FEE_PERCENT, GST_PERCENT\)/);
    expect([constant("PREMIUM_INR_BASE_PAISE"), constant("PREMIUM_INR_FEE_PERCENT"), constant("GST_PERCENT")]).toEqual([
      PRICING.inr.base,
      PRICING.inrFeePercent,
      PRICING.gstPercent,
    ]);
    expect(args("PREMIUM_USD_CENTS")).toEqual([PRICING.usd.base, PRICING.usdFeePercent, 0]);
    expect(catalogEntry("free")).toMatch(/"price_usd": 0,/);
    expect(catalogEntry("free")).toMatch(/"price_inr": 0,/);
  });

  it("matches the API's credit allowances and costs", () => {
    const plan = credits.match(/PLAN_CREDITS[^=]*= \{"free": (\d+), "premium": (\d+)\}/);
    expect(plan?.slice(1).map(Number)).toEqual([PRICING.freeCredits, PRICING.premiumCredits]);
    const cost = (action: string) => Number(credits.match(new RegExp(`"${action}": (\\d+),`))?.[1]);
    expect(cost("tailor")).toBe(PRICING.costs.tailor);
    expect(cost("cover_letter")).toBe(PRICING.costs.coverLetter);
    expect(cost("analyze")).toBe(PRICING.costs.analyze);
  });

  it("matches the API's 30-day billing period", () => {
    expect(credits).toMatch(new RegExp(`BILLING_PERIOD = timedelta\\(days=${PRICING.premiumDays}\\)`));
  });
});

describe("all-in prices", () => {
  it("adds the processing fee, then GST on the whole", () => {
    // ₹499 + 2% (₹9.98) = ₹508.98, + 18% GST (₹91.62) = ₹600.60.
    expect(PRICING.inr).toEqual({ base: 49_900, fee: 998, gst: 9_162, total: 60_060 });
    // US$5 + 3% (US$0.15) = US$5.15, no GST.
    expect(PRICING.usd).toEqual({ base: 500, fee: 15, gst: 0, total: 515 });
    expect(PREMIUM_PRICE).toBe("₹600.60 (in India) or US$5.15 (outside India)");
  });
});

describe("policy pages describe a plan that is on sale", () => {
  const POLICIES = ["app/refunds/page.tsx", "app/terms/page.tsx", "app/privacy/page.tsx", "app/shipping/page.tsx", "app/pricing/page.tsx"];

  it.each(POLICIES)("%s never says payments aren't taken", (file) => {
    const text = read(file);
    expect(text).not.toMatch(/not on sale|do not take payment|if and when (we introduce )?paid plans/i);
  });

  it("links every page a payment reviewer checks from the footers", () => {
    for (const file of ["components/legal/SiteFooter.tsx", "components/marketing/LandingFooter.tsx"]) {
      const text = read(file);
      for (const href of ["/pricing", "/contact", "/terms", "/privacy", "/refunds", "/shipping"]) {
        expect(text, `${file} ${href}`).toContain(`"${href}"`);
      }
    }
  });
});
