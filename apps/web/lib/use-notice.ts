"use client";
import { useCallback, useEffect, useState } from "react";

const NOTICE_MS = 4000;

/** What was just done, in words, for a few seconds (shown by DoneNotice).
 *  Each `say` starts the time again; `clear` takes it down early. */
export function useNotice() {
  const [notice, setNotice] = useState<{ text: string } | null>(null);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  const say = useCallback((text: string) => setNotice({ text }), []);
  const clear = useCallback(() => setNotice(null), []);
  return { notice: notice?.text ?? null, say, clear };
}
