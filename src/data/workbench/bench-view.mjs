/**
 * src/data/workbench/bench-view.mjs
 * The drawing as data: what the bench shows for a draft's `system`, read from the draft
 * and nothing else. The shape's geometry, plus one entry per place a registered part recognises in the draft; a row added
 * by hand on the sheet or present in a copied weapon is drawn the same as one added from the bin. Pure.
 */
import { slotPoints } from './geometry.mjs';
import { workbenchKind } from './kinds.mjs';
import './kinds/index.mjs';

/** How far apart condition tags hang, in drawing units. */
const TAG_SPACING = 26;

/**
 * @param {object} system the draft's `system`
 * @param {{ parts?: object[], shape: object, options?: object }} context the parts to look for (`workbenchParts`), the shape to draw (`shapeFor`),
 *   and what the draft says that changes the drawing (the kind's `drawOptions(system)`; the weapon's by default)
 * @returns {{ shapeId: string, options: object, drawing: object, instances: Array<{ partId: string, path: string, slot: string, mark: object|null, points: number[][] }> }}
 */
export function benchView(system, { parts = [], shape, options = workbenchKind('weapon').drawOptions(system) }) {
  const drawing = shape.draw(options);
  const instances = [];
  // Condition tags hang side by side from the foot of the handle.
  let tagsHung = 0;
  for (const part of parts) {
    for (const found of part.find(system) ?? []) {
      // A found place may draw its mark another way than the part's own (a condition tag struck through, in its row's colour).
      // A part with no mark of its own draws one only where it is found with one (the own dice's damage type).
      const base = part.mark ?? found.mark ?? null;
      const mark = base ? { ...base, ...(found.markKind ? { kind: found.markKind } : {}), ...(found.colour ? { colour: found.colour } : {}) } : null;
      if (mark && part.slot === 'tag') mark.offset = [tagsHung++ * TAG_SPACING, 0];
      instances.push({ partId: part.id, path: String(found.path ?? ''), slot: part.slot, mark, points: slotPoints(drawing, part.slot, mark) });
    }
  }
  return { shapeId: shape.id, options, drawing, instances };
}
