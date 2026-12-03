"use client";
import { useCallback, useEffect, useRef, useState } from "react";

/** How long a control must stay still to count as at rest. */
export const REST_MS = 400;

/**
 * A control that reports every step of a drag (a colour picker), applied only
 * once it stops: the value shown follows every step, `apply` gets the last
 * one. Applying each step sent the server a render a step, past its limit.
 *
 * Returns the value to show, the step handler, and `settle`, which applies a
 * waiting value now (leaving the control). Closing it applies one too.
 */
export function useAtRest<T>(value: T, apply: (next: T) => void): [T, (next: T) => void, () => void] {
  const [moving, setMoving] = useState<{ value: T } | null>(null);
  const waiting = useRef<{ value: T; apply: (next: T) => void } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const settle = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    const last = waiting.current;
    waiting.current = null;
    if (!last) return;
    setMoving(null);
    last.apply(last.value);
  }, []);

  const move = useCallback((next: T) => {
    setMoving({ value: next });
    waiting.current = { value: next, apply };
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(settle, REST_MS);
  }, [apply, settle]);

  useEffect(() => settle, [settle]);

  return [moving ? moving.value : value, move, settle];
}
