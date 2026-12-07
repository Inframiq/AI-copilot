import type { Metadata } from "next";
import { SITE_ROOT } from "@/components/marketing/fonts";
import { LandingFooter } from "@/components/marketing/LandingFooter";

// Sign-in/sign-up pages carry no unique content worth ranking on, and
// indexing them just splits crawl budget/link equity away from the
// landing page — keep them out of search results but let crawlers still
// follow links through them.
export const metadata: Metadata = {
  robots: { index: false, follow: true },
};

/** Sign-in and sign-up wear the public site's faces, palette and footer. */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={SITE_ROOT}>
      {/* The mist on an inner box: .kx-mk paints its own white, outside Tailwind's layers. */}
      <div className="bg-[var(--mist)]">{children}</div>
      <LandingFooter />
    </div>
  );
}
