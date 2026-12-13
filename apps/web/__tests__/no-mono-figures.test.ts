/**
 * Numbers on the public site are set in the page's own font, as 1, 2, 3: in
 * the mono font, or as "01", they read as AI-generated (the user,
 * 2026-12-13). Figures use FIGURE from components/marketing/cta.ts.
 *
 * The one exception is the text an ATS reads out of a PDF (a <pre>), shown
 * as plain text here and in the app.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const web = join(__dirname, "..");
const files = ["app/(marketing)", "app/(site)", "app/blog", "app/pricing", "components/marketing", "components/blog"].flatMap((dir) =>
  readdirSync(join(web, dir), { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".tsx"))
    .map((f) => `${dir}/${f.replaceAll("\\", "/")}`),
).concat("components/plans/PublicPlanCards.tsx");

/** Digits as written, or an expression that prints one. */
const PRINTS_A_NUMBER = /\d|(?:\bi|index) \+ 1|\bscore\b|\.credits\b|\.per\b|\.length|Date\(|\bcost\b|\{(?:price|days|count|total|done)\b/i;

describe("numbers on the public site", () => {
  it("finds the pages", () => expect(files.length).toBeGreaterThan(25));

  it.each(files)("%s", (file) => {
    const src = readFileSync(join(web, file), "utf8");
    expect(src).not.toMatch(/padStart\(2/);
    const mono = [...src.matchAll(/<(?!pre\b)([\w.]+)\b[^<]*?\$\{(?:MONO|EYEBROW)\}[^<]*?\}`?\}?>([\s\S]*?)<\/\1>/g)].map((m) => m[2].replace(/className=\{?[`"][^`"]*[`"]\}?/g, ""));
    expect(mono.filter((text) => PRINTS_A_NUMBER.test(text))).toEqual([]);
  });
});
