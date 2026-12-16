"use client";
import { useEffect, useRef, useState } from "react";
import { useResumeStore } from "@/stores/resume-store";
import { SECTION_ORDER, type SectionId } from "@/lib/section-completeness";
import { BuilderHeader } from "./BuilderHeader";
import { SectionStepper } from "./SectionStepper";
import { SectionBody } from "./SectionBody";
import { BuilderNav } from "./BuilderNav";
import { DoneNotice } from "@/components/resume/DoneNotice";
import { useResumeSave } from "@/lib/use-resume-save";
import { ContextRail } from "./ContextRail";
import { MinimumSheet } from "./MinimumSheet";
import { missingForResume, type MinimumGap } from "@/lib/resume-minimum";

/**
 * The guided Builder: one section at a time, with two-way navigation.
 *
 * Holds only which section is open. Everything else — the résumé itself,
 * autosave, JD context — already lives in resume-store and tailoring-store,
 * so moving between the Builder and the Studio loses nothing.
 */
export function BuilderShell({
  title,
  onBack,
  backLabel,
  onPreview,
  onTailor,
}: {
  title: string;
  onBack: () => void;
  backLabel: string;
  onPreview: () => void;
  /** Path B's route into tailoring; omitted, the rail simply stays quiet. */
  onTailor?: () => void;
}) {
  const content = useResumeStore((s) => s.content);
  const [current, setCurrent] = useState<SectionId>("contact");
  const i = SECTION_ORDER.indexOf(current);
  const { save, notice } = useResumeSave();
  const scrollRef = useRef<HTMLDivElement>(null);
  // What the résumé still needs before Preview or Tailor (lib/resume-
  // minimum): skipping every section made a résumé of just the header.
  const [gaps, setGaps] = useState<MinimumGap[] | null>(null);
  const onlyWhenReady = (go: () => void) => () => {
    const missing = missingForResume(content);
    if (missing.length) setGaps(missing);
    else go();
  };

  // Sections replace each other inside one scroll container, so without this
  // you arrive at a new section already scrolled into its middle, heading
  // off-screen above.
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [current]);

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <BuilderHeader
        title={title}
        onBack={onBack}
        backLabel={backLabel}
        onSave={() => void save()}
        onPreview={i < SECTION_ORDER.length - 1 ? onlyWhenReady(onPreview) : undefined}
      />
      <SectionStepper content={content} current={current} onSelect={setCurrent} />

      {/* The section is the focus; the rail sits beside it on wide screens and
          stacks underneath on narrow ones rather than competing for width. */}
      <div
        ref={scrollRef}
        data-section-scroll
        className="flex flex-1 flex-col gap-lg sm:gap-xl overflow-y-auto overscroll-y-contain px-md py-md sm:px-lg sm:py-xl lg:flex-row lg:justify-center"
      >
        {/* Keyed so the fade replays on every change, not just the first. */}
        <main key={current} className="section-enter w-full max-w-3xl">
          <SectionBody id={current} />
        </main>
        <ContextRail onTailor={onTailor && onlyWhenReady(onTailor)} />
      </div>

      <BuilderNav
        current={current}
        onPrevious={() => i > 0 && setCurrent(SECTION_ORDER[i - 1])}
        onNext={() => i < SECTION_ORDER.length - 1 && setCurrent(SECTION_ORDER[i + 1])}
        onPreview={onlyWhenReady(onPreview)}
      />

      {gaps && (
        <MinimumSheet
          gaps={gaps}
          onGo={(section) => { setGaps(null); setCurrent(section); }}
          onClose={() => setGaps(null)}
        />
      )}
      <DoneNotice text={notice} />
    </div>
  );
}
