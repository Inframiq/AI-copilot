/**
 * Who owns and runs KripaX, in one place: the footer on every public page,
 * the Contact page and the legal pages all read it, so a payment reviewer
 * sees the same company, address and contact details wherever they look.
 *
 * `address` stays empty until the registered office address is given;
 * the Contact page shows the city until then rather than a
 * placeholder.
 */
interface Company {
  product: string;
  legalName: string;
  /** Short name for tight places, such as beside the logo. */
  shortName: string;
  /** The registered office, one line per entry. */
  address: readonly string[];
  phone: string;
  email: string;
  city: string;
}

export const COMPANY: Company = {
  product: "KripaX",
  legalName: "Inframiq Solutions Private Limited",
  shortName: "Inframiq",
  address: [],
  phone: "+91 89854 54058",
  email: "support@inframiq.com",
  city: "Visakhapatnam, Andhra Pradesh, India",
};

/** KripaX's own contact details, beside its owner's. */
export const PRODUCT_CONTACT = {
  website: "https://kripax.inframiq.com",
  supportEmail: "support@inframiq.com",
} as const;

export function ownershipLine(year = new Date().getFullYear()): string {
  return `© ${year} ${COMPANY.product}. Owned and operated by ${COMPANY.legalName}. All rights reserved.`;
}
