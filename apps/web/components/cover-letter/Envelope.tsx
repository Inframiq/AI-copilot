import { toneStyle } from "@/components/ui/EmptyStage";

/**
 * The envelope for the letter about to be written. Picking a job addresses
 * it: the company and role on the front, the sender in the corner. Nothing
 * here is made up, so what isn't known yet stays a blank line.
 */
export function Envelope({ from, to, role }: { from?: string | null; to?: string | null; role?: string | null }) {
  const blank = (w: string) => <span className="block h-2 rounded-full bg-[#d5def6]" style={{ width: w }} />;
  return (
    <div
      aria-hidden
      style={toneStyle("air")}
      className="relative grid min-h-[220px] place-items-center overflow-hidden rounded-xl bg-(--ground) p-md sm:p-lg"
    >
      {/* The letter, tucked in behind. */}
      <div className="absolute left-1/2 top-4 h-40 w-[min(19rem,70%)] -translate-x-1/2 rounded-lg bg-white/70 sm:top-5" />
      <div className="relative mt-4 flex aspect-[1.85] w-full max-w-[24rem] flex-col overflow-hidden rounded-lg bg-white p-4 shadow-lg sm:p-5">
        <span className="absolute inset-x-0 top-0 h-2 bg-[repeating-linear-gradient(115deg,#2952ff_0_16px,#fff_16px_26px,#f0705a_26px_42px,#fff_42px_52px)]" />
        <div className="flex items-start justify-between gap-md pt-1.5">
          <span className="min-w-0 pt-1 text-label-sm font-medium text-on-surface-variant">
            {from ? <span className="block truncate">{from}</span> : blank("5rem")}
          </span>
          <Stamp />
        </div>
        <div key={`${to}|${role}`} className="cl-address mx-auto mt-auto w-[68%] pb-2 sm:pb-4">
          {role ? (
            <>
              <span className="line-clamp-2 font-display text-[18px] max-2xs:line-clamp-1 font-semibold leading-tight tracking-[-0.02em] text-on-primary-fixed sm:text-[21px]">
                {to || role}
              </span>
              {to && (
                <span className="mt-1 line-clamp-1 text-label-sm font-normal text-on-surface-variant">{role}</span>
              )}
            </>
          ) : (
            <span className="flex flex-col gap-2">
              {blank("78%")}
              {blank("100%")}
              {blank("54%")}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

/** Perforated, cancelled and carrying a page: the sender is a résumé. */
function Stamp() {
  return (
    <svg viewBox="0 0 92 60" className="-mr-1 h-12 w-auto shrink-0 sm:h-14" fill="none">
      <g stroke="#9db0e8" strokeWidth="2">
        <path d="M0 20c7-5 11 5 18 0s11 5 18 0M0 30c7-5 11 5 18 0s11 5 18 0M0 40c7-5 11 5 18 0s11 5 18 0" />
      </g>
      <rect x="44" y="2" width="46" height="56" fill="#2952ff" />
      <rect
        x="44"
        y="2"
        width="46"
        height="56"
        stroke="#fff"
        strokeWidth="4"
        strokeDasharray="0 6"
        strokeLinecap="round"
      />
      <path d="M57 14h14l8 8v24H57Z" fill="#fff" />
      <path d="M71 14v8h8Z" fill="#b8c6ff" />
      <path d="M61 28h8M61 34h14M61 40h11" stroke="#0b1f5c" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}
