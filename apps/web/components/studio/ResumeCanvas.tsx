"use client";
import { useEffect, useRef, useState } from "react";
import { sanitizeInline } from "@/lib/rich-text";
import { pageGeometry, pageStarts, type FlowBlock } from "@/lib/page-geometry";
import { scopeBodyToHost } from "@/lib/shadow-document";
import { UNDO_MS, entryPath } from "@/lib/field-path";
import { ensureResumeFonts } from "@/lib/resume-fonts";
import { hideLineEndSeparators } from "@/lib/contact-separators";
import { ROLE_ADD, ROLE_CHECK, ROLE_CHECK_SHORT, ROLE_KEEP, ROLE_MISSING, ROLE_PATH } from "@/lib/role-check";

/**
 * Editing affordance, injected into the shadow root rather than written into
 * the templates: it is a property of *editing* the document, not of the
 * document, so it must never reach the PDF.
 *
 * Only background and box-shadow change — a border or padding would reflow
 * the page and make the résumé shift under the cursor.
 */
const PAGE_BREAK_CSS = `
[data-page-break] {
  position: absolute;
  left: 0;
  right: 0;
  height: 0;
  border-top: 1px dashed rgba(154, 90, 30, 0.55);
  pointer-events: none;
  font: 600 9pt -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  color: #9a5a1e;
}
[data-page-break] > span {
  /* In the left margin gutter, centred on the rule. Anywhere inside the text
     column it would sit on top of the résumé's own words. */
  position: absolute;
  left: 0;
  transform: translateY(-50%);
  min-width: 18px;
  text-align: center;
  background: #f6e3cf;
  border-radius: 999px;
  padding: 1px 6px;
}
`;

/** The innermost blocks of the document, in order, with what the PDF's
 *  page breaks respect about each: whether it may be split, and whether it
 *  must stay with the block after it. Read from the computed style, so a
 *  template's own break rules count as much as the shared ones. */
const BLOCK_SELECTOR = "h1,h2,h3,h4,p,li,div,tr";
function flowBlocks(root: ShadowRoot, originTop: number, scale: number): FlowBlock[] {
  const blocks: FlowBlock[] = [];
  for (const el of Array.from(root.querySelectorAll<HTMLElement>(BLOCK_SELECTOR))) {
    if (el.closest("[data-page-break]") || el.querySelector(BLOCK_SELECTOR)) continue;
    const rect = el.getBoundingClientRect();
    if (rect.height <= 0) continue;
    const cs = getComputedStyle(el);
    const keepWithNext = cs.breakAfter === "avoid" || cs.pageBreakAfter === "avoid";
    blocks.push({
      top: (rect.top - originTop) / scale,
      bottom: (rect.bottom - originTop) / scale,
      atomic: keepWithNext || cs.breakInside === "avoid" || cs.pageBreakInside === "avoid",
      keepWithNext,
    });
  }
  return blocks;
}

