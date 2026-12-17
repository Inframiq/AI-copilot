import Link from "next/link";
import { WordmarkLockup } from "@/components/ui/ByCompany";
import { DISPLAY_FONT, EYEBROW } from "@/components/marketing/cta";
import { AuthBackLink } from "./AuthBackLink";

/**
 * The frame of the sign-in and sign-up screens, in the public site's look
 * (the (auth) layout supplies the faces and palette): the logo and the way
 * home along the top, a headline beside the form on a laptop and above it on
 * a phone. The form itself, and everything it does, stays in each page.
 */
export function AuthScreen({
  eyebrow,
  title,
  lead,
  children,
}: {
  eyebrow: string;
  title: string;
  lead: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-[100svh] flex-col">
      <header className="mx-auto flex h-[68px] w-full max-w-[var(--page)] items-center justify-between gap-md px-gutter">
        <Link
          href="/"
          aria-label="KripaX home"
          className="flex shrink-0 items-center rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue)]"
        >
          <WordmarkLockup width={124} height={27} priority />
        </Link>
        <AuthBackLink />
      </header>

      <main className="flex flex-1 items-start md:items-center">
        <div className="mx-auto grid w-full max-w-[var(--page)] items-center gap-xl px-gutter pb-[56px] pt-[24px] md:grid-cols-2 md:gap-[40px] md:py-[56px] lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:gap-[88px] lg:py-[72px]">
          <div className="kx-fade">
            <p className={`${EYEBROW} text-[var(--blue)]`}>{eyebrow}</p>
            <h1
              className={`${DISPLAY_FONT} mt-md text-[clamp(36px,5.4vw,68px)] font-semibold leading-[1] tracking-[-0.045em] text-[var(--ink)] 3xl:text-[76px]`}
            >
              {title}
            </h1>
            <p className="mt-lg max-w-[28rem] text-[16px] leading-[1.6] text-[var(--slate)] 2xs:text-[17px] lg:text-[19px]">{lead}</p>
          </div>
          <div
            className="kx-fade rounded-[8px] bg-white p-lg shadow-[0_0_0_1px_var(--line),0_40px_80px_-48px_rgba(0,0,0,0.45)] sm:p-xl"
            style={{ animationDelay: "0.1s" }}
          >
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}

/** The line at the top of the form, its second half marked like a highlighter. */
export function AuthCaption() {
  return (
    <h2
      className={`${DISPLAY_FONT} text-[clamp(22px,7.1vw,32px)] font-semibold leading-[1.2] tracking-[-0.035em] text-[var(--ink)] md:text-[clamp(25px,2.7vw,36px)]`}
    >
      Dream job?
      <br />
      <span className="box-decoration-clone bg-[linear-gradient(transparent_58%,color-mix(in_srgb,var(--blue)_22%,transparent)_58%,color-mix(in_srgb,var(--blue)_22%,transparent)_92%,transparent_92%)] text-[var(--blue)]">
        Dress your résumé for it.
      </span>
    </h2>
  );
}

/** The Google sign-in button, shared by both screens. */
export const GOOGLE_BUTTON =
  "flex h-12 w-full items-center justify-center gap-sm rounded-full bg-white text-[15px] font-semibold text-[var(--ink)] " +
  "ring-1 ring-inset ring-[var(--line)] transition-[box-shadow,background-color] duration-300 hover:ring-[var(--ink)] " +
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] " +
  "disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:ring-[var(--line)]";

/** The consent checkbox's row and box. */
export const CONSENT_ROW = "flex cursor-pointer items-start gap-sm";
export const CONSENT_BOX = "mt-[3px] h-4 w-4 shrink-0 cursor-pointer accent-[var(--blue)]";
export const CONSENT_TEXT = "text-[14px] leading-[1.55] text-[var(--slate)]";
export const TEXT_LINK = "font-medium text-[var(--blue)] underline-offset-2 hover:underline";

export function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.9c1.7-1.56 2.7-3.87 2.7-6.62z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.9-2.26c-.8.54-1.84.86-3.06.86-2.35 0-4.34-1.59-5.05-3.72H.98v2.33A9 9 0 0 0 9 18z" />
      <path fill="#FBBC05" d="M3.95 10.7A5.4 5.4 0 0 1 3.67 9c0-.59.1-1.17.28-1.7V4.97H.98A9 9 0 0 0 0 9c0 1.45.35 2.83.98 4.03l2.97-2.33z" />
      <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58C13.46.89 11.43 0 9 0A9 9 0 0 0 .98 4.97l2.97 2.33C4.66 5.17 6.65 3.58 9 3.58z" />
    </svg>
  );
}
