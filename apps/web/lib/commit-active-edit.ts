/**
 * Ends the edit in progress, so a value still being typed reaches the store
 * before a save or export reads it.
 *
 * The Studio canvas reports an edit when its field loses focus. A click on a
 * header button usually takes the focus, but not always: Safari, iPhones
 * included, doesn't focus a button on a tap, so the field kept the caret and
 * Save to JD wrote the résumé without the last edit. The canvas lives in a
 * shadow root, so the focused field is found through it.
 */
export function commitActiveEdit(): void {
  if (typeof document === "undefined") return;
  let el = document.activeElement as HTMLElement | null;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement as HTMLElement;
  if (!el || el === document.body) return;
  // The attribute, not isContentEditable: jsdom doesn't implement the
  // property, and the canvas sets the attribute.
  const editable = el.getAttribute("contenteditable");
  if (editable !== null && editable !== "false") el.blur();
}
