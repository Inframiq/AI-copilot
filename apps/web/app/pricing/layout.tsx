import { SITE_ROOT } from "@/components/marketing/fonts";

/** Pricing wears the landing page's faces and palette. */
export default function PricingLayout({ children }: { children: React.ReactNode }) {
  return <div className={SITE_ROOT}>{children}</div>;
}