// overflow-wrap: the browser's own style for editable text is "break-word",
// which overrides the template's "anywhere" and lets a list's table grow to a
// long word, pushing every point of the list past the margin.
const AFFORDANCE_CSS = `
[data-field] {
  overflow-wrap: anywhere;
  cursor: text;
  border-radius: 3px;
  transition: background-color 120ms ease, box-shadow 120ms ease;
}
[data-field]:hover {
  background-color: rgba(59, 91, 219, 0.07);
  box-shadow: 0 0 0 3px rgba(59, 91, 219, 0.07);
}
[data-field]:focus {
  outline: none;
  background-color: rgba(59, 91, 219, 0.11);
  box-shadow: 0 0 0 3px rgba(59, 91, 219, 0.11), inset 0 0 0 1px rgba(59, 91, 219, 0.4);
}
[data-field="contact.name"], [data-field="contact.email"], [data-field="contact.phone"] { cursor: default; }
[data-field="contact.name"]:hover, [data-field="contact.email"]:hover, [data-field="contact.phone"]:hover {
  background-color: transparent;
  box-shadow: none;
}
[data-link] {
  cursor: pointer;
  border-radius: 3px;
  transition: background-color 120ms ease, box-shadow 120ms ease;
}
[data-link]:hover,
[data-link]:focus-visible {
  outline: none;
  background-color: rgba(59, 91, 219, 0.11);
  box-shadow: 0 0 0 3px rgba(59, 91, 219, 0.11);
}
[data-studio-add-links] {
  position: relative;
  display: inline-block;
  width: 0;
  height: 1em;
  vertical-align: baseline;
}
/* A small solid toolbar above the project's line, starting where the line
   starts — never on the line itself, where it used to sit over the
   "· GitHub" after the name and take the click meant for it. Opaque, so
   whatever it covers above is hidden cleanly rather than showing through.
   The ::after bridges the gap down to the line, and hiding waits a moment,
   so the pointer can travel up onto it. */
[data-studio-add-links] > span {
  position: absolute;
  left: -4px;
  bottom: calc(100% + 4px);
  z-index: 1;
  display: flex;
  gap: 4px;
  padding: 3px;
  background: #fff;
  border-radius: 999px;
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.16), 0 0 0 1px rgba(15, 23, 42, 0.06);
  white-space: nowrap;
  opacity: 0;
  visibility: hidden;
  transition: opacity 120ms ease 150ms, visibility 0s linear 270ms;
}
[data-studio-add-links] > span::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  top: 100%;
  height: 6px;
}
:hover > [data-studio-add-links] > span,
:focus-within > [data-studio-add-links] > span {
  opacity: 1;
  visibility: visible;
  transition-delay: 0s;
}
[data-studio-add-links] button {
  font: 600 10.5px/1.4 system-ui, sans-serif;
  color: rgb(59, 91, 219);
  background: #fff;
  border: 1px dashed rgba(59, 91, 219, 0.55);
  border-radius: 999px;
  padding: 1px 8px;
  cursor: pointer;
}
[data-studio-add-links] button:hover,
[data-studio-add-links] button:focus-visible {
  outline: none;
  background: rgba(59, 91, 219, 0.1);
  border-style: solid;
}
/* In the page's right margin, level with the entry's first line: above the
   line it covered the entry before, and took the tap meant for it. */
[data-studio-remove] {
  position: absolute;
  right: 8px;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  color: rgb(186, 26, 26);
  background: #fff;
  border: 1px solid rgba(186, 26, 26, 0.4);
  border-radius: 999px;
  cursor: pointer;
  transform: translateY(-50%);
  opacity: 0;
  visibility: hidden;
  transition: opacity 120ms ease;
}
[data-studio-remove][data-on], [data-studio-remove]:focus-visible { opacity: 1; visibility: visible; }
[data-studio-remove]:hover, [data-studio-remove]:focus-visible { outline: none; background: rgb(255, 237, 234); }
[data-studio-remove] svg { width: 15px; height: 15px; }
/* The note on the bin: to its left, over the page, so it never runs off the
   sheet's right edge; it takes no clicks meant for the text beneath. */
[data-studio-remove] > [role="tooltip"] {
  position: absolute;
  right: calc(100% + 8px);
  top: 50%;
  transform: translateY(-50%);
  display: none;
  flex-direction: column;
  gap: 2px;
  width: max-content;
  max-width: 340px;
  padding: 6px 10px;
  font: 400 12px/1.4 Inter, system-ui, sans-serif;
  text-align: left;
  color: #fff;
  background: rgb(33, 37, 41);
  border-radius: 6px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.18);
  pointer-events: none;
}
[data-studio-remove]:focus-visible > [role="tooltip"] { display: flex; }
@media (hover: hover) {
  [data-studio-remove]:hover > [role="tooltip"] { display: flex; }
}
/* "Choose points" (level with an entry's first line) and "Replace" (level
   with a point): outside the page, in the gutter to its right, so they never
   cover the résumé. Shown only where that gutter has room; elsewhere the
   toolbar above the page carries them. */
[data-studio-gutter] {
  position: absolute;
  left: calc(100% + 14px);
  z-index: 2;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 12px 0 10px;
  font: 600 12.5px/1 Inter, system-ui, sans-serif;
  letter-spacing: 0.005em;
  white-space: nowrap;
  color: #1b3a8f;
  background: #fff;
  border: 1px solid #cccfd8;
  border-radius: 999px;
  box-shadow: 0 1px 2px rgba(23, 24, 29, 0.06), 0 4px 12px rgba(23, 24, 29, 0.06);
  cursor: pointer;
  transform: translate(-4px, -50%);
  opacity: 0;
  visibility: hidden;
  transition: opacity 140ms ease, transform 140ms ease, background-color 120ms ease, border-color 120ms ease;
}
[data-studio-gutter] svg { width: 15px; height: 15px; flex: none; }
[data-studio-gutter][data-on] { opacity: 1; visibility: visible; transform: translate(0, -50%); }
[data-studio-gutter]:hover { background: #dde4ff; border-color: #a8bbf0; }
[data-studio-gutter]:focus-visible { outline: 2px solid #1b3a8f; outline-offset: 2px; }
/* A thin tie from the page edge to the pill, so it reads as this line's. */
[data-studio-gutter]::before {
  content: "";
  position: absolute;
  right: 100%;
  top: 50%;
  width: 14px;
  border-top: 1px dashed #a8bbf0;
}
/* A phone shows the sheet at about half size. */
@media (pointer: coarse) {
  [data-studio-remove] { right: 2px; width: 44px; height: 44px; }
  [data-studio-remove] svg { width: 24px; height: 24px; }
  [data-studio-remove]::after { content: ""; position: absolute; inset: -20px 0; }
}
/* A job with no role: a warning where the role prints, never in the PDF. On
   the field itself, so a click puts the caret where the role goes. */
[data-studio-role-missing]:empty::before {
  content: attr(data-studio-role-missing);
  font: 600 10.5px/1.4 system-ui, sans-serif;
  color: rgb(186, 26, 26);
  background: rgb(255, 237, 234);
  border: 1px dashed rgba(186, 26, 26, 0.55);
  border-radius: 999px;
  padding: 1px 8px;
  margin-right: 6px;
  white-space: nowrap;
}
[data-studio-role-missing]:empty:focus::before { opacity: 0.5; }
/* A role read from the job's points: marked, no reflow (background and
   shadow only), with the check above the line on hover or focus. */
[data-studio-role-check] {
  background-color: rgba(217, 119, 6, 0.12);
  box-shadow: inset 0 -2px 0 rgba(217, 119, 6, 0.75);
}
[data-studio-role-bar] {
  position: relative;
  display: inline-block;
  width: 0;
  height: 1em;
  vertical-align: baseline;
}
[data-studio-role-bar] > span {
  position: absolute;
  left: -4px;
  bottom: calc(100% + 4px);
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 3px 3px 3px 10px;
  font: 600 10.5px/1.4 system-ui, sans-serif;
  color: rgb(146, 64, 14);
  background: rgb(255, 247, 237);
  border-radius: 999px;
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.16), 0 0 0 1px rgba(217, 119, 6, 0.35);
  white-space: nowrap;
  opacity: 0;
  visibility: hidden;
  transition: opacity 120ms ease 150ms, visibility 0s linear 270ms;
}
[data-studio-role-bar] > span::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  top: 100%;
  height: 6px;
}
:hover > [data-studio-role-bar] > span,
:focus-within > [data-studio-role-bar] > span {
  opacity: 1;
  visibility: visible;
  transition-delay: 0s;
}
[data-studio-role-bar] button {
  font: inherit;
  color: rgb(146, 64, 14);
  background: #fff;
  border: 1px solid rgba(217, 119, 6, 0.55);
  border-radius: 999px;
  padding: 1px 8px;
  cursor: pointer;
}
[data-studio-role-bar] button:hover,
[data-studio-role-bar] button:focus-visible {
  outline: none;
  background: rgba(217, 119, 6, 0.14);
}
@media (prefers-reduced-motion: reduce) {
  [data-field], [data-link], [data-studio-add-links] > span, [data-studio-remove], [data-studio-gutter], [data-studio-role-bar] > span { transition: none; }
}
`;

