import Link from "next/link";
import { ArrowLeft } from "@phosphor-icons/react/dist/ssr";
import { InfoTooltip } from "./InfoTooltip";
import { GlyphTile } from "./glyphs";
import { PANEL } from "./controls";
import { FOCUS_RING } from "@/lib/focus";

/**
 * The frame every signed-in page sits in, so titles, gutters and the space
 * between sections land in the same place from page to page. `wide` is for
 * pages of several columns, `read` for one column of forms or text.
 */
export function Page({
  width = "wide",
  className = "",
  children,
}: {
  width?: "wide" | "read";
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`mx-auto flex w-full min-w-0 flex-col gap-section px-gutter pb-xxl pt-md sm:pt-xl lg:px-xl ${
        width === "wide" ? "max-w-[1264px] 3xl:max-w-[1400px]" : "max-w-[864px]"
      } ${className}`}
    >
      {children}
    </div>
  );
}

/** A page's title, the line under it, and what can be done from the top. */
export function PageHeader({
  title,
  description,
  back,
  actions,
  live = false,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Where this page was opened from; sits above the title. */
  back?: { label: string; href?: string; onClick?: () => void };
  actions?: React.ReactNode;
  /** The title arrives after the page does (the Dashboard's greeting). */
  live?: boolean;
}) {
  const backClass = `tap mb-sm inline-flex w-fit items-center gap-xs rounded-md text-label-sm font-medium text-on-surface-variant transition-colors hover:text-on-surface ${FOCUS_RING}`;
  return (
    <header className="flex flex-col" aria-live={live ? "polite" : undefined}>
      {back &&
        (back.href ? (
          <Link href={back.href} onClick={back.onClick} className={backClass}>
            <ArrowLeft size={14} /> {back.label}
          </Link>
        ) : (
          <button type="button" onClick={back.onClick} className={backClass}>
            <ArrowLeft size={14} /> {back.label}
          </button>
        ))}
      <div className="flex flex-wrap items-end justify-between gap-x-lg gap-y-sm">
        <div className="min-w-0 max-w-[46rem]">
          <h1 className="font-display text-headline-xl text-on-surface [overflow-wrap:anywhere]">{title}</h1>
          {description && <p className="mt-1 text-body-sm text-on-surface-variant sm:text-body-md">{description}</p>}
        </div>
        {actions && <div className="flex max-w-full shrink-0 flex-wrap items-center gap-sm">{actions}</div>}
      </div>
    </header>
  );
}

/**
 * A titled section on its own surface. `flush` drops the body's padding, for
 * lists whose rows run edge to edge with hairlines between them.
 */
export function Panel({
  title,
  info,
  aside,
  flush = false,
  className = "",
  bodyClassName = "",
  children,
}: {
  title?: React.ReactNode;
  info?: string;
  /** Sits at the right of the title: a count, a link, a small button. */
  aside?: React.ReactNode;
  flush?: boolean;
  className?: string;
  bodyClassName?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={`${PANEL} flex min-w-0 flex-col ${className}`}>
      {title && (
        <div className={`flex min-h-[52px] items-center justify-between gap-sm px-md sm:px-lg ${flush ? "border-b border-line" : "pt-1"}`}>
          <h2 className="flex min-w-0 items-center gap-xs text-headline-md text-on-surface">
            <span className="min-w-0">{title}</span>
            {info && <InfoTooltip text={info} />}
          </h2>
          {aside && <div className="flex shrink-0 items-center gap-sm text-label-sm text-on-surface-variant">{aside}</div>}
        </div>
      )}
      <div className={`flex min-w-0 flex-1 flex-col ${flush ? "" : `px-md pb-md sm:px-lg sm:pb-lg ${title ? "" : "pt-md sm:pt-lg"}`} ${bodyClassName}`}>
        {children}
      </div>
    </section>
  );
}

/** What a section says before it has anything in it: the fact, then the step
 * that fills it. `icon` is the section's own drawing (components/ui/glyphs). */
export function EmptyState({
  icon,
  title,
  children,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-xs px-md py-xl text-center">
      {icon && <GlyphTile className="mb-sm text-on-surface-variant">{icon}</GlyphTile>}
      <p className="text-label-md font-semibold text-on-surface">{title}</p>
      {children && <p className="max-w-[26rem] text-body-sm text-on-surface-variant">{children}</p>}
      {action && <div className="mt-sm">{action}</div>}
    </div>
  );
}
