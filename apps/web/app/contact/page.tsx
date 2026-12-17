import Link from "next/link";
import type { Icon } from "@phosphor-icons/react";
import { EnvelopeSimple, Globe, MapPin, Phone } from "@phosphor-icons/react/dist/ssr";
import { LegalPage } from "@/components/legal/LegalPage";
import { DISPLAY_FONT } from "@/components/marketing/cta";
import { COMPANY, PRODUCT_CONTACT } from "@/lib/company";

export const metadata = {
  title: "Contact",
  description: `Contact KripaX and ${COMPANY.legalName}, the company that owns and operates it.`,
};

const LINK = "text-[var(--blue)] underline-offset-[3px] hover:underline break-words";

function Row({ icon: RowIcon, label, children }: { icon: Icon; label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[36px_minmax(0,1fr)] gap-x-md max-[479px]:grid-cols-1 max-[479px]:gap-y-xs">
      <span aria-hidden className="row-span-2 grid h-9 w-9 place-items-center rounded-full bg-[var(--blue-soft)] text-[var(--blue)] max-[479px]:row-span-1">
        <RowIcon size={18} />
      </span>
      <dt className="text-[13px] text-[var(--slate)]">{label}</dt>
      <dd className="text-[14px] leading-[1.6] text-[var(--ink)] sm:text-[16px]">{children}</dd>
    </div>
  );
}

const CARD = "rounded-[8px] bg-white p-md shadow-[0_0_0_1px_var(--line),0_32px_64px_-48px_rgba(0,0,0,0.4)] sm:p-xl";
const CARD_TITLE = `${DISPLAY_FONT} text-[19px] font-semibold leading-[1.2] tracking-[-0.025em] text-[var(--ink)] sm:text-[24px]`;

export default function ContactPage() {
  const website = PRODUCT_CONTACT.website.replace(/^https:\/\//, "");
  return (
    <LegalPage title="Contact" lead={metadata.description} art="contact">
      <div className="grid grid-cols-2 gap-sm max-[359px]:grid-cols-1 sm:gap-lg">
        <section aria-labelledby="contact-product" className={CARD}>
          <h2 id="contact-product" className={CARD_TITLE}>{COMPANY.product}</h2>
          <dl className="mt-lg flex flex-col gap-lg">
            <Row icon={Globe} label="Website">
              <a href={PRODUCT_CONTACT.website} className={LINK}>{website}</a>
            </Row>
            <Row icon={EnvelopeSimple} label="Support email">
              <a href={`mailto:${PRODUCT_CONTACT.supportEmail}`} className={LINK}>{PRODUCT_CONTACT.supportEmail}</a>
            </Row>
          </dl>
        </section>

        <section aria-labelledby="contact-company" className={CARD}>
          <h2 id="contact-company" className={CARD_TITLE}>{COMPANY.legalName}</h2>
          <dl className="mt-lg flex flex-col gap-lg">
            {COMPANY.address.length > 0 ? (
              <Row icon={MapPin} label={COMPANY.addressLabel}>
                <address className="not-italic">
                  {COMPANY.address.map((line) => (
                    <span key={line} className="block">{line}</span>
                  ))}
                </address>
              </Row>
            ) : (
              <Row icon={MapPin} label="Location">{COMPANY.city}</Row>
            )}
            <Row icon={EnvelopeSimple} label="Email">
              <a href={`mailto:${COMPANY.email}`} className={LINK}>{COMPANY.email}</a>
            </Row>
            {COMPANY.phone && (
              <Row icon={Phone} label="Phone">
                <a href={`tel:${COMPANY.phone.replace(/[^\d+]/g, "")}`} className={LINK}>{COMPANY.phone}</a>
              </Row>
            )}
          </dl>
        </section>
      </div>

      <p className="mt-xl max-w-[760px] text-[15px] leading-[1.7] text-[var(--slate)] sm:text-[16px]">
        {COMPANY.product} is a product of {COMPANY.legalName}, which owns and operates it. Payments for{" "}
        {COMPANY.product} are made to {COMPANY.legalName}, and the{" "}
        <Link href="/terms" className={LINK}>Terms of Service</Link> are an
        agreement between you and {COMPANY.legalName}.
      </p>
    </LegalPage>
  );
}
