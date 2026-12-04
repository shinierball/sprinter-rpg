/**
 * Sprinter RPG: pointer dragging for the Workbench's parts (mouse, pen and touch alike; HTML5 drag and drop does not run on a
 * touch screen). A press on a part that moves further than `DRAG_THRESHOLD` becomes a drag with a ghost under the pointer;
 * letting go over a `[data-drop]` zone calls `onDrop(partId, zone)`. A press that does not move is left to the part's own
 * click (`data-action="addPart"`), so every part is also reachable by keyboard. Foundry's own `DragDrop` stays for documents
 * dragged in from a sidebar.
 */

/** How far, in pixels, the pointer must move before a press counts as a drag and not a click. */
const DRAG_THRESHOLD = 6;

/** The class a zone carries while a part is being dragged (the window styles it). */
const READY = 'cog-wb-drop-ready';

/**
 * @param {Element} root the window's element
 * @param {{ onDrop: (partId: string, zone: Element) => void, zoneAt?: (x: number, y: number) => Element|null }} handlers
 *   `zoneAt` finds the drop zone under a point (the page's `elementFromPoint` by default)
 * @returns {void}
 */
export function bindPartDrag(root, { onDrop, zoneAt }) {
  const doc = root.ownerDocument;
  const find = zoneAt ?? ((x, y) => doc.elementFromPoint?.(x, y)?.closest?.('[data-drop]') ?? null);
  let press = null;

  const finish = () => {
    // The pointer was captured on press (so a release outside the window still reaches this handler): let it go.
    try {
      if (press?.pointerId !== undefined && press.part.hasPointerCapture?.(press.pointerId)) press.part.releasePointerCapture(press.pointerId);
    } catch { /* the pointer is already gone */ }
    press?.ghost?.remove?.();
    for (const zone of root.querySelectorAll(`.${READY}`)) zone.classList.remove(READY);
    press = null;
  };

  root.addEventListener('pointerdown', (event) => {
    // Only the bin's parts drag: a chip's x under a sentence carries `data-part-id` too, and is not one.
    const part = event.target?.closest?.('.cog-wb-bin [data-part-id]');
    if (!part || (event.button ?? 0) !== 0) return;
    // A new press is the start of a real click: a flag left by an earlier drag must not swallow it.
    delete part.dataset.dragged;
    try { part.setPointerCapture?.(event.pointerId); } catch { /* a synthetic pointer cannot be captured */ }
    press = { partId: part.dataset.partId, part, pointerId: event.pointerId, x: event.clientX, y: event.clientY, dragging: false, ghost: null };
  });

  root.addEventListener('pointermove', (event) => {
    if (!press) return;
    if (!press.dragging) {
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < DRAG_THRESHOLD) return;
      press.dragging = true;
      press.ghost = doc.createElement('div');
      press.ghost.className = 'cog-wb-ghost';
      press.ghost.textContent = press.part.textContent.trim();
      doc.body.appendChild(press.ghost);
      // A condition chip goes on a sentence (or the bench); any other part on the bench, or on the aura's sentence.
      const eligible = press.part.dataset.condition === 'true' ? '[data-drop]' : '[data-drop="bench"], [data-drop="part"]';
      for (const zone of root.querySelectorAll(eligible)) zone.classList.add(READY);
    }
    press.ghost.style.left = `${event.clientX}px`;
    press.ghost.style.top = `${event.clientY}px`;
  });

  root.addEventListener('pointerup', (event) => {
    if (!press) return;
    const { dragging, partId, part } = press;
    const zone = dragging ? find(event.clientX, event.clientY) : null;
    finish();
    if (!dragging) return;
    if (!zone) return;
    // The click the browser may send after a drop must not add the part a second time (the next press clears the flag).
    part.dataset.dragged = 'true';
    onDrop(partId, zone);
  });

  root.addEventListener('pointercancel', finish);
  root.addEventListener('lostpointercapture', finish);
}
