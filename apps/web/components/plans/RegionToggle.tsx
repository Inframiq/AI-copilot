"use client";

export type PriceRegion = "india" | "international";

const OPTIONS: { id: PriceRegion; label: string }[] = [
  { id: "india", label: "India (₹)" },
  { id: "international", label: "International ($)" },
];

/**
 * Which price the plan cards show: rupees for customers in India, dollars
 * for everyone else. Both are always stated in the payment terms below the
 * cards; this only picks the one the cards lead with.
 */
export function RegionToggle({
  value,
  onChange,
  tone = "app",
}: {
  value: PriceRegion;
  onChange: (region: PriceRegion) => void;
  /** "site": the public pages' palette (inside .kx-mk). */
  tone?: "app" | "site";
}) {
  const site = tone === "site";
  return (
    <div
      role="group"
      aria-label="Show prices for"
      className={
        site
          ? "inline-flex self-start rounded-full bg-[var(--mist)] p-[3px] ring-1 ring-inset ring-[var(--line)]"
          : "inline-flex self-start rounded-full border border-outline-variant/60 bg-surface-container-low p-0.5"
      }
    >
      {OPTIONS.map((option) => {
        const active = option.id === value;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.id)}
            className={
              site
                ? `h-9 rounded-full px-md text-[14px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue)] ${
                    active ? "bg-white text-[var(--ink)] shadow-[0_1px_3px_rgba(10,12,16,0.12)]" : "text-[var(--slate)] hover:text-[var(--ink)]"
                  }`
                : `rounded-full px-md py-1.5 text-label-md transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${
                    active ? "bg-white text-on-surface shadow-sm font-semibold" : "text-on-surface-variant hover:text-on-surface"
                  }`
            }
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
