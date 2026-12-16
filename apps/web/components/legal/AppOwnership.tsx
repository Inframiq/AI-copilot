import Link from "next/link";
import { ownershipLine } from "@/lib/company";

const LINKS = [
  { href: "/contact", label: "Contact" },
  { href: "/terms", label: "Terms" },
  { href: "/privacy", label: "Privacy" },
  { href: "/refunds", label: "Refunds" },
  { href: "/shipping", label: "Shipping" },
] as const;

/**
 * Who owns and runs KripaX, inside the signed-in app: at the foot of the
 * sidebar on a laptop and of the More sheet on a phone, so it is always one
 * glance away without a footer on every page. The collapsed rail keeps a
 * "©" that links to Contact and names the owner on hover.
 */
export function AppOwnership({ variant, className = "" }: { variant: "sidebar" | "rail" | "sheet"; className?: string }) {
  const line = ownershipLine();
  if (variant === "rail") {
    return (
      <Link
        href="/contact"
        title={line}
        aria-label={line}
        className={`mx-auto flex h-6 w-6 items-center justify-center rounded-full text-[11px] text-on-surface-variant transition-colors hover:bg-surface-container-high/60 hover:text-on-surface ${className}`}
      >
        ©
      </Link>
    );
  }
  const centred = variant === "sheet";
  return (
    <div
      data-testid="app-ownership"
      className={`flex flex-col gap-xs text-[11px] leading-snug text-on-surface-variant ${centred ? "items-center text-center" : ""} ${className}`}
    >
      <p className={centred ? "" : "pr-md"}>{line}</p>
      <nav aria-label="Company" className={`flex flex-wrap gap-y-0.5 ${centred ? "justify-center gap-x-sm" : "justify-between gap-x-1"}`}>
        {LINKS.map(({ href, label }) => (
          <Link key={href} href={href} className="underline-offset-2 transition-colors hover:text-on-surface hover:underline">
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
