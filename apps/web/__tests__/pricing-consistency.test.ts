import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PRICING } from "@/lib/pricing";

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
    expect(catalogEntry("premium")).toMatch(new RegExp(`"price_usd": ${PRICING.premiumPriceUsd},`));
    expect(catalogEntry("premium")).toMatch(new RegExp(`"price_inr": ${PRICING.premiumPriceInr},`));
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
