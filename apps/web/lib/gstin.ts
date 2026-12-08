/**
 * A GSTIN's shape and check character, as the API checks it
 * (apps/api/app/core/invoicing.gstin_valid): so a typo is caught in the
 * checkout sheet, before an order is made. The API checks again.
 */
const SHAPE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export function normalizeGstin(value: string): string {
  return value.replace(/\s+/g, "").toUpperCase();
}

export function gstinValid(value: string): boolean {
  const g = normalizeGstin(value);
  if (!SHAPE.test(g)) return false;
  const state = Number(g.slice(0, 2));
  if (state < 1 || (state > 38 && state !== 97)) return false;
  let total = 0;
  for (let i = 0; i < 14; i++) {
    const product = CHARS.indexOf(g[i]) * (i % 2 ? 2 : 1);
    total += Math.floor(product / 36) + (product % 36);
  }
  return CHARS[(36 - (total % 36)) % 36] === g[14];
}
