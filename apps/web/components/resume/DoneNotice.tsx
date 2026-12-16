import { CheckCircle } from "@phosphor-icons/react";

/** What was just done ("Resume saved successfully"), over the foot of the
 *  page for a few seconds. The status itself is always there, so a screen
 *  reader hears what comes into it. */
export function DoneNotice({ text }: { text: string | null }) {
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-[84px] z-40 flex justify-center px-md">
      {text && (
        <p className="tp-step flex min-w-0 max-w-full items-center gap-sm rounded-xl bg-on-primary-fixed px-md py-3 text-label-md font-medium text-white shadow-xl">
          <CheckCircle size={18} weight="fill" className="shrink-0 text-[#7ee2a8]" />
          <span className="min-w-0 truncate">{text}</span>
        </p>
      )}
    </div>
  );
}
