"use client";
import { useEffect, useState } from "react";
import { useReducedMotion } from "motion/react";

/**
 * The visitor's reduced-motion setting, read only after the page has
 * hydrated. The server cannot know the setting, so reading it during the
 * first render would give the browser different HTML from the server's
 * (a hydration mismatch). Until mount this answers false; MotionConfig
 * reducedMotion="user" on the page keeps entrance transforms off meanwhile.
 */
export function useReduced(): boolean {
  const reduce = useReducedMotion();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted && !!reduce;
}
