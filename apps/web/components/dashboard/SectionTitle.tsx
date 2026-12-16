import { InfoTooltip } from "@/components/ui/InfoTooltip";

/** A Dashboard section's title: on the page itself, above its content. */
export function SectionTitle({
  id,
  info,
  aside,
  children,
}: {
  id?: string;
  info?: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-sm flex min-h-8 items-center justify-between gap-sm">
      <h2 id={id} className="flex min-w-0 items-center gap-xs text-headline-md text-on-surface">
        {children}
        {info && <InfoTooltip text={info} />}
      </h2>
      {aside && <div className="flex shrink-0 items-center gap-xs">{aside}</div>}
    </div>
  );
}
