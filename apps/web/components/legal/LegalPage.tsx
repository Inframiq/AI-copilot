import { Children, cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";
import Link from "next/link";
import { WordmarkLockup } from "@/components/ui/ByCompany";
import { DISPLAY_FONT } from "@/components/marketing/cta";
import { SITE_ROOT } from "@/components/marketing/fonts";
import { LandingFooter } from "@/components/marketing/LandingFooter";
import { LegalArt, type LegalArtName } from "./LegalArt";
import { LegalBackLink } from "./LegalBackLink";
import { LegalContents, type LegalSection } from "./LegalContents";

type Parent = ReactElement<{ children?: ReactNode; id?: string }>;

/**
 * Reads the page's own <section><h2>1. Title</h2>…: gives each section an
 * address, sets its number apart in blue, and lists them for the contents. The
 * pages stay plain text in plain markup, so a policy's words are easy to read
 * and to change in the source.
 */
function numbered(children: ReactNode): { body: ReactNode; sections: LegalSection[] } {
  const sections: LegalSection[] = [];
  const body = Children.map(children, (child) => {
    if (!isValidElement(child) || child.type !== "section") return child;
    const section = child as Parent;
    const parts = Children.map(section.props.children, (part) => {
      if (!isValidElement(part) || part.type !== "h2") return part;
      const heading = part as Parent;
      const title = Children.toArray(heading.props.children).join("");
      const [, number, words] = /^(\d+)\.\s+(.*)$/.exec(title) ?? [];
      sections.push({ id: `section-${number ?? sections.length + 1}`, title: words ?? title });
      return number ? cloneElement(heading, {}, <span key="number" className="text-[var(--blue)]">{number}.</span>, ` ${words}`) : heading;
    });
    return cloneElement(section, { id: sections.at(-1)?.id }, parts);
  });
  return { body, sections };
}

/**
 * The frame of every policy page and of Contact, in the public site's look:
 * the logo and the way back along the top, the title beside its drawing, then
 * the text with its contents (.kx-legal in globals.css sets the type).
 */
export function LegalPage({
  title,
  lead,
  updated,
  art,
  children,
}: {
  title: string;
  lead: string;
  updated?: string;
  art: LegalArtName;
  children: ReactNode;
}) {
  const { body, sections } = numbered(children);
  return (
    <div className={`${SITE_ROOT} flex min-h-screen flex-col`}>
      <header className="bg-[var(--mist)]">
        <div className="mx-auto flex h-[68px] w-full max-w-[var(--page)] items-center justify-between gap-md px-gutter">
          <Link
            href="/"
            aria-label="KripaX home"
            className="flex shrink-0 items-center rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue)]"
          >
            <WordmarkLockup width={124} height={27} priority />
          </Link>
          <LegalBackLink />
        </div>
      </header>

      <main className="flex-1">
        <div className="overflow-x-clip bg-[var(--mist)]">
          <div className="mx-auto grid w-full max-w-[var(--page)] grid-cols-[minmax(0,1fr)_clamp(96px,30vw,300px)] items-center gap-md px-gutter pb-[32px] pt-md md:gap-xl md:pb-[56px] md:pt-[24px]">
            <div className="kx-fade">
              <h1 className={`${DISPLAY_FONT} text-[clamp(25px,7.6vw,40px)] font-semibold leading-[1.04] tracking-[-0.045em] text-[var(--ink)] md:text-[clamp(40px,5vw,72px)]`}>
                {title}
              </h1>
              <p data-lead className="mt-sm max-w-[34rem] text-[15px] leading-[1.55] text-[var(--slate)] md:mt-lg md:text-[19px]">{lead}</p>
              {updated && <p className="mt-sm text-[13px] text-[var(--slate)] md:mt-md md:text-[14px]">Last updated: {updated.replaceAll(" ", "\u00a0")}</p>}
            </div>
            <LegalArt name={art} className="block h-auto w-full" />
          </div>
        </div>

        {sections.length > 0 ? (
          <div className="mx-auto grid w-full max-w-[var(--page)] gap-lg px-gutter py-[32px] md:py-[56px] lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-[72px] lg:py-[72px]">
            <LegalContents sections={sections} />
            <article className="kx-legal min-w-0 max-w-[760px]">{body}</article>
          </div>
        ) : (
          <div className="mx-auto w-full max-w-[var(--page)] px-gutter py-[32px] md:py-[56px] lg:py-[72px]">{body}</div>
        )}
      </main>
      <LandingFooter />
    </div>
  );
}
