import { COMPANY } from "@/lib/company";

/**
 * Inframiq's address and phone as the legal pages give them: under each
 * page's contact section, from the same record as the Contact page
 * (lib/company.ts), so no page can show a different one.
 */
export function CompanyAddress() {
  return (
    <div data-testid="company-address" className="rounded-[8px] bg-[var(--mist)] p-lg">
      <p className="font-semibold text-[var(--ink)]">{COMPANY.legalName}</p>
      <p className="text-[13px]">{COMPANY.addressLabel}</p>
      <address className="mt-sm not-italic">
        {COMPANY.address.map((line) => (
          <span key={line} className="block">{line}</span>
        ))}
        <span className="block">
          Phone:{" "}
          <a href={`tel:${COMPANY.phone.replace(/[^\d+]/g, "")}`} className="text-[var(--blue)] hover:underline">
            {COMPANY.phone}
          </a>
        </span>
      </address>
    </div>
  );
}
