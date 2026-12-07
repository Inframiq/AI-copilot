"use client";
import { MotionConfig } from "motion/react";

/** Motion follows the visitor's reduced-motion setting across the landing page. */
export function MotionPrefs({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
