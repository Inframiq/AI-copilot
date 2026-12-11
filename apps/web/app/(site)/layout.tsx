import { SITE_ROOT } from "@/components/marketing/fonts";

/** How it works, Features and Accuracy wear the landing page's faces and palette. */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return <div className={SITE_ROOT}>{children}</div>;
}
