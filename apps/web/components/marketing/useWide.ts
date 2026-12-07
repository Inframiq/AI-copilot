"use client";
import { useEffect, useState } from "react";

/** Whether the viewport is at least `min` pixels wide; false until mounted. */
export function useWide(min = 1024): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(`(min-width: ${min}px)`);
    const update = () => setWide(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, [min]);
  return wide;
}
