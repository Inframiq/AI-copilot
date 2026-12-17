import { CTA_PRIMARY, CTA_SECONDARY, CTA_SIZE_LG, DISPLAY_FONT } from "@/components/marketing/cta";
import { display } from "@/components/marketing/display-font";
import { WordmarkLockup } from "@/components/ui/ByCompany";
import { HangerArt } from "@/components/auth/WardrobeArt";

/**
 * The 404 and error pages, in the public site's look: the clothes rail from
 * sign-in runs across the screen, with nothing on the hanger (404) or with a
 * résumé hanging crooked (an error).
 */
export function LostPage({ art, title, text, onRetry }: { art: "empty" | "crooked"; title: string; text: string; onRetry?: () => void }) {
  return (
    <main className={`kx-mk ${display.variable} flex min-h-[100svh] flex-col overflow-x-clip bg-[var(--mist)]!`}>
      <div className="mx-auto flex h-[68px] w-full max-w-[var(--page)] items-center px-gutter">
        {/* A full load, not <Link>: an error page must not trust the router. */}
        <a href="/" aria-label="KripaX home" className="flex shrink-0 items-center rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue)]">
          <WordmarkLockup width={124} height={27} priority />
        </a>
      </div>
      <div className="flex flex-1 flex-col items-center px-gutter pb-[48px] pt-[4vh] text-center">
        <HangerArt art={art} className="h-auto w-[min(300px,64vw)]" />
        <h1 className={`${DISPLAY_FONT} mt-xl text-[clamp(30px,5vw,60px)] font-semibold leading-[1.05] tracking-[-0.045em] text-[var(--ink)]`}>{title}</h1>
        <p className="mt-md max-w-[30rem] text-[16px] leading-[1.6] text-[var(--slate)] md:text-[18px]">{text}</p>
        <div className="mt-xl flex flex-wrap items-center justify-center gap-sm">
          {onRetry && (
            <button type="button" onClick={onRetry} className={`${CTA_PRIMARY} ${CTA_SIZE_LG}`}>Try again</button>
          )}
          <a href="/dashboard" className={`${onRetry ? CTA_SECONDARY : CTA_PRIMARY} ${CTA_SIZE_LG}`}>Go to dashboard</a>
        </div>
      </div>
    </main>
  );
}