/** Phosphor's Trash, drawn here: the canvas is plain DOM, not React. */
const TRASH_PATH =
  "M216,48H176V40a24,24,0,0,0-24-24H104A24,24,0,0,0,80,40v8H40a8,8,0,0,0,0,16h8V208a16,16,0,0,0,16,16H192a16,16,0,0,0,16-16V64h8a8,8,0,0,0,0-16ZM96,40a8,8,0,0,1,8-8h48a8,8,0,0,1,8,8v8H96Zm96,168H64V64H192ZM112,104v64a8,8,0,0,1-16,0V104a8,8,0,0,1,16,0Zm48,0v64a8,8,0,0,1-16,0V104a8,8,0,0,1,16,0Z";

/** Phosphor's ListChecks and ArrowsLeftRight, for the gutter buttons. */
const CHOOSE_PATH =
  "M224,128a8,8,0,0,1-8,8H128a8,8,0,0,1,0-16h88A8,8,0,0,1,224,128ZM128,72h88a8,8,0,0,0,0-16H128a8,8,0,0,0,0,16Zm88,112H128a8,8,0,0,0,0,16h88a8,8,0,0,0,0-16ZM82.34,42.34,56,68.69,45.66,58.34A8,8,0,0,0,34.34,69.66l16,16a8,8,0,0,0,11.32,0l32-32A8,8,0,0,0,82.34,42.34Zm0,64L56,132.69,45.66,122.34a8,8,0,0,0-11.32,11.32l16,16a8,8,0,0,0,11.32,0l32-32a8,8,0,0,0-11.32-11.32Zm0,64L56,196.69,45.66,186.34a8,8,0,0,0-11.32,11.32l16,16a8,8,0,0,0,11.32,0l32-32a8,8,0,0,0-11.32-11.32Z";
const REPLACE_PATH =
  "M213.66,181.66l-32,32a8,8,0,0,1-11.32-11.32L188.69,184H48a8,8,0,0,1,0-16H188.69l-18.35-18.34a8,8,0,0,1,11.32-11.32l32,32A8,8,0,0,1,213.66,181.66Zm-139.32-64a8,8,0,0,0,11.32-11.32L67.31,88H208a8,8,0,0,0,0-16H67.31L85.66,53.66A8,8,0,0,0,74.34,42.34l-32,32a8,8,0,0,0,0,11.32Z";

function pathIcon(d: string): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 256 256");
  svg.setAttribute("fill", "currentColor");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", d);
  svg.appendChild(path);
  return svg;
}

/** A gutter button: icon, then its label. */
function gutterButton(d: string, label: string): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.setAttribute("data-studio-gutter", "");
  button.appendChild(pathIcon(d));
  const text = document.createElement("span");
  text.textContent = label;
  button.appendChild(text);
  return button;
}

/** Room, in screen pixels, between the page's right edge and the end of
 *  the area it sits in: where the gutter buttons go. 0 when the page is
 *  scaled to fit (a phone), which leaves none. */
function gutterRoom(host: HTMLElement): number {
  const area = host.parentElement?.parentElement;
  if (!area) return 0;
  const box = area.getBoundingClientRect();
  const innerRight = box.left + area.clientLeft + area.clientWidth;
  return Math.max(0, innerRight - host.getBoundingClientRect().right);
}

/** What a gutter button needs: its own width, the tie, a margin. */
const GUTTER_CHOOSE = 150;
const GUTTER_REPLACE = 118;

function trashIcon(): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 256 256");
  svg.setAttribute("fill", "currentColor");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", TRASH_PATH);
  svg.appendChild(path);
  return svg;
}

/** What the bin takes off, by the list its entry sits in. */
const ENTRY_KIND: Record<string, string> = { experience: "job", projects: "project", education: "education entry" };

/** The note on the bin: what it removes, how to get it back, and, where the
 *  entry holds points, that a point goes by clearing its text. */
export function removeHint(entry: string): string[] {
  const kind = ENTRY_KIND[entry.split(".").at(-2) ?? ""] ?? "entry";
  const lines = [
    `Removes this ${kind} with everything in it.`,
    `Undo appears at the top of the page for ${UNDO_MS / 1000} seconds.`,
  ];
  if (kind === "job" || kind === "project") lines.push("To remove a single point, clear its text.");
  return lines;
}

/** How long the button stays once the pointer is in no entry: long enough to
 *  cross the gap to it. */
const REMOVE_LINGER_MS = 600;

/** The links a project can carry, in the order the templates show them. A
 *  missing one has nothing in the document to click, so the canvas offers
 *  to add it beside the project's name. */
const PROJECT_LINKS = [
  { key: "link", label: "Link" },
  { key: "live_link", label: "Live link" },
] as const;

/** A point of a job, a job's project or a project. */
const POINT_FIELD = /^(experience|projects)\.\d+(\.projects\.\d+)?\.bullets\.\d+$/;

/** A role's or project's start or end date in the document. */
const DATE_FIELD = /^(experience|projects)\.\d+(\.projects\.\d+)?\.(start|end)$/;

/** The account's details on every résumé (apps/api services/account_contact):
 * printed from the account, never typed over on the page. */
export const ACCOUNT_FIELD = /^contact\.(name|email|phone)$/;

export interface CaretAt {
  /** "experience.0", "experience.0.projects.1" or "projects.2". */
  entry: string;
  /** "experience.0.bullets.2" when the caret is in a point. */
  point?: string;
}

export interface DateTarget {
  /** "experience.0.start" */
  path: string;
  /** The date as the document shows it ("Present" for an open end). */
  value: string;
}

/** A link in the document the user asked to edit; its URL lives at `path`
 *  in the résumé. The PDF always prints the address itself (a parser keeps
 *  the visible text, not the link under it), so there is no display text. */
