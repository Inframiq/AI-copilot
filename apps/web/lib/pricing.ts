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
export const PRICING = {
  /** Premium's price for one 30-day period in India, in Indian rupees. */
  premiumPriceInr: 499,
  /** Premium's price for one 30-day period outside India, in US dollars. */
  premiumPriceUsd: 5,
  /** Days of Premium one payment buys. */
  premiumDays: 30,
  premiumCredits: 600,
  freeCredits: 50,
  /** Credits each action costs, for the "covers up to" lines. */
  costs: { tailor: 10, coverLetter: 3, analyze: 1 },
} as const;

/** Both prices, as the legal pages write them, so the currency is never in doubt. */
export const PREMIUM_PRICE = `₹${PRICING.premiumPriceInr} (in India) or US$${PRICING.premiumPriceUsd} (outside India)`;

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
