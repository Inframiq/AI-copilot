"use client";
import Link from "next/link";
import { CaretRight } from "@phosphor-icons/react";
import { PANEL, ROW } from "@/components/ui/controls";
import { SectionTitle } from "./SectionTitle";

export interface ProgressItem {
  label: string;
  /** The figure, as it reads: "53%", "3". */
  value: string;
  detail: string;
  href: string;
  /** 0-100: drawn as a thin bar under the row. */
  share?: number;
}

/**
 * The Dashboard's progress on a phone (mobile redesign, the user,
 * 2026-12-18: "too cluttered"): one card, one row a fact, each opening its
 * page. From 640px the four cards with their pictures take over.
 */
export function ProgressList({ items, ready }: { items: ProgressItem[]; ready: boolean }) {
  return (
    <section aria-labelledby="progress-title" className="flex min-w-0 flex-col sm:hidden">
      <SectionTitle id="progress-title">Your progress</SectionTitle>
      <ul className={`divide-y divide-line overflow-hidden ${PANEL}`}>
        {items.map((it) => (
          <li key={it.label}>
            <Link href={it.href} className={`flex min-h-[64px] items-center gap-3 px-4 py-3 ${ROW}`}>
              <span className="min-w-0 flex-1">
                <span className="block text-label-md font-semibold text-on-surface">{it.label}</span>
                {ready ? (
                  <span className="mt-0.5 block truncate text-label-sm text-on-surface-variant">{it.detail}</span>
                ) : (
                  <span aria-hidden className="skeleton mt-1.5 block h-3 w-28 rounded-full" />
                )}
                {ready && it.share != null && (
                  <span aria-hidden className="mt-2 block h-1 overflow-hidden rounded-full bg-primary-fixed">
                    <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.min(100, it.share)}%` }} />
                  </span>
                )}
              </span>
              {ready ? (
                <span className="shrink-0 font-display text-[22px] font-semibold leading-none tracking-[-0.02em] tabular text-on-surface">
                  {it.value}
                </span>
              ) : (
                <span aria-hidden className="skeleton h-5 w-10 shrink-0 rounded-full" />
              )}
              <CaretRight size={14} weight="bold" aria-hidden className="shrink-0 text-outline" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
