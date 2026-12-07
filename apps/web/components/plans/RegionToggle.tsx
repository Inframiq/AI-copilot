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
export function RegionToggle({ value, onChange }: { value: PriceRegion; onChange: (region: PriceRegion) => void }) {
  return (
    <div role="group" aria-label="Show prices for" className="inline-flex self-start rounded-full border border-outline-variant/60 bg-surface-container-low p-0.5">
      {OPTIONS.map((option) => {
        const active = option.id === value;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.id)}
            className={`rounded-full px-md py-1.5 text-label-md transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${
              active ? "bg-white text-on-surface shadow-sm font-semibold" : "text-on-surface-variant hover:text-on-surface"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