export interface LinkTarget {
  path: string;
  url: string;
  /** Where the link is on screen, to anchor the editor to it. */
  rect: { top: number; bottom: number; left: number };
}

/**
 * `plaintext-only` keeps pasted rich text from injecting markup into the
 * document. It is invalid in browsers that lack it — and an invalid value
 * makes the element *not* editable — so it is feature-detected rather than
 * assumed. jsdom has no contentEditable property at all, which is exactly the
 * unsupported case, so tests exercise the fallback.
 */
function editableValue(): string {
  if (typeof document === "undefined") return "true";
  const probe = document.createElement("div");
  probe.setAttribute("contenteditable", "plaintext-only");
  return probe.contentEditable === "plaintext-only" ? "plaintext-only" : "true";
}

/**
 * The résumé document, rendered from the server's own template output.
 *
 * Mounted in a shadow root deliberately: the document carries its own
 * <style> block including @page rules, which would otherwise leak out and
 * restyle the surrounding app.
 *
 * The HTML is our template output with every user-supplied value already
 * escaped server-side (see pdf.py's _highlight_keywords / _email_link /
 * _url_link), so this is not an injection sink — but it must only ever be
 * given markup the server rendered, never anything a caller supplied.
 *
 * Edits are reported on blur or Enter rather than per keystroke: the page
 * re-renders the document when content changes, and doing that mid-keystroke
 * would yank the caret out from under the user.
 */
