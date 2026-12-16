import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight } from "@phosphor-icons/react";
import { TONES } from "@/components/dashboard/ActionTile";
import { CreateScene, UploadScene } from "@/components/dashboard/scenes";
import { CARD_LINK } from "@/components/ui/controls";
import { NEW_FROM_SCRATCH, NEW_FROM_UPLOAD } from "@/lib/new-resume";

/** The two ways to start a résumé, and nothing else. */
export function StartChoice() {
  return (
    <div className="grid grid-cols-2 gap-sm sm:gap-md">
      <Way href={NEW_FROM_UPLOAD} tone="sky" title="Upload existing resume" note="PDF up to 10 MB" scene={<UploadScene />} />
      <Way href={NEW_FROM_SCRATCH} tone="violet" title="Start from scratch" note="Pick a template" scene={<CreateScene />} />
    </div>
  );
}

function Way({
  href,
  tone,
  title,
  note,
  scene,
}: {
  href: string;
  tone: keyof typeof TONES;
  title: string;
  note: string;
  scene: ReactNode;
}) {
  return (
    <Link
      href={href}
      style={TONES[tone]}
      className={`group relative isolate flex min-h-[300px] min-w-0 flex-col justify-between overflow-hidden rounded-2xl bg-(--ground) p-md sm:min-h-[400px] sm:p-xl ${CARD_LINK}`}
    >
      <span>
        <span className="block font-display text-[19px] font-semibold leading-[1.15] tracking-[-0.02em] text-on-primary-fixed sm:text-[30px]">
          {title}
        </span>
        <span className="mt-sm block text-label-md font-medium text-on-primary-fixed/75">{note}</span>
      </span>
      <span
        aria-hidden
        className="grid h-12 w-12 place-items-center rounded-full bg-white text-on-primary-fixed shadow-sm transition-colors duration-200 group-hover:bg-(--accent) group-hover:text-white max-lg:hidden"
      >
        <ArrowRight size={20} weight="bold" />
      </span>
      <span className="pointer-events-none absolute -bottom-2 -right-4 -z-10 w-[190px] max-2xs:w-[160px] sm:-right-2 sm:w-[310px] lg:w-[390px]">
        {scene}
      </span>
    </Link>
  );
}
