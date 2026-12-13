/**
 * How it works, Features, ATS Checker and Accuracy are real pages (the user, 2026-12-12:
 * "i want multiple pages, i don't want an spa"): reachable from the nav and
 * the footer, listed for search engines, and each landing section links on to
 * its page.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import sitemap from "@/app/sitemap";

const web = join(__dirname, "..");
const read = (p: string) => readFileSync(join(web, p), "utf8");
const PAGES = ["/how-it-works", "/features", "/ats-checker", "/accuracy"];

describe("the site's inner pages", () => {
  it("exist as pages", () => {
    for (const p of PAGES) expect(() => read(`app/(site)${p}/page.tsx`)).not.toThrow();
  });

  it("are in the sitemap", () => {
    const paths = sitemap().map((e) => new URL(e.url).pathname);
    for (const p of PAGES) expect(paths).toContain(p);
  });

  it("are what the nav and the footer link to, not sections of the landing page", () => {
    for (const file of ["components/marketing/LandingNav.tsx", "components/marketing/LandingFooter.tsx"]) {
      const src = read(file);
      for (const p of PAGES) expect(src).toContain(`href: "${p}"`);
      expect(src).not.toMatch(/href: "\/#(transformation|features|trust)"/);
    }
  });

  it("are linked from the landing section they go deeper on", () => {
    expect(read("components/marketing/Transformation.tsx")).toContain('href="/how-it-works"');
    expect(read("components/marketing/Capabilities.tsx")).toContain('href="/features"');
    expect(read("components/marketing/AtsScore.tsx")).toContain('href="/ats-checker"');
    expect(read("components/marketing/Trust.tsx")).toContain('href="/accuracy"');
  });

  it("each have their own title, description and canonical address", () => {
    for (const p of PAGES) {
      const src = read(`app/(site)${p}/page.tsx`);
      expect(src).toMatch(/title: "[^"]{10,}"/);
      expect(src).toMatch(/description:\s*\n?\s*"[^"]{60,160}"/);
      expect(src).toContain(`canonical: "${p}"`);
    }
  });
});
