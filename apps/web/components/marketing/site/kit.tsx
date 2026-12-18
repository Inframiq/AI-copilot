import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, CaretDown } from "@phosphor-icons/react/dist/ssr";

import { LandingNav } from "../LandingNav";
import { LandingFooter } from "../LandingFooter";
import { MotionPrefs } from "../MotionPrefs";
import { MobileCta } from "../MobileCta";

import { Reveal } from "../Reveal";
import { CTA_PRIMARY, CTA_SECONDARY, CTA_SIZE_LG, DISPLAY_FONT, EXAMPLE_TAG, EYEBROW, H2, LABEL } from "../cta";

/**
 * The building blocks of the public site's inner pages (How it works,
 * Features, ATS Checker, Accuracy): the frame, the opening, section headings, example
 * cards and the link on to the next page. Server components; motion comes
 * only from Reveal and the demos placed inside.
 */

/** Nav, page, footer: every inner page sits in the same frame as the landing page. */
export function SitePage({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip">
      <LandingNav />
      <MotionPrefs>
        <main className="flex-1">{children}</main>
      </MotionPrefs>
      <LandingFooter />
      <MobileCta />
    </div>
  );
}

/** Phones: smaller buttons, so the two stay side by side. */
const HERO_CTA_PHONE = "max-sm:h-12 max-sm:px-[16px] max-sm:text-[14px] max-[359px]:px-[12px] max-[359px]:text-[13px]";

/** A photo from public/photos. `position` keeps its subject in view when the frame crops it. */
export interface Photo {
  src: string;
  alt: string;
  position?: string;
}

/**
 * A photo with a product card lying over its lower edge: the moment, and what
 * KripaX shows at it.
 */
export function PhotoWithCard({ photo, children }: { photo: Photo; children: ReactNode }) {
  return (
    <div>
      <div className="relative aspect-[3/2] overflow-hidden rounded-[18px] bg-[#e6e6e6]">
        <Image
          src={photo.src}
          alt={photo.alt}
          fill
          sizes="(min-width: 1680px) 700px, (min-width: 1240px) 600px, (min-width: 768px) 48vw, 100vw"
          className="object-cover"
          style={{ objectPosition: photo.position }}
        />
      </div>
      <div className="relative mx-md -mt-[48px] sm:mx-xl sm:-mt-[88px] md:max-lg:mx-md md:max-lg:-mt-[48px]">{children}</div>
    </div>
  );
}

/** The page's opening: label, headline, lead, the two actions, a photo beside them, and an optional picture below. */
export function PageHero({
  eyebrow,
  title,
  lead,
  secondary,
  photo,
  children,
}: {
  eyebrow: string;
  title: ReactNode;
  lead: string;
  secondary?: { href: string; label: string };
  photo: Photo;
  children?: ReactNode;
}) {
  return (
    <header className="relative">
      {/* A faint dot grid behind the opening, fading out at the bottom. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 [background-image:radial-gradient(var(--line)_1px,transparent_1px)] [background-size:22px_22px] [mask-image:linear-gradient(to_bottom,black,transparent_85%)]"
      />
      <div className="mx-auto max-w-[var(--page)] px-gutter pb-[56px] pt-[36px] sm:pb-[64px] sm:pt-[56px] lg:pb-[88px] lg:pt-[88px]">
        <div className="grid gap-[28px] md:grid-cols-[minmax(0,1fr)_clamp(220px,27vw,340px)] md:gap-[32px] lg:gap-[48px] 3xl:grid-cols-[minmax(0,1fr)_420px]">
          <Reveal className="max-w-[52rem] 3xl:max-w-[60rem]">
            <p className={`${EYEBROW} text-[var(--blue)]`}>{eyebrow}</p>
            <h1
              className={`${DISPLAY_FONT} mt-md text-[clamp(38px,6.6vw,88px)] font-semibold leading-[0.98] tracking-[-0.045em] text-[var(--ink)] md:max-lg:text-[6vw] 3xl:text-[102px]`}
            >
              {title}
            </h1>
            <p className="mt-lg max-w-[40rem] text-[16px] leading-[1.6] text-[var(--slate)] 2xs:text-[17px] lg:text-[20px]">{lead}</p>
            <div className="mt-lg flex flex-row flex-wrap items-center gap-xs sm:gap-sm lg:mt-xl">
              <Link href="/register" className={`${CTA_PRIMARY} ${CTA_SIZE_LG} ${HERO_CTA_PHONE} group`}>
                Get started free
                <ArrowRight size={16} weight="bold" className="transition-transform duration-300 group-hover:translate-x-1" />
              </Link>
              {secondary && (
                <Link href={secondary.href} className={`${CTA_SECONDARY} ${CTA_SIZE_LG} ${HERO_CTA_PHONE}`}>
                  {secondary.label}
                </Link>
              )}
            </div>
          </Reveal>
          {/* Phones: a wide strip under the actions; tablets and up: a tall photo beside the headline. */}
          <div className="kx-fade relative aspect-[16/10] overflow-hidden rounded-[18px] bg-[#e6e6e6] sm:aspect-[21/9] md:aspect-auto md:min-h-[320px] lg:min-h-[440px]">
            <Image
              src={photo.src}
              alt={photo.alt}
              fill
              loading="eager"
              fetchPriority="high"
              sizes="(min-width: 1680px) 420px, (min-width: 1240px) 340px, (min-width: 768px) 27vw, 100vw"
              className="object-cover"
              style={{ objectPosition: photo.position }}
            />
          </div>
        </div>
        {children && <div className="mt-[40px] sm:mt-[48px] lg:mt-[72px]">{children}</div>}
      </div>
    </header>
  );
}

