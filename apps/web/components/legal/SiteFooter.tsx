import Link from "next/link";
import { ownershipLine } from "@/lib/company";

const LINKS = [
  { href: "/pricing", label: "Pricing" },
  { href: "/contact", label: "Contact" },
  { href: "/terms", label: "Terms" },
  { href: "/privacy", label: "Privacy" },
  { href: "/refunds", label: "Refunds" },
  { href: "/shipping", label: "Shipping" },
  { href: "/cookies", label: "Cookies" },
] as const;

/**
 * The foot of every public page that has no landing footer: who owns and
 * runs KripaX, and the way to the Contact and legal pages. Signed in, the
 * same line sits in the sidebar and the phone's More sheet (AppOwnership).
 */
export function SiteFooter() {
  return (
    <footer className="border-t border-outline-variant/40 px-gutter py-lg">
      <div className="mx-auto flex max-w-[1200px] flex-col gap-sm text-caption text-on-surface-variant sm:flex-row sm:items-center sm:justify-between">
        <p>{ownershipLine()}</p>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-lg gap-y-xs">
          {LINKS.map(({ href, label }) => (
            <Link key={href} href={href} className="transition-colors hover:text-on-surface">
              {label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}
