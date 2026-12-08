import { describe, it, expect } from "vitest";
import nextConfig, { CHECKOUT_PAGES } from "../next.config";

// Test WEB-001: the headers every page is served with. The per-request CSP
// is built in lib/csp.ts and covered by csp.test.ts.
describe("security headers", () => {
  it("sends the browser protections on every path and no framework banner", async () => {
    expect(nextConfig.poweredByHeader).toBe(false);
    const rules = await nextConfig.headers!();
    const all = rules.find((r) => r.source === "/:path*");
    const headers = Object.fromEntries(all!.headers.map((h) => [h.key, h.value]));
    expect(headers).toMatchObject({
      "X-Frame-Options": "DENY",
      "Content-Security-Policy": "frame-ancestors 'none'",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Strict-Transport-Security": "max-age=63072000; includeSubDomains",
      "Cross-Origin-Opener-Policy": "same-origin",
    });
    expect(headers["Permissions-Policy"]).toContain("camera=()");
  });

  it("lets only the checkout pages keep a handle on the popups they open", async () => {
    const rules = await nextConfig.headers!();
    const coop = (source: string) =>
      rules.filter((r) => r.source === source).flatMap((r) => r.headers)
        .filter((h) => h.key === "Cross-Origin-Opener-Policy").map((h) => h.value);
    expect(CHECKOUT_PAGES).toEqual(["/plans", "/onboarding"]);
    for (const page of CHECKOUT_PAGES) expect(coop(page)).toEqual(["same-origin-allow-popups"]);
    // Every other loosening would have to be listed here on purpose.
    const loosened = rules.filter((r) => r.source !== "/:path*").map((r) => r.source);
    expect(loosened).toEqual(CHECKOUT_PAGES);
    // ...and the rule for every page comes first, so these override it there only.
    expect(rules[0].source).toBe("/:path*");
  });
});