/** A section's label and headline, with an optional lead. */
export function SectionHead({
  eyebrow,
  title,
  lead,
  dark = false,
  id,
}: {
  eyebrow: string;
  title: ReactNode;
  lead?: ReactNode;
  dark?: boolean;
  id?: string;
}) {
  return (
    <Reveal className="max-w-[46rem]">
      <p className={`${EYEBROW} ${dark ? "text-[var(--blue-on-dark)]" : "text-[var(--blue)]"}`}>{eyebrow}</p>
      <h2 id={id} className={`${H2} mt-md ${dark ? "text-white" : "text-[var(--ink)]"}`}>
        {title}
      </h2>
      {lead && (
        <p className={`mt-lg max-w-[38rem] text-[16px] leading-[1.6] 2xs:text-[17px] lg:text-[19px] ${dark ? "text-[#b5b5b5]" : "text-[var(--slate)]"}`}>
          {lead}
        </p>
      )}
    </Reveal>
  );
}

/**
 * A short list of facts with a blue tick rule, for the text side of a feature.
 * Phones (mobile redesign, the user, 2026-12-18: "too much information
 * together"): folded under "Details", so a step reads as its heading, one
 * paragraph and its picture; nothing is taken away. From 640px, the list.
 */
export function Facts({ items, dark = false }: { items: readonly ReactNode[]; dark?: boolean }) {
  return (
    <>
      <details className={`group mt-lg border-t sm:hidden ${dark ? "border-[var(--ink-line)]" : "border-[var(--line)]"}`}>
        <summary
          className={`flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-md text-[15px] font-semibold [&::-webkit-details-marker]:hidden ${
            dark ? "text-white" : "text-[var(--ink)]"
          }`}
        >
          Details
          <CaretDown size={16} weight="bold" aria-hidden className="transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none" />
        </summary>
        <FactList items={items} dark={dark} />
      </details>
      <FactList items={items} dark={dark} className="mt-lg max-sm:hidden" />
    </>
  );
}

function FactList({ items, dark, className = "" }: { items: readonly ReactNode[]; dark: boolean; className?: string }) {
  return (
    <ul className={`flex flex-col ${className}`}>
      {items.map((item, i) => (
        <li
          key={i}
          className={`flex gap-md border-t py-[12px] text-[15px] leading-[1.55] lg:py-[14px] lg:text-[16px] ${
            dark ? "border-[var(--ink-line)] text-[#d4d4d4]" : "border-[var(--line)] text-[var(--ink-2)]"
          }`}
        >
          <span aria-hidden className={`mt-[9px] h-[6px] w-[6px] shrink-0 rounded-full ${dark ? "bg-[var(--blue-on-dark)]" : "bg-[var(--blue)]"}`} />
          <span className="min-w-0">{item}</span>
        </li>
      ))}
    </ul>
  );
}

