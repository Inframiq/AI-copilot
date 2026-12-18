// The visitor's country, signed for the API (app/price-region; the user,
// 2026-12-18: price by location, never a toggle). The API checks the same
// shape and signature (apps/api/app/core/region.py).
import { describe, it, expect, vi, beforeEach } from "vitest";
import { createHmac } from "node:crypto";

const sent = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => sent.headers }));

import { GET } from "../app/price-region/route";

const API_TOKEN = /^([A-Z]{2})\.(\d{10})\.([0-9a-f]{64})$/;

describe("price-region", () => {
  beforeEach(() => {
    process.env.REGION_SIGNING_SECRET = "test-secret"; // pragma: allowlist secret
  });

  it("signs the country Vercel saw, for 15 minutes, in the shape the API reads", async () => {
    sent.headers = new Headers({ "x-vercel-ip-country": "us" });
    const res = await GET();
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    const body = await res.json();
    expect(body.country).toBe("US");
    const [, country, expires, sig] = body.token.match(API_TOKEN);
    expect(country).toBe("US");
    expect(sig).toBe(createHmac("sha256", "test-secret").update(`US.${expires}`).digest("hex"));
    const left = Number(expires) - Date.now() / 1000;
    expect(left).toBeGreaterThan(14 * 60);
    expect(left).toBeLessThanOrEqual(15 * 60);
  });

  it("in India, pre-fills the state by its GST code", async () => {
    sent.headers = new Headers({ "x-vercel-ip-country": "IN", "x-vercel-ip-country-region": "TG" });
    expect((await (await GET()).json()).state).toBe("36");
    sent.headers = new Headers({ "x-vercel-ip-country": "IN", "x-vercel-ip-country-region": "AP" });
    expect((await (await GET()).json()).state).toBe("37");
  });

  it("no country or no secret: no token, so the API charges rupees", async () => {
    sent.headers = new Headers();
    expect(await (await GET()).json()).toEqual({ country: null, state: null, token: null });
    process.env.REGION_SIGNING_SECRET = "";
    sent.headers = new Headers({ "x-vercel-ip-country": "US" });
    expect((await (await GET()).json()).token).toBeNull();
  });
});
