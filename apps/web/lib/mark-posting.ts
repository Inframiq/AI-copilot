/**
 * A job posting cut into runs of text, with the skills an analysis named
 * marked where the posting says them: "matched" is on the résumé, "missing"
 * is not. Joined back together the runs are the posting, letter for letter.
 */
export type Mark = "matched" | "missing";
export interface Run {
  text: string;
  mark?: Mark;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function markPosting(posting: string, matched: string[], missing: string[]): Run[] {
  const kind = new Map<string, Mark>();
  const key = (s: string) =>
    s
      .toLowerCase()
      .replace(/[\s-]+/g, " ")
      .trim();
  for (const s of missing) if (key(s)) kind.set(key(s), "missing");
  for (const s of matched) if (key(s)) kind.set(key(s), "matched");
  if (!posting || kind.size === 0) return posting ? [{ text: posting }] : [];

  // "C" and "Go" are words on their own: only as the skill itself is written.
  const short = new Set([...matched, ...missing].map((s) => s.trim()).filter((s) => s.length <= 2));

  // Longest first, so "Power BI Desktop" is not marked as "Power BI". A
  // space in a skill also matches a hyphen or a line break in the posting.
  const any = [...kind.keys()]
    .sort((a, b) => b.length - a.length)
    .map((k) => k.split(" ").map(escape).join("[\\s-]+"))
    .join("|");
  const re = new RegExp(`(?<![\\p{L}\\p{N}+#&])(?:${any})(?![\\p{L}\\p{N}+#&])`, "giu");

  const runs: Run[] = [];
  let at = 0;
  for (const m of posting.matchAll(re)) {
    if (m[0].length <= 2 && !short.has(m[0])) continue;
    if (m.index > at) runs.push({ text: posting.slice(at, m.index) });
    runs.push({ text: m[0], mark: kind.get(key(m[0])) });
    at = m.index + m[0].length;
  }
  if (at < posting.length) runs.push({ text: posting.slice(at) });
  return runs;
}