export function ResumeCanvas({
  html,
  editable,
  onEdit,
  pageCount: pages,
  onPageCount,
  onEditLink,
  onEditDate,
  onRemoveEntry,
  onChoosePoints,
  onReplacePoint,
  onCaret,
  roleChecks,
  onKeepRole,
}: {
  html: string;
  editable: boolean;
  onEdit: (path: string, value: string | string[]) => void;
  /** A link was chosen for editing. Links are not typed into in place: the
   *  text shown and the address it opens are two values, so they get an
   *  editor of their own. */
  onEditLink?: (link: LinkTarget) => void;
  /** A role's or project's start or end date was chosen for editing. Dates
   *  are picked, not typed, so they keep the one form durations and the
   *  templates read (lib/month-year). */
  onEditDate?: (date: DateTarget) => void;
  /** Remove was chosen on a job, a project or a degree: its path in the
   *  résumé ("education.1"). */
  onRemoveEntry?: (path: string) => void;
  /** "Choose points" was chosen on a job or a project: its path
   *  ("experience.0", "experience.0.projects.1", "projects.2"). */
  onChoosePoints?: (path: string) => void;
  /** "Replace" was chosen on a point: its path ("experience.0.bullets.2"). */
  onReplacePoint?: (path: string) => void;
  /** Where the caret is, when it is in a job or a project: the entry, and
   *  the point if it is in one. Null when it leaves. Where the page leaves
   *  no gutter for Replace and Choose points, the toolbar offers them from
   *  this. */
  onCaret?: (at: CaretAt | null) => void;
  /** Roles read from a job's points on upload ("experience.1.title"), shown
   *  as a check while editing (lib/role-check). */
  roleChecks?: string[];
  /** "Looks right" was chosen on a role to check. */
  onKeepRole?: (path: string) => void;
  /** Pages to mark boundaries for. Measured here when not supplied. */
  pageCount?: number;
  /** How many pages the document currently takes, reported as it changes. */
  onPageCount?: (pages: number) => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<ShadowRoot | null>(null);
  // How far the sheet is scaled down to fit a narrow screen; 1 = actual size.
  const scaleRef = useRef(1);
  // Where pages 2, 3… start, measured (pageStarts); empty until laid out.
  const [starts, setStarts] = useState<number[]>([]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    // The fonts the PDF embeds, declared on the document: a shadow root
    // does not load @font-face rules of its own.
    ensureResumeFonts();
    if (!rootRef.current) {
      rootRef.current = host.shadowRoot ?? host.attachShadow({ mode: "open" });
    }
    // Retargeted at :host first — a shadow root has no <body>, so the
    // template's body rule would select nothing and its font, size,
    // line-height and colour would all be missing from the preview.
    rootRef.current.innerHTML = scopeBodyToHost(html);

    // On the host, not inside the shadow root: injecting a full document as
    // innerHTML makes the parser drop <html>/<head>/<body>, so a `body` rule
    // would have nothing to match. The width matters as much as the padding —
    // laid out any wider or narrower, the document's line breaks stop being
    // the ones the PDF will have. So the page is never narrowed to fit a
    // phone: it keeps its width and the whole sheet is scaled down instead.
    const geometry = pageGeometry(html);
    host.style.width = `${geometry.width}px`;
    host.style.padding = `${geometry.margin}px`;
    host.style.boxSizing = "border-box";
    host.style.position = "relative";
    host.style.transformOrigin = "top left";
  }, [html]);

  // Scale the sheet to the space it has, like a page on a laptop seen from
  // further away — the same lines, breaks and page count as the PDF, where
  // reflowing it to a phone's width rewrapped every line (and miscounted
  // the pages). Pinch to read closer.
  useEffect(() => {
    const frame = frameRef.current;
    const host = hostRef.current;
    if (!frame || !host) return;
    const { width } = pageGeometry(html);
    const fit = () => {
      const parent = frame.parentElement;
      let available = 0;
      if (parent) {
        const cs = getComputedStyle(parent);
        available = parent.clientWidth - parseFloat(cs.paddingLeft || "0") - parseFloat(cs.paddingRight || "0");
      }
      const scale = available > 0 ? Math.min(1, available / width) : 1;
      scaleRef.current = scale;
      host.style.transform = scale < 1 ? `scale(${scale})` : "";
      frame.style.width = `${width * scale}px`;
      frame.style.height = scale < 1 ? `${host.offsetHeight * scale}px` : "";
    };
    fit();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(fit);
    if (frame.parentElement) observer.observe(frame.parentElement);
    observer.observe(host);
    return () => observer.disconnect();
  }, [html]);

  // A wrapped contact line keeps no separator at a line's end — the same
  // rule the PDF applies (lib/contact-separators). Again once the résumé
  // fonts arrive, since a fallback font wraps the line differently.
  useEffect(() => {
    const root = rootRef.current;
    const host = hostRef.current;
    if (!root || !host) return;
    let live = true;
    const run = () => {
      if (live) hideLineEndSeparators(root);
    };
    run();
    document.fonts?.ready.then(run).catch(() => {});
    if (typeof ResizeObserver === "undefined") return () => { live = false; };
    const observer = new ResizeObserver(run);
    observer.observe(host);
    return () => {
      live = false;
      observer.disconnect();
    };
  }, [html]);

  // Measure after layout, and again whenever the document reflows — a wider
  // window rewraps the text and can drop a page.
  useEffect(() => {
    const host = hostRef.current;
    const root = rootRef.current;
    if (!host || !root) return;
    const { contentHeight } = pageGeometry(html);
    const measure = () => {
      // The boundary markers are children too, and they are positioned from
      // the count this measurement produces — so including them makes the
      // measurement depend on its own last output. It does not stick (a
      // marker sits exactly on a page boundary, so it reads as one page
      // fewer), but a document trimmed from three pages to one would report
      // two before settling. Measure the document, not the annotations.
      const flowed = Array.from(root.children)
        .filter((n) => n.tagName !== "STYLE" && !n.hasAttribute("data-page-break"))
        .reduce((bottom, n) => Math.max(bottom, n.getBoundingClientRect().bottom), 0);
      // Screen positions are scaled with the sheet; the page maths is not.
      const scale = scaleRef.current;
      const top = host.getBoundingClientRect().top + pageGeometry(html).margin * scale;
      // Where the PDF's pages start: a heading moved over with its first
      // point starts the next page higher up, and can add a page.
      const next = pageStarts(flowBlocks(root, top, scale), Math.max(0, flowed - top) / scale, contentHeight);
      setStarts((prev) =>
        prev.length === next.length && prev.every((v, i) => Math.abs(v - next[i]) < 0.5) ? prev : next,
      );
      onPageCount?.(next.length + 1);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    return () => observer.disconnect();
  }, [html, onPageCount]);

  // Boundary markers, overlaid rather than inserted: put in the flow they
  // would shift the very content whose position they report.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    for (const stale of Array.from(root.querySelectorAll("[data-page-break]"))) stale.remove();
    if (!pages || pages < 2) return;

    const { margin, contentHeight } = pageGeometry(html);
    const style = document.createElement("style");
    style.setAttribute("data-page-break-style", "");
    style.textContent = PAGE_BREAK_CSS;
    root.appendChild(style);

    for (let page = 2; page <= pages; page += 1) {
      const mark = document.createElement("div");
      mark.setAttribute("data-page-break", String(page));
      mark.setAttribute("aria-hidden", "true");
      // Measured where the layout allows, so the line sits above a heading
      // the PDF moves to the next page, not between it and its first point.
      mark.style.top = `${margin + (starts[page - 2] ?? contentHeight * (page - 1))}px`;
      const label = document.createElement("span");
      // The number alone: the gutter is only as wide as the page margin, and
      // the meter above the sheet is what explains what the rule means.
      label.textContent = String(page);
      label.title = `Page ${page} starts here`;
      mark.appendChild(label);
      root.appendChild(mark);
    }
    return () => {
      style.remove();
      for (const mark of Array.from(root.querySelectorAll("[data-page-break]"))) mark.remove();
    };
  }, [html, pages, starts]);

  // Joined, so a new array with the same roles doesn't rebuild the canvas.
  const checkKey = (roleChecks ?? []).join("|");

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const cleanups: Array<() => void> = [];

    // Every job's role, warned about while empty and marked while it is
    // still to check. A template that prints no role line for an empty role
    // (Standard) gets a field put in front of the job's company, so the
    // warning has a place and the role can be typed there.
    if (editable) {
      const checks = new Set(checkKey ? checkKey.split("|") : []);
      const jobs = new Set<string>();
      for (const node of Array.from(root.querySelectorAll<HTMLElement>("[data-field^='experience.']"))) {
        const job = /^experience\.\d+/.exec(node.dataset.field ?? "")?.[0];
        if (job) jobs.add(job);
      }
      for (const job of jobs) {
        const path = `${job}.title`;
        let role = root.querySelector<HTMLElement>(`[data-field="${path}"]`);
        if (!role) {
          const company = root.querySelector<HTMLElement>(`[data-field="${job}.company"]`);
          if (!company) continue;
          role = document.createElement("span");
          role.setAttribute("data-field", path);
          company.before(role);
          const added = role;
          cleanups.push(() => added.remove());
        }
        if (!role.textContent?.trim()) {
          role.textContent = "";
          role.setAttribute("data-studio-role-missing", ROLE_ADD);
          role.setAttribute("aria-label", ROLE_MISSING);
          const missing = role;
          cleanups.push(() => {
            missing.removeAttribute("data-studio-role-missing");
            missing.removeAttribute("aria-label");
          });
          continue;
        }
        if (!checks.has(path) || !ROLE_PATH.test(path)) continue;
        role.setAttribute("data-studio-role-check", "");
        role.setAttribute("title", ROLE_CHECK);
        const bar = document.createElement("span");
        bar.setAttribute("data-studio-role-bar", "");
        const inner = document.createElement("span");
        inner.appendChild(document.createTextNode(ROLE_CHECK_SHORT));
        bar.appendChild(inner);
        if (onKeepRole) {
          const keep = document.createElement("button");
          keep.type = "button";
          keep.textContent = ROLE_KEEP;
          keep.setAttribute("aria-label", `${ROLE_KEEP}: keep the role ${role.textContent.trim()}`);
          keep.addEventListener("mousedown", (event) => event.preventDefault());
          keep.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            onKeepRole(path);
          });
          inner.appendChild(keep);
        }
        role.before(bar);
        const checked = role;
        cleanups.push(() => {
          bar.remove();
          checked.removeAttribute("data-studio-role-check");
          checked.removeAttribute("title");
        });
      }
    }

    const nodes = Array.from(root.querySelectorAll<HTMLElement>("[data-field]"));

    if (editable) {
      // Appended after the effect above has replaced innerHTML, so it survives
      // every re-render of the document.
      const style = document.createElement("style");
      style.setAttribute("data-studio-affordance", "");
      style.textContent = AFFORDANCE_CSS;
      root.appendChild(style);
      cleanups.push(() => style.remove());
    }

    for (const link of Array.from(root.querySelectorAll<HTMLElement>("[data-link]"))) {
      if (!editable || !onEditLink) {
        link.removeAttribute("tabindex");
        link.removeAttribute("role");
        continue;
      }
      link.setAttribute("tabindex", "0");
      link.setAttribute("role", "button");
      link.setAttribute("aria-label", `Edit link: ${link.textContent ?? ""}`);
      const open = (event: Event) => {
        // An <a> in the canvas would otherwise navigate the whole app away.
        event.preventDefault();
        event.stopPropagation();
        const r = link.getBoundingClientRect();
        onEditLink({
          path: link.dataset.link ?? "",
          url: link.dataset.linkUrl ?? "",
          rect: { top: r.top, bottom: r.bottom, left: r.left },
        });
      };
      const onKey = (event: KeyboardEvent) => {
        if (event.key === "Enter" || event.key === " ") open(event);
      };
      link.addEventListener("click", open);
      link.addEventListener("keydown", onKey);
      cleanups.push(() => {
        link.removeEventListener("click", open);
        link.removeEventListener("keydown", onKey);
      });
    }

    // Floated above the project's line, never in its flow, so offering a
    // link moves no line and costs no page. The export renders on the server
    // and never sees these.
    if (editable && onEditLink) {
      for (const name of Array.from(root.querySelectorAll<HTMLElement>("[data-field$='.name']"))) {
        const index = /^projects\.(\d+)\.name$/.exec(name.dataset.field ?? "")?.[1];
        if (index === undefined) continue;
        const missing = PROJECT_LINKS.filter(
          ({ key }) => !root.querySelector(`[data-link="projects.${index}.${key}"]`),
        );
        if (missing.length === 0) continue;

        const anchor = document.createElement("span");
        anchor.setAttribute("data-studio-add-links", "");
        const bar = document.createElement("span");
        anchor.appendChild(bar);
        for (const { key, label } of missing) {
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = `+ ${label}`;
          button.setAttribute("aria-label", `Add ${label.toLowerCase()} to ${name.textContent ?? "project"}`);
          button.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            const r = button.getBoundingClientRect();
            onEditLink({
              path: `projects.${index}.${key}`,
              url: "",
              rect: { top: r.top, bottom: r.bottom, left: r.left },
            });
          });
          bar.appendChild(button);
        }
        // Before the name, so the bar (floated above the line) starts where
        // the line starts and can never run off the page's left edge.
        name.before(anchor);
        cleanups.push(() => anchor.remove());
      }
    }

    // The entry being removed. Typing left in it must not be saved once it is
    // gone: its path then belongs to the entry that followed it.
    let removing: string | undefined;
    if (editable && onRemoveEntry) {
      const entries = new Map<string, HTMLElement[]>();
      for (const node of nodes) {
        const entry = entryPath(node.dataset.field ?? "");
        if (entry) entries.set(entry, [...(entries.get(entry) ?? []), node]);
      }
      const buttons = new Map<string, HTMLButtonElement>();
      for (const [entry, own] of entries) {
        const named = own.find((n) => n.textContent?.trim()) ?? own[0];
        const button = document.createElement("button");
        button.type = "button";
        button.setAttribute("data-studio-remove", entry);
        button.setAttribute("aria-label", `Remove ${named.textContent?.trim() || "entry"}`);
        button.appendChild(trashIcon());
        // A note beside the bin on hover; read out as the button's description.
        const hint = document.createElement("span");
        hint.id = `studio-remove-hint-${entry}`;
        hint.setAttribute("role", "tooltip");
        for (const line of removeHint(entry)) {
          const row = document.createElement("span");
          row.textContent = line;
          hint.appendChild(row);
        }
        button.appendChild(hint);
        button.setAttribute("aria-describedby", hint.id);
        // Keeps the caret where it is, so pressing Remove isn't first an edit
        // that reloads the page from under the click.
        button.addEventListener("mousedown", (event) => {
          const caret = (root.activeElement as HTMLElement | null)?.dataset?.field;
          if (caret?.startsWith(`${entry}.`)) event.preventDefault();
        });
        button.addEventListener("click", (event) => {
          event.preventDefault();
          removing = entry;
          onRemoveEntry(entry);
        });
        root.appendChild(button);
        buttons.set(entry, button);
        cleanups.push(() => button.remove());

      }

      // Shown for the entry the pointer or the caret is in. An entry is
      // several lines with no element around them, so its fields tell it.
      const host = hostRef.current;
      let shown: HTMLButtonElement | undefined;
      let hiding: ReturnType<typeof setTimeout> | undefined;
      const show = (entry: string | undefined) => {
        clearTimeout(hiding);
        const button = entry ? buttons.get(entry) : undefined;
        if (shown !== button) shown?.removeAttribute("data-on");
        shown = button;
        if (!button || !host) return;
        // Placed as it is shown: typing above may have moved the line.
        const named = (entries.get(entry!) ?? []).find((n) => n.textContent?.trim());
        const line = named?.getClientRects()[0];
        const sheet = host.getBoundingClientRect();
        const scale = host.offsetWidth ? sheet.width / host.offsetWidth : 1;
        if (line) button.style.top = `${(line.top - sheet.top + Math.min(line.height, 20 * scale) / 2) / (scale || 1)}px`;
        button.setAttribute("data-on", "");
      };
      const entryAt = (target: EventTarget | null): string | undefined => {
        if (!(target instanceof Element)) return undefined;
        const button = target.closest("[data-studio-remove]");
        if (button) return button.getAttribute("data-studio-remove") ?? undefined;
        const field = target.closest<HTMLElement>("[data-field]");
        if (field) return entryPath(field.dataset.field ?? "");
        // A line between fields is its entry's; a whole section is no one's.
        const within = new Set(
          Array.from(target.querySelectorAll<HTMLElement>("[data-field]"), (n) => entryPath(n.dataset.field ?? "")),
        );
        return within.size === 1 ? [...within][0] : undefined;
      };
      const hideSoon = () => {
        clearTimeout(hiding);
        hiding = setTimeout(() => show(undefined), REMOVE_LINGER_MS);
      };
      const onOver = (event: Event) => {
        const entry = entryAt(event.target);
        if (entry) show(entry);
        else hideSoon();
      };
      root.addEventListener("pointerover", onOver);
      root.addEventListener("focusin", onOver);
      host?.addEventListener("pointerleave", hideSoon);
      cleanups.push(() => {
        clearTimeout(hiding);
        root.removeEventListener("pointerover", onOver);
        root.removeEventListener("focusin", onOver);
        host?.removeEventListener("pointerleave", hideSoon);
      });
    }

    if (editable && onCaret) {
      let pending: ReturnType<typeof setTimeout> | undefined;
      const report = () => {
        const path = (root.activeElement as HTMLElement | null)?.dataset?.field ?? "";
        const entry = entryPath(path);
        if (!entry || entry.startsWith("education.")) onCaret(null);
        else onCaret({ entry, point: POINT_FIELD.test(path) ? path : undefined });
      };
      // On leaving, the next focus is only known once the event is over.
      const later = () => {
        clearTimeout(pending);
        pending = setTimeout(report, 0);
      };
      root.addEventListener("focusin", report);
      root.addEventListener("focusout", later);
      cleanups.push(() => {
        clearTimeout(pending);
        root.removeEventListener("focusin", report);
        root.removeEventListener("focusout", later);
        onCaret(null);
      });
    }

    // Replace and Choose points open the same window for the entry — Replace
    // with its point already taken off — so only one shows at a time, in the
    // gutter beside the line the pointer or caret is in: Replace on a point,
    // Choose points on the entry's other lines (title, company, dates).
    if (editable && (onReplacePoint || onChoosePoints)) {
      const host = hostRef.current;
      const stackable = nodes.filter((n) => {
        const entry = entryPath(n.dataset.field ?? "");
        return !!entry && !entry.startsWith("education.");
      });
      if (stackable.length && host) {
        const replace = onReplacePoint ? gutterButton(REPLACE_PATH, "Replace") : undefined;
        replace?.setAttribute("data-studio-replace", "");
        if (replace) replace.title = "Swap this point for another of yours or one of this job's AI suggestions";
        const choose = onChoosePoints ? gutterButton(CHOOSE_PATH, "Choose points") : undefined;
        choose?.setAttribute("data-studio-choose", "");
        if (choose) choose.title = "Pick which of your points, or this job's AI suggestions, this entry shows";
        // The entry's name, for Choose points' label: its first line with text.
        const names = new Map<string, string>();
        for (const n of stackable) {
          const entry = entryPath(n.dataset.field ?? "")!;
          const text = n.textContent?.trim();
          if (text && !names.has(entry)) names.set(entry, text);
        }
        let point: HTMLElement | undefined;
        let entry: string | undefined;
        let hiding: ReturnType<typeof setTimeout> | undefined;
        const hide = () => {
          point = undefined;
          entry = undefined;
          replace?.removeAttribute("data-on");
          choose?.removeAttribute("data-on");
        };
        const place = (field: HTMLElement) => {
          clearTimeout(hiding);
          const path = field.dataset.field ?? "";
          entry = entryPath(path);
          point = POINT_FIELD.test(path) ? field : undefined;
          const line = field.getClientRects()[0];
          const sheet = host.getBoundingClientRect();
          const scale = host.offsetWidth ? sheet.width / host.offsetWidth : 1;
          const top = line ? (line.top - sheet.top + Math.min(line.height, 20 * scale) / 2) / (scale || 1) : 0;
          const room = gutterRoom(host);
          const withReplace = !!(replace && point);
          if (replace) {
            if (withReplace && room >= GUTTER_REPLACE) {
              replace.style.top = `${top}px`;
              replace.setAttribute("aria-label", `Replace point: ${point!.textContent?.trim().slice(0, 60) ?? ""}`);
              replace.setAttribute("data-on", "");
            } else replace.removeAttribute("data-on");
          }
          if (choose) {
            if (!withReplace && room >= GUTTER_CHOOSE) {
              choose.style.top = `${top}px`;
              choose.setAttribute("data-studio-choose", entry ?? "");
              choose.setAttribute("aria-label", `Choose points for ${names.get(entry ?? "") ?? "entry"}`);
              choose.setAttribute("data-on", "");
            } else choose.removeAttribute("data-on");
          }
        };
        const ofEntry = (field: HTMLElement) => {
          const at = entryPath(field.dataset.field ?? "");
          return at && !at.startsWith("education.") ? at : undefined;
        };
        // The whole line counts, not just its words: the space after a
        // title, the "|" between dates, a bullet's dot. Off a field, the
        // nearest ancestor holding fields decides — one entry's heading
        // fields mean that heading line, one point means that point.
        const fieldAt = (target: EventTarget | null): HTMLElement | "keep" | undefined => {
          if (!(target instanceof Element)) return undefined;
          if (target.closest("[data-studio-replace], [data-studio-choose]")) return "keep";
          const field = target.closest<HTMLElement>("[data-field]");
          if (field) return ofEntry(field) ? field : undefined;
          for (let el: Element | null = target; el; el = el.parentElement) {
            const inside = Array.from(el.querySelectorAll<HTMLElement>("[data-field]"));
            if (!inside.length) continue;
            const at = new Set(inside.map(ofEntry));
            const [only] = at;
            if (at.size !== 1 || !only) return undefined;
            const points = inside.filter((n) => POINT_FIELD.test(n.dataset.field ?? ""));
            if (points.length === inside.length) return points.length === 1 ? points[0] : undefined;
            // A wrapper around the whole entry (heading and points): between
            // its lines, stay where it is; arriving, take its heading.
            if (points.length && entry === only) return "keep";
            return inside.find((n) => !POINT_FIELD.test(n.dataset.field ?? ""));
          }
          return undefined;
        };
        const onOver = (event: Event) => {
          const field = fieldAt(event.target);
          if (field === "keep") clearTimeout(hiding);
          else if (field) place(field);
          else {
            clearTimeout(hiding);
            hiding = setTimeout(hide, REMOVE_LINGER_MS);
          }
        };
        // Pressing either keeps the caret where it is, so the press isn't
        // first an edit that re-renders the page from under the click.
        const keepCaret = (event: Event) => {
          const caret = (root.activeElement as HTMLElement | null)?.dataset?.field;
          if (entry && caret?.startsWith(`${entry}.`)) event.preventDefault();
        };
        replace?.addEventListener("mousedown", keepCaret);
        choose?.addEventListener("mousedown", keepCaret);
        replace?.addEventListener("click", (event) => {
          event.preventDefault();
          const path = point?.dataset.field;
          if (path) onReplacePoint!(path);
        });
        choose?.addEventListener("click", (event) => {
          event.preventDefault();
          if (entry) onChoosePoints!(entry);
        });
        if (replace) root.appendChild(replace);
        if (choose) root.appendChild(choose);
        root.addEventListener("pointerover", onOver);
        root.addEventListener("focusin", onOver);
        cleanups.push(() => {
          clearTimeout(hiding);
          replace?.remove();
          choose?.remove();
          root.removeEventListener("pointerover", onOver);
          root.removeEventListener("focusin", onOver);
        });
      }
    }

    for (const node of nodes) {
      const path = node.dataset.field ?? "";
      if (ACCOUNT_FIELD.test(path)) {
        node.setAttribute("contenteditable", "false");
        if (editable) node.setAttribute("title", "From the account");
        else node.removeAttribute("title");
        continue;
      }
      if (DATE_FIELD.test(path) && onEditDate) {
        node.setAttribute("contenteditable", "false");
        if (!editable) {
          node.removeAttribute("tabindex");
          node.removeAttribute("role");
          continue;
        }
        node.setAttribute("tabindex", "0");
        node.setAttribute("role", "button");
        node.setAttribute("aria-label", `Edit ${path.endsWith(".start") ? "start" : "end"} date: ${node.textContent ?? ""}`);
        const open = (event: Event) => {
          event.preventDefault();
          event.stopPropagation();
          onEditDate({ path, value: node.textContent ?? "" });
        };
        const onKey = (event: KeyboardEvent) => {
          if (event.key === "Enter" || event.key === " ") open(event);
        };
        node.addEventListener("click", open);
        node.addEventListener("keydown", onKey);
        cleanups.push(() => {
          node.removeEventListener("click", open);
          node.removeEventListener("keydown", onKey);
        });
        continue;
      }
      // A field that holds a link is edited through the link editor: typed
      // into in place, the caret would land inside the <a> and change the
      // text while leaving the address behind.
      if (node.querySelector("[data-link]")) {
        node.setAttribute("contenteditable", "false");
        continue;
      }
      // setAttribute, not the contentEditable property: the property is a
      // no-op under jsdom, and the attribute is what browsers read anyway.
      // A rich field must be fully editable: plaintext-only would make
      // execCommand("bold") a silent no-op, so these trade the paste
      // protection for the formatting the toolbar offers, and lean on
      // sanitizeInline instead.
      const rich = node.hasAttribute("data-field-rich");
      node.setAttribute(
        "contenteditable",
        editable ? (rich ? "true" : editableValue()) : "false",
      );
      if (!editable) continue;

      const read = () =>
        rich ? sanitizeInline(node.innerHTML) : node.textContent ?? "";

      // Mutable, so a commit is idempotent: Enter commits and then blurs, and
      // the blur that follows must not report the same edit a second time.
      let committed = read();
      const commit = () => {
        const next = read();
        if (next === committed) return;
        committed = next;
        const path = node.dataset.field;
        if (!path || (removing && path.startsWith(`${removing}.`))) return;
        // A joined list (skills, rendered as one comma-separated line) is one
        // field on screen but an array in the résumé, so it splits back on the
        // separator the template used. Blanks from a trailing or doubled
        // separator are dropped rather than stored as empty skills.
        const separator = node.dataset.fieldSplit;
        onEdit(
          path,
          separator
            ? next.split(separator.trim() || separator).map((s) => s.trim()).filter(Boolean)
            : next,
        );
      };

      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key !== "Enter" || event.shiftKey) return;
        // Every annotated region is one line of a résumé — a headline, a
        // bullet, a degree. Enter must commit, not inject a line break.
        event.preventDefault();
        commit();
        node.blur();
      };

      node.addEventListener("blur", commit);
      node.addEventListener("keydown", handleKeyDown);
      cleanups.push(() => {
        node.removeEventListener("blur", commit);
        node.removeEventListener("keydown", handleKeyDown);
      });
    }
    return () => cleanups.forEach((fn) => fn());
  }, [html, editable, onEdit, onEditLink, onEditDate, onRemoveEntry, onChoosePoints, onReplacePoint, onCaret, checkKey, onKeepRole]);

  return (
    <div ref={frameRef} className="mx-auto">
      <div data-canvas ref={hostRef} className="bg-white shadow-xl" />
    </div>
  );
}
