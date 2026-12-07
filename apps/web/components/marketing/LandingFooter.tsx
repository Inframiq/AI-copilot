import Link from "next/link";
import { WordmarkLockup } from "@/components/ui/ByCompany";
import { ownershipLine } from "@/lib/company";

export function LandingFooter() {
  return (
    <footer className="border-t border-outline-variant/40 bg-white/50 px-gutter py-xl backdrop-blur">
      <div className="mx-auto flex max-w-[1200px] flex-col gap-lg sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-xs">
          <div className="flex items-center gap-xs">
            <WordmarkLockup width={110} height={24} />
          </div>
          <p className="text-caption text-on-surface-variant">
            {ownershipLine()}
          </p>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-lg gap-y-xs text-label-sm text-on-surface-variant">
          <Link href="/pricing" className="transition-colors hover:text-on-surface">Pricing</Link>
          <Link href="/contact" className="transition-colors hover:text-on-surface">Contact</Link>
          <Link href="/privacy" className="transition-colors hover:text-on-surface">Privacy</Link>
          <Link href="/terms" className="transition-colors hover:text-on-surface">Terms</Link>
          <Link href="/refunds" className="transition-colors hover:text-on-surface">Refunds</Link>
          <Link href="/shipping" className="transition-colors hover:text-on-surface">Shipping</Link>
          <Link href="/cookies" className="transition-colors hover:text-on-surface">Cookies</Link>
          <Link href="/data-deletion" className="transition-colors hover:text-on-surface">Delete your data</Link>
          <Link href="/login" className="transition-colors hover:text-on-surface">Sign in</Link>
          <Link href="/register" className="transition-colors hover:text-on-surface">Create account</Link>
        </nav>
      </div>
    </footer>
  );
}
