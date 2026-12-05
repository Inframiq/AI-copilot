/**
 * Who owns and runs KripaX, in one place: the footer on every public page,
 * the Contact page and the legal pages all read it, so a payment reviewer
 * sees the same company, address and contact details wherever they look.
 *
 * `address` and `phone` stay empty until the registered details are given;
 * the Contact page leaves out a row that is empty rather than show a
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
  phone: "",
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
