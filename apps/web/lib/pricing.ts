/**
 * The prices and allowances the public pages state: Pricing, the refund,
 * delivery and terms pages, and the landing page's structured data. These
 * pages are read by people who are not signed in (and by payment reviewers),
 * so they must not wait on the API to show a price.
 *
 * The signed-in Plans page reads the same figures from the API's catalog
 * (apps/api/app/core/credits.py). A test fails the build when the two
 * disagree, so the price can never read differently in two places.
 */

/** A price in the smallest unit (paise, cents), split into what makes it up. */
export interface Breakdown {
  base: number;
  fee: number;
  gst: number;
  total: number;
}

/** The base price, plus the payment processing fee, plus GST on both (GST is
 * due on everything the customer pays). Each step rounds to the unit, the
 * same way the API works it out. */
export function allIn(base: number, feePercent: number, gstPercent: number): Breakdown {
  const fee = Math.floor((base * feePercent + 50) / 100);
  const gst = Math.floor(((base + fee) * gstPercent + 50) / 100);
  return { base, fee, gst, total: base + fee + gst };
}

export const PRICING = {
  /** Premium in India, in paise: ₹499 + 2% processing + 18% GST. */
  inr: allIn(49_900, 2, 18),
  inrFeePercent: 2,
  gstPercent: 18,
  /** Premium outside India, in cents: US$5 + 3% international processing. */
  usd: allIn(500, 3, 0),
  usdFeePercent: 3,
  /** Days of Premium one payment buys. */
  premiumDays: 30,
  premiumCredits: 600,
  freeCredits: 50,
  /** Credits each action costs, for the "covers up to" lines. */
  costs: { tailor: 20, coverLetter: 3, analyze: 3 },
} as const;

/** An amount in the smallest unit as money: "600.60", "5.15", "0". */
export function money(units: number): string {
  return units % 100 === 0 ? String(units / 100) : (units / 100).toFixed(2);
}

/** Premium's all-in prices: "₹600.60", "US$5.15". */
export const INR_PRICE = `₹${money(PRICING.inr.total)}`;
export const USD_PRICE = `US$${money(PRICING.usd.total)}`;

/** How Premium's credits add up, the same words on every page that says
 * it (the user, 2026-12-08: a payment adds to the balance, renewing early
 * extends, everything left expires when Premium ends). */
export const CREDITS_ADD_UP =
  `Each Premium payment adds ${PRICING.premiumCredits} credits to the credits already on your account. ` +
  `Renewing before Premium ends keeps the credits left and moves the end date ${PRICING.premiumDays} days later. ` +
  `Credits left when Premium ends expire. Credits have no cash value.`;

/** Both prices, as the legal pages write them, so the currency is never in doubt. */
export const PREMIUM_PRICE = `${INR_PRICE} (in India) or ${USD_PRICE} (outside India)`;

/** What each price is made of. */
export const PRICE_BREAKDOWN =
  `Both prices include all taxes and fees. In India, ${INR_PRICE} is ₹${money(PRICING.inr.base)} plus a ` +
  `${PRICING.inrFeePercent}% payment processing fee (₹${money(PRICING.inr.fee)}) and ${PRICING.gstPercent}% GST ` +
  `(₹${money(PRICING.inr.gst)}). Outside India, ${USD_PRICE} is US$${money(PRICING.usd.base)} plus a ` +
  `${PRICING.usdFeePercent}% international payment processing fee (US$${money(PRICING.usd.fee)}).`;

/** Which of the two prices a customer pays. */
export const CURRENCY_RULE =
  "Customers in India pay in Indian rupees (INR) and customers outside India pay in US dollars (USD). " +
  "Checkout shows the price that applies to you before you pay.";

/** What an allowance covers if spent on one action alone. */
export function covers(credits: number): string[] {
  return [
    `${Math.floor(credits / PRICING.costs.tailor)} résumé tailoring runs`,
    `${Math.floor(credits / PRICING.costs.coverLetter)} cover letters`,
    `${Math.floor(credits / PRICING.costs.analyze)} job description analyses`,
  ];
}
