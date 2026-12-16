"use client";
import { useLayoutEffect, useRef } from "react";
import { printedName } from "@/lib/cover-letter";

export interface LetterHead {
  name: string | null;
  email: string | null;
  phone: string | null;
  location: string | null;
}

/**
 * The letter on its page, as the PDF prints it (apps/api
 * templates/cover_letter.html): US Letter with one-inch margins, Arial 11pt,
 * headed with the account's details and today's date. Only the text under
 * them is typed in; the page grows with it.
 */
export function LetterPage({ head, value, onChange }: { head: LetterHead; value: string; onChange: (text: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);

  // As tall as the text, at whatever width the page has now.
  useLayoutEffect(() => {
    const el = ref.current;
    // Where the browser can size it to its text (field-sizing), it does.
    if (!el || globalThis.CSS?.supports?.("field-sizing", "content")) return;
    const fit = () => {
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    };
    fit();
    if (typeof ResizeObserver === "undefined") return;
    let width = el.clientWidth;
    const watch = new ResizeObserver(() => {
      if (el.clientWidth !== width) { width = el.clientWidth; fit(); }
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, [value]);

  const today = new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
  return (
    <div className="@container mx-auto w-full max-w-[816px]">
      <div className="flex min-h-[129cqw] flex-col rounded-lg border border-line bg-white px-[8cqw] py-[9cqw] font-[Arial,Helvetica,sans-serif] text-[#111] shadow-md transition-shadow focus-within:ring-3 focus-within:ring-primary/25 @[640px]:px-[11.76cqw] @[640px]:py-[11.76cqw]">
        <div className="[overflow-wrap:anywhere]">
          {head.name && <p className="text-[19px] font-bold leading-[1.5] sm:text-[21.3px]">{printedName(head.name)}</p>}
          <p className="text-[12.7px] max-2xs:text-[11.5px] leading-[1.5] text-[#444]">
            {[head.email, head.phone, head.location].filter(Boolean).map((part, i, all) => (
              <span key={i}>
                <span className="inline-block max-w-full">{part}{i < all.length - 1 && " ·"}</span>{" "}
              </span>
            ))}
          </p>
          <p className="my-5 text-[14px] leading-[1.5] sm:my-7">{today}</p>
        </div>
        <textarea
          ref={ref}
          value={value}
          aria-label="Letter text"
          maxLength={20000}
          onChange={(e) => onChange(e.target.value)}
          className="field-sizing-content block w-full flex-1 resize-none overflow-hidden bg-transparent text-[16px] leading-[1.5] outline-none sm:text-[14.67px]"
        />
      </div>
    </div>
  );
}
