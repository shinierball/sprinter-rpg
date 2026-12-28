/** Mount a frameless HUD next to a host element, falling back to the interface layer, then the body. */
export function replaceOrAppend(element, parentFor) {
  const doc = globalThis.document;
  if (!doc) return;
  const existing = doc.getElementById(element.id);
  if (existing) {
    existing.replaceWith(element);
    return;
  }
  parentFor(doc)?.appendChild(element);
}
