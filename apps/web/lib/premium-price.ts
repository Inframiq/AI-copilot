"use client";
import { useQuery } from "@tanstack/react-query";
import type { PremiumPrice } from "@/lib/api-client";
import { PRICING } from "@/lib/pricing";

/**
 * Premium's price where the visitor is (the user, 2026-12-18: no
 * India/International toggle; nobody in India pays in dollars). The web app
 * signs the country Vercel saw (app/price-region), and the API prices from
 * that signature (GET /billing/price): rupees in India, US dollars
 * elsewhere once dollar checkout is open. The API decides again when the
 * order is made, so nothing here sets a price.
 */
export interface RegionInfo {
  country: string | null;
  /** The GST code of the visitor's state in India, to pre-fill checkout. */
  state: string | null;
  token: string | null;
}

const NO_REGION: RegionInfo = { country: null, state: null, token: null };

/** Rupees, as the API prices a visitor it can't place. */
export const RUPEE_PRICE: PremiumPrice = {
  currency: "INR",
  was_base: PRICING.inrWas,
  list_base: PRICING.inr.base,
  discount: 0,
  base: PRICING.inr.base,
  fee: PRICING.inr.fee,
  gst: PRICING.inr.gst,
  total: PRICING.inr.total,
};

/** A fresh signed location (tokens last 15 minutes: checkout asks again). */
export async function fetchRegion(): Promise<RegionInfo> {
  try {
    const res = await fetch("/price-region", { cache: "no-store" });
    if (!res.ok) return NO_REGION;
    const body = (await res.json()) as Partial<RegionInfo>;
    return { country: body.country ?? null, state: body.state ?? null, token: body.token ?? null };
  } catch {
    return NO_REGION;
  }
}

/** The price for *token*. No sign-in needed: the public plan cards ask too. */
export async function fetchPremiumPrice(token: string | null): Promise<PremiumPrice> {
  const base = process.env.NEXT_PUBLIC_API_URL ?? "";
  const query = token ? `?region_token=${encodeURIComponent(token)}` : "";
  const res = await fetch(`${base}/billing/price${query}`, { cache: "no-store" });
  if (!res.ok) throw new Error("price unavailable");
  return (await res.json()) as PremiumPrice;
}

export const premiumPriceQuery = {
  queryKey: ["premium-price"],
  // Never fails: the API unreachable, the cards show rupees, as the API
  // prices a visitor it can't place. Checkout's order is priced afresh,
  // and a different price there is caught before Checkout opens.
  queryFn: async (): Promise<{ region: RegionInfo; price: PremiumPrice }> => {
    const region = await fetchRegion();
    try {
      return { region, price: await fetchPremiumPrice(region.token) };
    } catch {
      return { region, price: RUPEE_PRICE };
    }
  },
  staleTime: 10 * 60_000,
} as const;

/** The price to show, and whether it is known yet. Rupees until it is. */
export function usePremiumPrice() {
  const { data, isPending } = useQuery(premiumPriceQuery);
  const price = data?.price ?? RUPEE_PRICE;
  return { price, region: data?.region ?? NO_REGION, dollars: price.currency === "USD", ready: !isPending };
}
