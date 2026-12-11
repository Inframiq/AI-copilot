import { SITE_ROOT } from "@/components/marketing/fonts";

/** The blog wears the landing page's faces and palette. */
export default function BlogLayout({ children }: { children: React.ReactNode }) {
  return <div className={SITE_ROOT}>{children}</div>;
}
