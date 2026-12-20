import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// KripaX went officially live on 2026-12-20: no page may call it a beta again.
// Scans every page and component for a Beta badge or "in beta" wording.
const ROOTS = ["app", "components", "lib"];
const SOURCE = /\.(tsx?|mdx?)$/;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return SOURCE.test(name) ? [path] : [];
  });
}

describe("no beta label", () => {
  it("no page or component marks KripaX as a beta", () => {
    const hits = ROOTS.flatMap((root) => files(join(process.cwd(), root)))
      .filter((file) => /BetaBadge|beta-badge|\bin beta\b|>\s*Beta\s*</i.test(readFileSync(file, "utf8")));
    expect(hits).toEqual([]);
  });
});
