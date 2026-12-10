/**
 * src/data/workbench/bench-view.mjs
 * The drawing as data: what the bench shows for a draft's `system`, read from the draft
 * and nothing else. The shape's geometry, plus one entry per place a registered part recognises in the draft; a row added
 * by hand on the sheet or present in a copied weapon is drawn the same as one added from the bin. Pure.
 */
import { getPath } from '../../utils/set-path.mjs';
import { slotPoints, laneIndex } from './geometry.mjs';

/** How far apart condition tags hang, in drawing units. */
const TAG_SPACING = 26;

/** How far apart a socket's second and later instances sit (two gems, a buff's two medals), in drawing units, along the grip axis. */
export const SOCKET_SPACING = 30;

/** How far apart a tip's second and later marks sit, in drawing units: alternately above and below the first, one step each. */
const TIP_SPACING = 24;

/** How far a strike line's second and later instances shift (down and along the edge), in drawing units: each is a line of its own. */
const STRIKE_STAGGER = 6;

/**
 * Whether a found path names one element of an array in the draft (`system.<...>.<index>`: a whole-number last segment and an array
 * at its parent). A keyed object whose opaque key happens to be digits is not an element. One stored row is one part.
 */
function isArrayElement(system, path) {
  const segments = path.split('.');
  const last = segments.pop();
  return segments[0] === 'system' && segments.length > 1 && /^\d+$/.test(last) && Array.isArray(getPath({ system }, segments.join('.')));
}

/**
 * The one point an `each` mark stands at: the n-th point of its line, or, past the line's end, the last point moved by the stagger
 * once for each instance past it (so it never shares a point).
 * @param {Array<[number, number]>} line the resampled line
 * @param {number} n how many `each` instances the line held before this one
 * @returns {Array<[number, number]>}
 */
function eachPoint(line, n) {
  if (!line.length) return [];
  if (n < line.length) return [line[n]];
  const past = n - line.length + 1;
  const [x, y] = line[line.length - 1];
  return [[x + past * STRIKE_STAGGER, y + past * STRIKE_STAGGER]];
}

/** The count so far on a counter, then one more. */
const nextOn = (counts, key) => { const n = counts[key] ?? 0; counts[key] = n + 1; return n; };

/** The counter an `each` mark counts on: its strike line (`edge`), or its drip lane (`drip<lane>`: each lane of a drawing counts on its own). */
const eachKey = (drawing, mark) => (mark.along === 'drip' ? `drip${laneIndex(drawing, mark)}` : 'edge');

/**
 * @param {object} system the draft's `system`
 * @param {{ kind: object, parts?: object[], shape: object, options?: object, claimOrder?: object[] }} context the Workbench kind being drawn (required: the
 *   framework has no default kind), the parts to look for (`workbenchParts`), the shape to draw (`shapeFor`),
 *   and what the draft says that changes the drawing (the kind's `drawOptions(system)` by default). `claimOrder` is
 *   the same parts in the kind's full group order, then the "More" group: the first part to find one array element keeps it
 *   (default: `parts` as given)
 * @returns {{ shapeId: string, options: object, drawing: object, instances: Array<{ partId: string, path: string, slot: string, mark: object|null, points: number[][] }> }}
 */
export function benchView(system, { kind, parts = [], shape, options = kind?.drawOptions?.(system), claimOrder = parts }) {
  if (!kind) throw new Error('benchView: pass the Workbench kind being drawn');
  const drawing = shape.draw(options);
  // What a part's `find` is told besides the draft: the row arrays this kind's conditions can limit.
  const findContext = { conditionArrays: kind.conditionArrays, createType: kind.createType };
  const instances = [];
  // Condition tags hang side by side from the foot of the handle.
  let tagsHung = 0;
  let socketed = 0;
  let tipped = 0;
  let struck = 0;
  // How many `each` instances each strike line holds so far (`edge`, and one per `drip` lane): the n-th stands at the n-th point of its line.
  const eachOn = { edge: 0 };
  // From the socket toward the grip, along the weapon's long axis (x).
  const towardGrip = Math.sign(drawing.grip.x + drawing.grip.w / 2 - drawing.socket[0]) || 1;
  // One stored array element is one part: the first part in `claimOrder` to find it keeps it; a later part's find is dropped.
  const owners = new Map();
  for (const part of [...claimOrder, ...parts.filter((part) => !claimOrder.includes(part))]) {
    for (const found of part.find(system, findContext) ?? []) {
      const path = String(found.path ?? '');
      if (!owners.has(path) && isArrayElement(system, path)) owners.set(path, part.id);
    }
  }
  for (const part of parts) {
    for (const found of part.find(system, findContext) ?? []) {
      const owner = owners.get(String(found.path ?? ''));
      if (owner !== undefined && owner !== part.id) continue;
      // A found place may draw its mark another way than the part's own (a condition tag struck through, in its row's colour).
      // A part with no mark of its own draws one only where it is found with one (the own dice's damage type).
      const base = part.mark ?? found.mark ?? null;
      const mark = base ? { ...base, ...(found.markKind ? { kind: found.markKind } : {}), ...(found.colour ? { colour: found.colour } : {}) } : null;
      if (mark && part.slot === 'tag') mark.offset = [tagsHung++ * TAG_SPACING, 0];
      if (mark && part.slot === 'socket') {
        const [x = 0, y = 0] = mark.offset ?? [];
        mark.offset = [x + socketed++ * SOCKET_SPACING * towardGrip, y];
      }
      if (mark && part.slot === 'tip') {
        // The first mark sits on the tip; the next ones above and below it in turn (1 up, 1 down, 2 up, ...).
        const n = tipped++;
        const step = Math.ceil(n / 2) * TIP_SPACING * (n % 2 ? -1 : 1);
        const [x = 0, y = 0] = mark.offset ?? [];
        if (n) mark.offset = [x, y + step];
      }
      const placedEach = mark && part.slot === 'strike' && mark.each === true;
      if (mark && part.slot === 'strike' && !placedEach) {
        // Every instance draws its own line of marks: each later one is shifted so no two share a point.
        const n = struck++;
        const [x = 0, y = 0] = mark.offset ?? [];
        if (n) mark.offset = [x + n * STRIKE_STAGGER, y + n * STRIKE_STAGGER];
      }
      instances.push({
        partId: part.id, path: String(found.path ?? ''), slot: part.slot, mark, points: placedEach ? eachPoint(slotPoints(drawing, part.slot, mark), nextOn(eachOn, eachKey(drawing, mark))) : slotPoints(drawing, part.slot, mark),
        // A found place's own blanks and suggested-name word (the sentence join reads them).
        ...(Array.isArray(found.blanks) ? { blanks: found.blanks } : {}),
        ...(found.nameWordKey ? { nameWordKey: found.nameWordKey } : {})
      });
    }
  }
  return { shapeId: shape.id, options, drawing, instances };
}
