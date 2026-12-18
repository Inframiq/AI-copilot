import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { ISO_TO_GST } from "@/lib/gst-states";

/**
 * Where the visitor is, signed, for the API to price Premium (the user,
 * 2026-12-18: no India/International toggle; nobody in India pays in
 * dollars). Vercel names the country the request came from
 * (x-vercel-ip-country); this signs it with REGION_SIGNING_SECRET, which
 * the API on Render holds too, so a browser can't name a country itself.
 * The token lasts TOKEN_FOR_S: checkout asks for a fresh one.
 *
 * Without the header (local runs) or the secret, there is no token, and
 * the API prices in rupees. A card issued in India is refused on a dollar
 * order whatever the token says (apps/api/app/core/billing.py).
 */
const TOKEN_FOR_S = 15 * 60;

export async function GET() {
  const h = await headers();
  const country = h.get("x-vercel-ip-country")?.toUpperCase() ?? "";
  // In India, the state too, only to pre-fill checkout's state (the buyer
  // can change it, so it is not signed).
  const state = country === "IN" ? (ISO_TO_GST[h.get("x-vercel-ip-country-region")?.toUpperCase() ?? ""] ?? null) : null;
  const secret = process.env.REGION_SIGNING_SECRET ?? "";
  const known = /^[A-Z]{2}$/.test(country);
  let token: string | null = null;
  if (known && secret) {
    const expires = Math.floor(Date.now() / 1000) + TOKEN_FOR_S;
    const body = `${country}.${expires}`;
    token = `${body}.${createHmac("sha256", secret).update(body).digest("hex")}`;
  }
  return Response.json(
    { country: known ? country : null, state, token },

    { headers: { "Cache-Control": "private, no-store" } },
  );
}
