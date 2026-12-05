import type { ResumeContent } from "@career-copilot/types";

/**
 * Dot paths from the rendered document back to the résumé model.
 *
 * The templates carry `data-field="experience.0.bullets.2"` on editable text;
 * these turn that string into a read, or an immutable write.
 *
 * A path that no longer resolves — a stale attribute from an earlier render,
 * or a key the model never had — is ignored rather than created. An edit can
 * therefore never invent structure or corrupt the résumé, which matters
 * because the attribute comes from a document the user has been typing into.
 */
type Node = Record<string, unknown> | unknown[];

function segments(path: string): string[] {
  return path.split(".").filter(Boolean);
}

function get(node: unknown, key: string): unknown {
  if (Array.isArray(node)) {
    const i = Number(key);
    return Number.isInteger(i) ? node[i] : undefined;
  }
  if (node && typeof node === "object") return (node as Record<string, unknown>)[key];
  return undefined;
}

export function readField(content: ResumeContent, path: string): string | undefined {
  const keys = segments(path);
  if (keys.length === 0) return undefined;
  let node: unknown = content;
  for (const key of keys) {
    node = get(node, key);
    if (node === undefined || node === null) return undefined;
  }
  return typeof node === "string" ? node : undefined;
}

/** Nothing a résumé would print: no text once tags and spaces — a no-break
 *  or zero-width one, as an emptied editable line leaves — are gone. */
export function isBlankText(value: string): boolean {
  return value.replace(/<[^>]*>/g, "").replace(/[\s\u200b\ufeff]/g, "") === "";
}

/** A job, a project (its own or inside a job) or a degree: the whole of it. */
const ENTRY = /^(?:experience|projects|education)\.\d+(?:\.projects\.\d+)?(?=\.)/;

/** The entry a field belongs to ("education.1.degree" → "education.1"). */
export function entryPath(path: string): string | undefined {
  return ENTRY.exec(path)?.[0];
}

/** What makes an entry worth printing (apps/api pdf.py entry_prints). Not its
 *  dates: a job left with dates alone is one that was emptied. */
const ENTRY_TEXT = [
  "title", "company", "location", "bullets", "projects",
  "name", "client", "domain", "role", "tech_stack", "link", "live_link",
  "degree", "institution", "year", "gpa", "honors",
];

function entryPrints(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (Array.isArray(value)) return value.some(entryPrints);
  if (typeof value === "object") return ENTRY_TEXT.some((key) => entryPrints(get(value, key)));
  return !isBlankText(String(value));
}

/** How long Undo is offered after an entry is removed. */
export const UNDO_MS = 10_000;

/** An entry taken off the résumé, kept for Undo. */
export interface RemovedEntry {
  /** Where it was: "education.1". */
  path: string;
  entry: unknown;
}

function at(content: ResumeContent, keys: string[]): unknown {
  return keys.reduce<unknown>((node, key) => get(node, key), content);
}

/** The résumé without an entry; the same résumé if the path is stale. */
export function removeEntry(
  content: ResumeContent,
  path: string,
): { content: ResumeContent; removed?: RemovedEntry } {
  const keys = segments(path);
  const index = Number(keys.pop());
  const list = at(content, keys);
  if (entryPath(`${path}.`) !== path || !Array.isArray(list) || list[index] === undefined) return { content };
  const rest = list.filter((_, i) => i !== index);
  return {
    content: writeField(content, keys.join("."), rest as string[]),
    removed: { path, entry: list[index] },
  };
}

/** Puts a removed entry back where it was, leaving every edit made since. */
export function restoreEntry(content: ResumeContent, { path, entry }: RemovedEntry): ResumeContent {
  const keys = segments(path);
  const index = Number(keys.pop());
  const list = at(content, keys);
  if (!Array.isArray(list)) return content;
  return writeField(content, keys.join("."), [...list.slice(0, index), entry, ...list.slice(index)] as string[]);
}

/**
 * editField, and then the entry itself when the edit took the last of its
 * text: what was left printed as a stray mark and a gap, or as dates alone.
 * `removed` is the entry as it was before the edit.
 */
export function editEntryField(
  content: ResumeContent,
  path: string,
  value: string | string[],
): { content: ResumeContent; removed?: RemovedEntry } {
  const edited = editField(content, path, value);
  let entry = entryPath(path);
  if (!entry || edited === content || typeof value !== "string" || !isBlankText(value)) return { content: edited };
  // A project inside a job: the project, then the job if that was all it had.
  let gone: string | undefined;
  let next = edited;
  while (entry && at(next, segments(entry)) !== undefined && !entryPrints(at(next, segments(entry)))) {
    gone = entry;
    next = removeEntry(next, entry).content;
    entry = entryPath(entry);
  }
  return gone ? { content: next, removed: { path: gone, entry: at(content, segments(gone)) } } : { content: edited };
}

/**
 * An edit made on the résumé itself. Emptying a point (or any item of a
 * list, such as an award or a language) removes it: kept as an empty string
 * it still printed its bullet and its space. Any other field emptied is "".
 */
export function editField(content: ResumeContent, path: string, value: string | string[]): ResumeContent {
  if (typeof value !== "string" || !isBlankText(value)) return writeField(content, path, value);
  const keys = segments(path);
  // A language is its name and level; with no name there's nothing to print.
  if (keys[0] === "languages" && keys[2] === "name") keys.pop();
  const index = Number(keys.pop());
  let list: unknown = content;
  for (const key of keys) list = get(list, key);
  if (!Array.isArray(list) || !Number.isInteger(index) || list[index] === undefined) return writeField(content, path, "");
  const rest = list.filter((_, i) => i !== index);
  return writeField(content, keys.join("."), rest as string[]);
}

export function writeField(
  content: ResumeContent,
  path: string,
  value: string | string[],
  /** Allow the final key to be new, on an object that already exists — for
   *  optional fields such as a link's display text, which has no key until
   *  it is first set. Never creates a parent, and never an array slot. */
  { createLeaf = false }: { createLeaf?: boolean } = {},
): ResumeContent {
  const keys = segments(path);
  if (keys.length === 0) return content;

  // Probe the whole path before copying anything, so a stale attribute costs
  // nothing and returns the original object identity.
  let probe: unknown = content;
  for (const key of keys.slice(0, -1)) {
    probe = get(probe, key);
    if (probe === undefined || probe === null) return content;
  }
  const last = keys[keys.length - 1];
  const canCreate = createLeaf && typeof probe === "object" && !Array.isArray(probe);
  if (get(probe, last) === undefined && !canCreate) return content;

  const clone = (node: Node): Node => (Array.isArray(node) ? [...node] : { ...node });

  const root = clone(content as unknown as Node);
  let cursor: Node = root;
  for (const key of keys.slice(0, -1)) {
    const next = clone(get(cursor, key) as Node);
    (cursor as Record<string, unknown>)[key] = next;
    cursor = next;
  }
  (cursor as Record<string, unknown>)[last] = value;
  return root as unknown as ResumeContent;
}
