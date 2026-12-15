import Link from "next/link";
import { LegalBackLink } from "@/components/legal/LegalBackLink";
import { SiteFooter } from "@/components/legal/SiteFooter";
import { WordmarkLockup } from "@/components/ui/ByCompany";
import { COMPANY, PRODUCT_CONTACT } from "@/lib/company";

export const metadata = {
  title: "Contact",
  description: `Contact KripaX and ${COMPANY.legalName}, the company that owns and operates it.`,
};

const LINK = "text-primary hover:underline break-words";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-xs">
      <dt className="text-label-sm text-on-surface-variant">{label}</dt>
      <dd className="text-body-sm text-on-surface">{children}</dd>
    </div>
  );
}

export default function ContactPage() {
  const website = PRODUCT_CONTACT.website.replace(/^https:\/\//, "");
  return (
    <div className="relative z-[1] min-h-screen flex flex-col">
      <nav className="flex items-center justify-between px-gutter py-lg max-w-[1440px] mx-auto w-full">
        <Link href="/" aria-label="KripaX home" className="flex shrink-0 items-center gap-xs rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
          <WordmarkLockup width={128} height={28} priority />
        </Link>
        <LegalBackLink />
      </nav>

      <main className="flex-1 px-gutter py-xxl">
        <article className="max-w-[720px] mx-auto flex flex-col gap-lg">
          <h1 className="text-headline-xl text-on-surface">Contact</h1>
          <p className="text-body-md text-on-surface-variant">
            {COMPANY.product} is a product of {COMPANY.legalName}, which owns and operates it. Payments for{" "}
            {COMPANY.product} are made to {COMPANY.legalName}, and the{" "}
            <Link href="/terms" className="text-primary hover:underline">Terms of Service</Link> are an
            agreement between you and {COMPANY.legalName}.
          </p>

          <div className="grid grid-cols-2 gap-sm max-[359px]:grid-cols-1 sm:gap-lg">
            <section aria-labelledby="contact-product" className="flex flex-col gap-md rounded-lg border border-outline-variant/60 bg-white/60 p-md sm:p-lg">
              <h2 id="contact-product" className="text-body-md text-on-surface font-semibold">{COMPANY.product}</h2>
              <dl className="flex flex-col gap-md">
                <Row label="Website">
                  <a href={PRODUCT_CONTACT.website} className={LINK}>{website}</a>
                </Row>
                <Row label="Support email">
                  <a href={`mailto:${PRODUCT_CONTACT.supportEmail}`} className={LINK}>{PRODUCT_CONTACT.supportEmail}</a>
                </Row>
              </dl>
            </section>

            <section aria-labelledby="contact-company" className="flex flex-col gap-md rounded-lg border border-outline-variant/60 bg-white/60 p-md sm:p-lg">
              <h2 id="contact-company" className="text-body-md text-on-surface font-semibold">{COMPANY.legalName}</h2>
              <dl className="flex flex-col gap-md">
                {COMPANY.address.length > 0 ? (
                  <Row label={COMPANY.addressLabel}>
                    <address className="not-italic">
                      {COMPANY.address.map((line) => (
                        <span key={line} className="block">{line}</span>
                      ))}
                    </address>
                  </Row>
                ) : (
                  <Row label="Location">{COMPANY.city}</Row>
                )}
                <Row label="Email">
                  <a href={`mailto:${COMPANY.email}`} className={LINK}>{COMPANY.email}</a>
                </Row>
                {COMPANY.phone && (
                  <Row label="Phone">
                    <a href={`tel:${COMPANY.phone.replace(/[^\d+]/g, "")}`} className={LINK}>{COMPANY.phone}</a>
                  </Row>
                )}
              </dl>
            </section>
          </div>
        </article>
      </main>
      <SiteFooter />
    </div>
  );
}
