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
  /** Premium in India, in paise: ₹399 + 2% processing + 18% GST (the
   * user, 2026-12-20; was ₹499). */
  inr: allIn(39_900, 2, 18),
  inrFeePercent: 2,
  gstPercent: 18,
  /** Premium outside India, in cents: US$6.99 + 3% international processing. */
  usd: allIn(699, 3, 0),
  usdFeePercent: 3,
  /** The struck-through prices shown beside them (the user, 2026-12-19:
   * US$11.99 struck, US$6.99; 2026-12-20: ₹499 struck, ₹399). Display only: nothing is
   * charged at them, and invoices never print them. */
  inrWas: 49_900,
  usdWas: 1_199,
  /** Days of Premium one payment buys. */
  premiumDays: 30,
  premiumCredits: 1000,
  freeCredits: 25,
  /** Credits each action costs: the "covers up to" lines and How it works. */
  costs: {
    tailor: 10,
    /** A job outside the person's field: skills and headline, and those plus
     * new points (the low-match popup). */
    tailorBasics: 3,
    tailorNewPoints: 10,
    coverLetter: 3,
    analyze: 1,
    parseResume: 1,
    atsCheck: 3,
    improveResume: 10,
    prepQuestions: 10,
    followupAnswer: 3,
    writeSummary: 3,
    rewriteBullet: 1,
  },
} as const;

/** An amount in the smallest unit as money: "480.24", "7.20", "399", "0". */
export function money(units: number): string {
  return units % 100 === 0 ? String(units / 100) : (units / 100).toFixed(2);
}

/** Premium's prices as shown: the base, before the processing fee and GST,
 * which checkout adds (the user, 2026-12-11: show 499 and add the taxes
 * at checkout; the shown price never has the taxes in it). Every place that shows one also
 * says what is added, so no part of the price is held back until checkout. */
export const INR_PRICE = `₹${money(PRICING.inr.base)}`;
export const USD_PRICE = `US$${money(PRICING.usd.base)}`;
export const INR_WAS = `₹${money(PRICING.inrWas)}`;
export const USD_WAS = `US$${money(PRICING.usdWas)}`;

/** What the lower price is, beside the struck one (the user, 2026-12-19). */
export const OFFER_LABEL = "Launch offer";

/** How much lower the price is than the struck one, in whole percent,
 * rounded down so the label never says more than it is: 37, 41. */
export function percentOff(was: number, now: number): number {
  return was > now ? Math.floor(((was - now) * 100) / was) : 0;
}

/** What checkout charges in all, before any coupon: "₹480.24", "US$7.20". */
export const INR_TOTAL = `₹${money(PRICING.inr.total)}`;
export const USD_TOTAL = `US$${money(PRICING.usd.total)}`;

/** The line under a shown price: what checkout adds to it. */
export const INR_ADDED = `+ ${PRICING.gstPercent}% GST and ${PRICING.inrFeePercent}% processing fee, added at checkout`;
export const USD_ADDED = `+ ${PRICING.usdFeePercent}% international processing fee, added at checkout`;

/** How Premium's credits add up, the same words on every page that says
 * it (the user, 2026-12-08: a payment adds to the balance, renewing early
 * extends, Premium's are used
 * first; 2026-12-22: free credits never used stay when Premium ends). */
export const CREDITS_ADD_UP =
  `Each Premium payment adds ${PRICING.premiumCredits} credits to the credits already on your account. ` +
  `Renewing before Premium ends keeps the credits left and moves the end date ${PRICING.premiumDays} days later. ` +
  `Premium credits are used first. When Premium ends, unused Premium credits expire and unused free credits stay on your account. Credits have no cash value.`;

/** Both prices, as the legal pages write them, so the currency is never in
 * doubt, and never without what is added to them. Commas both sides: it
 * sits mid-sentence ("Premium costs ..., for 30 days"). */
export const PREMIUM_PRICE = `${INR_PRICE} (in India) or ${USD_PRICE} (outside India), plus taxes and fees,`;

/** What is added to each price, and what checkout charges in all. */
export const PRICE_BREAKDOWN =
  `Prices are shown before taxes and fees, which are added at checkout. In India, a ` +
  `${PRICING.inrFeePercent}% payment processing fee (₹${money(PRICING.inr.fee)}) and ${PRICING.gstPercent}% GST ` +
  `(₹${money(PRICING.inr.gst)}) are added to ${INR_PRICE}, so checkout charges ${INR_TOTAL}. Outside India, a ` +
  `${PRICING.usdFeePercent}% international payment processing fee (US$${money(PRICING.usd.fee)}) is added to ` +
  `${USD_PRICE}, so checkout charges ${USD_TOTAL}.`;

/** How a coupon works, as the legal pages say it. */
export const COUPON_RULE =
  "A coupon code, where one is offered, lowers the price before the processing fee and GST are worked out, " +
  "and checkout shows the reduced total before you pay. One coupon can be used per payment. A coupon may " +
  "have an expiry date, a limit on how many times it can be used, and a limit of one use per account. " +
  "Coupons have no cash value and can be changed or withdrawn at any time; a payment already made keeps its discount.";

/** Which of the two prices a customer pays. */
export const CURRENCY_RULE =
  "Customers in India pay in Indian rupees (INR) and customers outside India pay in US dollars (USD), " +
  "decided by the country your connection comes from; checkout shows the price that applies to you before " +
  "you pay. Payments in US dollars must be made with a card issued outside India. A card issued in India " +
  "used for a payment in US dollars is not charged, or, if the amount was taken, it is refunded in full, " +
  "and Premium is not added.";

/** What an allowance covers if spent on one action alone. */
export function covers(credits: number): string[] {
  return [
    `${Math.floor(credits / PRICING.costs.tailor)} résumé tailoring runs`,
    `${Math.floor(credits / PRICING.costs.coverLetter)} cover letters`,
    `${Math.floor(credits / PRICING.costs.analyze)} job description analyses`,
  ];
}
