/**
 * The public site is set in its own two fonts, in words as written. Mono
 * figures, "01" step numbers and mono capitals over every section read as
 * AI-generated (the user, 2026-12-13), so none of them may come back: labels
 * use EYEBROW or LABEL and figures FIGURE, from components/marketing/cta.ts.
 *
 * Mono is left for text that really is plain text: what an ATS reads out of
 * a PDF (<pre>, as in the app) and <code>.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import * as cta from "@/components/marketing/cta";

const web = join(__dirname, "..");
const files = ["app/(marketing)", "app/(site)", "app/blog", "app/pricing", "app/(auth)", "components/marketing", "components/blog", "components/auth"]
  .flatMap((dir) =>
    readdirSync(join(web, dir), { recursive: true, encoding: "utf8" })
      .filter((f) => f.endsWith(".tsx"))
      .map((f) => `${dir}/${f.replaceAll("\\", "/")}`),
  )
  .concat("components/plans/PublicPlanCards.tsx");

describe("type on the public site", () => {
  it("finds the pages", () => expect(files.length).toBeGreaterThan(30));

  it("keeps mono and capitals out of the shared styles", () => {
    for (const [name, style] of Object.entries(cta)) if (name !== "MONO") expect(style, name).not.toMatch(/mono|uppercase/);
  });

  it.each(files)("%s", (file) => {
    const src = readFileSync(join(web, file), "utf8");
    expect(src).not.toMatch(/padStart\(2/);
    expect(src.replace(/<(pre|code) className=\{`\$\{MONO\}/g, "")).not.toMatch(/\$\{MONO\}|font-mono|geist-mono/);
    expect(src).not.toMatch(/\buppercase\b/);
  });
});
