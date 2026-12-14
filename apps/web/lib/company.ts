/**
 * Who owns and runs KripaX, in one place: the footer on every public page,
 * the Contact page and the legal pages all read it, so a payment reviewer
 * sees the same company, address and contact details wherever they look.
 *
 * The address is the principal place of business as filed on the GST
 * registration, word for word, so it matches what a reviewer looks up.
 */
interface Company {
  product: string;
  legalName: string;
  /** Short name for tight places, such as beside the logo. */
  shortName: string;
  /** The principal place of business, one line per entry. */
  address: readonly string[];
  /** What the address is called on the record it comes from. */
  addressLabel: string;
  phone: string;
  email: string;
  /** The company's own site, which lists KripaX as a product. */
  website: string;
  city: string;
}

export const COMPANY: Company = {
  product: "KripaX",
  legalName: "Inframiq Solutions Private Limited",
  shortName: "Inframiq",
  address: [
    "Door No: 31-45-13/1",
    "Vuda Ph-7 Prasanthi Nagar, Kuramannapalem Duvvada",
    "Vadlapudi",
    "Visakhapatnam, Andhra Pradesh 530046",
    "India",
  ],
  addressLabel: "Principal place of business",
  phone: "+91 89854 54058",
  email: "support@inframiq.com",
  website: "https://www.inframiq.com",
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
