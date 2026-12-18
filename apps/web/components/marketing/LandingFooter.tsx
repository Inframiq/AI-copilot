import Link from "next/link";
import { WordmarkLockup } from "@/components/ui/ByCompany";
import { COMPANY, ownershipLine } from "@/lib/company";

const COLUMNS: { title: string; links: { href: string; label: string }[] }[] = [
  {
    title: "Product",
    links: [
      { href: "/how-it-works", label: "How it works" },
      { href: "/features", label: "Features" },
      { href: "/ats-checker", label: "ATS Checker" },
      { href: "/accuracy", label: "Accuracy" },
      { href: "/pricing", label: "Pricing" },
      { href: "/blog", label: "Blog" },
    ],
  },
  {
    title: "Account",
    links: [
      { href: "/register", label: "Create account" },
      { href: "/login", label: "Sign in" },
      { href: "/data-deletion", label: "Delete your data" },
    ],
  },
  {
    title: "Policies",
    links: [
      { href: "/terms", label: "Terms" },
      { href: "/privacy", label: "Privacy" },
      { href: "/refunds", label: "Refunds" },
      { href: "/shipping", label: "Shipping" },
      { href: "/cookies", label: "Cookies" },
    ],
  },
];

const LINK =
  "inline-block py-[5px] text-[14px] leading-[1.4] text-[var(--slate)] transition-colors max-[359px]:text-[13px] hover:text-[var(--ink)] focus-visible:text-[var(--ink)] focus-visible:outline-none focus-visible:underline";

export function LandingFooter() {
  return (
    <footer data-cta-end className="border-t border-[var(--line)] bg-white">
      <div className="mx-auto grid max-w-[var(--page)] grid-cols-2 gap-x-md gap-y-xl px-gutter py-[48px] sm:grid-cols-3 md:grid-cols-[minmax(0,2.4fr)_repeat(3,minmax(0,1fr))] md:gap-x-lg md:py-[64px] lg:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))] lg:gap-x-xl">
        <div className="col-span-2 flex flex-col gap-md sm:col-span-3 md:col-span-1">

          <WordmarkLockup width={118} height={26} />
          <p className="max-w-[22rem] text-[14px] leading-[1.6] text-[var(--slate)]">
            Résumé tailoring and interview preparation, built on your real experience.
          </p>
          <div className="flex flex-wrap items-center text-[14px] text-[var(--slate)]">
            <Link href="/contact" className={LINK}>Contact</Link>
            <span aria-hidden className="mx-sm text-[var(--line)] md:max-lg:mx-[5px]">|</span>
            <a href={`mailto:${COMPANY.email}`} className={LINK}>{COMPANY.email}</a>
            <span aria-hidden className="mx-sm text-[var(--line)] md:max-lg:mx-[5px]">|</span>
            <a href={COMPANY.website} className={LINK}>{COMPANY.shortName}</a>
          </div>
        </div>
        {COLUMNS.map((col) => (
          <nav key={col.title} aria-label={col.title} className="flex flex-col items-start">
            <p className="mb-[3px] text-[13px] font-semibold text-[var(--ink)]">{col.title}</p>
            {col.links.map((l) => (
              <Link key={l.href} href={l.href} className={LINK}>{l.label}</Link>
            ))}
          </nav>
        ))}
      </div>
      <div className="border-t border-[var(--line)]">
        <p className="mx-auto max-w-[var(--page)] px-gutter py-lg text-[12px] text-[var(--slate-2)]">{ownershipLine()}</p>
      </div>
    </footer>
  );
}
