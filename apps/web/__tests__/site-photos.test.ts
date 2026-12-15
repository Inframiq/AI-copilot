import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..");
const PHOTOS = join(ROOT, "public", "photos");

function sources(dir: string): string[] {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const path = `${dir}/${e.name}`;
    if (e.isDirectory()) return sources(path);
    return /\.tsx?$/.test(e.name) ? [path] : [];
  });
}

const used = new Set(
  ["app", "components", "lib"].flatMap(sources).flatMap((file) =>
    [...readFileSync(join(ROOT, file), "utf8").matchAll(/\/photos\/([\w.-]+)/g)].map((m) => m[1]),
  ),
);
const held = readdirSync(PHOTOS).filter((f) => f !== "CREDITS.txt");

describe("photos on the website", () => {
  it("are files in this project, so none can break or need another site's login", () => {
    expect(used.size).toBeGreaterThan(0);
    expect([...used].filter((f) => !held.includes(f))).toEqual([]);
  });

  it("are each used", () => {
    expect(held.filter((f) => !used.has(f))).toEqual([]);
  });

  it("each have their source and licence on record", () => {
    const credits = readFileSync(join(PHOTOS, "CREDITS.txt"), "utf8");
    expect(held.filter((f) => !credits.split(/\r?\n/).some((l) => l.startsWith(`${f} `) && l.includes("https://")))).toEqual([]);
  });
});
