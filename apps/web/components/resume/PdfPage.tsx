/** The PDF being handed over: it lifts when a file is held above it, and is
 *  read from top to bottom while the upload is being parsed. Sized by its
 *  width; `--run` is how far the light travels. */
export function PdfPage({
  lifted = false,
  scanning = false,
  className = "w-24",
  run = 96,
}: {
  lifted?: boolean;
  scanning?: boolean;
  className?: string;
  run?: number;
}) {
  return (
    <span
      aria-hidden
      className={`relative block aspect-[96/124] shrink-0 overflow-hidden rounded-md bg-white shadow-md transition-transform duration-300 ${lifted ? "-translate-y-1.5" : ""} ${className}`}
    >
      <svg viewBox="0 0 96 124" fill="none" strokeLinecap="round" className="h-full w-full">
        <path d="M14 18h38" stroke="#0b1f5c" strokeWidth="6" />
        <path d="M14 30h24" stroke="#dfe3ee" strokeWidth="4" />
        <path d="M14 46h20M14 78h26" stroke="#2952ff" strokeWidth="4.5" />
        <path d="M14 56h68M14 65h54M14 88h68M14 97h60" stroke="#dfe3ee" strokeWidth="4" />
        <rect x="54" y="103" width="42" height="21" fill="#c62f1e" />
        <text x="75" y="118" textAnchor="middle" fill="#fff" fontSize="12" fontWeight="700" fontFamily="inherit">
          PDF
        </text>
      </svg>
      {scanning && (
        <span
          style={{ "--run": `${run}px` } as React.CSSProperties}
          className="rb-scan absolute inset-x-0 top-0 h-7 border-b-2 border-primary bg-linear-to-b from-transparent to-primary/25"
        />
      )}
    </span>
  );
}
