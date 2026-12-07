import Image from "next/image";
import { RESUME_TEMPLATES } from "@/lib/resume-templates";
import { MONO } from "./cta";

/**
 * The real template previews from the Builder's gallery, drifting slowly
 * past. The row is drawn twice so the loop has no seam; the copy is hidden
 * from screen readers. Hovering or focusing stops it, and reduced motion
 * leaves it still (globals.css, .kx-drift).
 */
export function TemplateStrip() {
  const row = (copy: boolean) =>
    RESUME_TEMPLATES.map((t) => (
      <figure key={`${copy ? "b" : "a"}-${t.id}`} className="w-[150px] shrink-0 sm:w-[184px]" aria-hidden={copy || undefined}>
        <div className="relative aspect-[834/1179] overflow-hidden rounded-[4px] bg-white shadow-[0_0_0_1px_rgba(10,12,16,0.08),0_20px_40px_-28px_rgba(10,12,16,0.4)]">
          <Image
            src={`/resume-templates/${t.id}.png`}
            alt={copy ? "" : `${t.label} résumé template`}
            fill
            sizes="184px"
            loading="lazy"
            className="object-cover object-top"
          />
        </div>
        <figcaption className={`${MONO} mt-sm text-[12px] text-[var(--slate)]`}>{t.label}</figcaption>
      </figure>
    ));

  return (
    <div className="relative overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_6%,black_94%,transparent)]">
      <div className="kx-drift flex w-max gap-lg py-sm">
        {row(false)}
        {row(true)}
      </div>
    </div>
  );
}