/** A framed example card in the app's style, labelled Example. What is inside sizes itself to the card (@min-...), not the screen. */
export function ExampleCard({
  title,
  children,
  dark = false,
  className = "",
}: {
  title: string;
  children: ReactNode;
  dark?: boolean;
  className?: string;
}) {
  return (
    <div className="@container">
    <div
      className={`rounded-[10px] p-md @min-[420px]:p-lg ${
        dark
          ? "bg-[var(--ink-2)] shadow-[0_0_0_1px_var(--ink-line)]"
          : "bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.06),0_30px_60px_-40px_rgba(0,0,0,0.35)]"
      } ${className}`}
    >
      <div className="flex items-center justify-between gap-sm">
        <span className={`text-[13px] font-medium ${dark ? "text-[#b5b5b5]" : "text-[var(--ink)]"}`}>{title}</span>
        <span className={`${EXAMPLE_TAG} text-[var(--slate-2)]`}>Example</span>
      </div>
      <div className="mt-md">{children}</div>
    </div>
    </div>
  );
}

/** Small mono label inside example cards. */
export const CARD_LABEL = `${LABEL} text-[var(--slate-2)]`;

/** The way on: a large link to the next page in the tour of the site. */
export function NextPage({ href, label, title }: { href: string; label: string; title: string }) {
  return (
    <section aria-label="Next page" className="border-t border-[var(--line)] bg-white">
      <Link
        href={href}
        className="group mx-auto flex max-w-[var(--page)] items-center justify-between gap-lg px-gutter py-[40px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-8px] focus-visible:outline-[var(--blue)] sm:py-[56px] lg:py-[72px]"
      >
        <span>
          <span className={`${EYEBROW} block text-[var(--slate-2)]`}>{label}</span>
          <span
            className={`${DISPLAY_FONT} mt-sm block text-balance text-[clamp(26px,4vw,52px)] font-semibold leading-[1.02] tracking-[-0.035em] text-[var(--ink)] transition-colors group-hover:text-[var(--blue)]`}
          >
            {title}
          </span>
        </span>
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full ring-1 ring-inset ring-[var(--line)] transition-[background-color,box-shadow] duration-300 group-hover:bg-[var(--blue)] group-hover:ring-[var(--blue)] sm:h-20 sm:w-20">
          <ArrowRight
            size={24}
            weight="bold"
            className="text-[var(--ink)] transition-[transform,color] duration-300 group-hover:translate-x-1 group-hover:text-white"
          />
        </span>
      </Link>
    </section>
  );
}

/** Questions and answers, open in the page as plain HTML (search engines read them). */
export function Questions({ items }: { items: readonly { q: string; a: ReactNode }[] }) {
  return (
    <div className="mt-xl divide-y divide-[var(--line)] border-y border-[var(--line)]">
      {items.map((it) => (
        <details key={it.q} className="group">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-md py-md text-[17px] font-semibold tracking-[-0.01em] text-[var(--ink)] marker:hidden focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue)] sm:text-[19px] [&::-webkit-details-marker]:hidden">
            {it.q}
            <span
              aria-hidden
              className="relative h-5 w-5 shrink-0 before:absolute before:left-0 before:top-1/2 before:h-[2px] before:w-5 before:-translate-y-1/2 before:bg-[var(--ink)] after:absolute after:left-1/2 after:top-0 after:h-5 after:w-[2px] after:-translate-x-1/2 after:bg-[var(--ink)] after:transition-transform after:duration-300 group-open:after:scale-y-0"
            />
          </summary>
          <div className="-mt-sm max-w-[48rem] pb-md text-[16px] leading-[1.65] text-[var(--slate)]">{it.a}</div>
        </details>
      ))}
    </div>
  );
}
