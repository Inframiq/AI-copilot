import Link from "next/link";
import { ArrowRight } from "@phosphor-icons/react/dist/ssr";

/** A landing section's way on to the page that goes deeper. */
export function MoreLink({ href, children, dark = false, className = "" }: { href: string; children: React.ReactNode; dark?: boolean; className?: string }) {
  return (
    <Link
      href={href}
      className={`group inline-flex min-h-[32px] items-center gap-xs text-[15px] font-semibold underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 ${
        dark ? "text-white focus-visible:outline-[var(--blue-on-dark)]" : "text-[var(--ink)] focus-visible:outline-[var(--blue)]"
      } ${className}`}
    >
      {children}
      <ArrowRight size={14} weight="bold" className="transition-transform group-hover:translate-x-1 motion-reduce:transition-none" aria-hidden />
    </Link>
  );
}
