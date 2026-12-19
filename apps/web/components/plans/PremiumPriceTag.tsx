"use client";
import { OFFER_LABEL, money } from "@/lib/pricing";
import { usePremiumPrice } from "@/lib/premium-price";

/**
 * Premium's price where the visitor is, with the struck-through price
 * before it (the user: ₹499 struck, ₹399 since 2026-12-20; US$11.99 struck,
 * US$6.99), then what checkout adds. For the short offers (Dashboard card,
 * out-of-credits and report offers); the plan cards and checkout lay theirs
 * out themselves.
 */
export function PremiumPriceTag({ priceClassName = "" }: { priceClassName?: string }) {
  const { price, dollars } = usePremiumPrice();
  const sym = dollars ? "US$" : "₹";
  return (
    <>
      {price.was_base > price.base && (
        <>
          {OFFER_LABEL}:{" "}
          <s className="text-outline decoration-outline tabular-nums">
            <span className="sr-only">Was </span>
            {sym}
            {money(price.was_base)}
          </s>{" "}
        </>
      )}
      <span className={`tabular-nums ${priceClassName}`}>
        {sym}
        {money(price.base)}
      </span>{" "}
      {dollars ? "+ processing fee" : "+ GST and fees"}
    </>
  );
}
