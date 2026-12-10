/**
 * src/data/workbench/geometry.mjs
 * The Workbench's pure geometry: the drawing box, rounding, resampling a polyline, the grip wraps every handle shares, and
 * where a part's mark goes on a drawn weapon. Numbers and path strings only, no HTML, so a template prints them escaped.
 */

/** The drawing's box (the SVG viewBox): a fixed 640 x 388 area whose top edge is y = -34, so the weapon's axis sits at `AXIS_Y`. */
export const BOX = Object.freeze({ x: 0, y: -34, width: 640, height: 388 });

/** The y of the weapon's long axis. */
export const AXIS_Y = 160;

/** One decimal place: keeps a path short and a test's comparison exact. */
export const round1 = (value) => Math.round(value * 10) / 10;

/** Points spaced `step` apart along a polyline, the first at its start (a mark placed along an edge). */
function resample(polyline, step) {
  if (!Array.isArray(polyline) || !polyline.length) return [];
  const out = [polyline[0]];
  if (!(step > 0)) return out;
  let carry = 0;
  for (let i = 1; i < polyline.length; i++) {
    const [x1, y1] = polyline[i - 1];
    const [x2, y2] = polyline[i];
    const length = Math.hypot(x2 - x1, y2 - y1);
    if (length === 0) continue;
    let d = step - carry;
    for (; d <= length; d += step) out.push([x1 + ((x2 - x1) * d) / length, y1 + ((y2 - y1) * d) / length]);
    carry = length - (d - step);
  }
  return out;
}

/** The slanted lines that bind a handle between x1 and x2 (y1 top, y2 bottom), as drawing primitives. */
export function gripWraps(x1, x2, y1, y2) {
  const out = [];
  for (let x = x1 + 6; x < x2 - 2; x += 9) out.push({ el: 'line', cls: 'wrapline', x1: round1(x), y1, x2: round1(x - 5), y2 });
  return out;
}

/** A point as the text of a path ("12.5,40"). */
export const pointText = ([x, y]) => `${round1(x)},${round1(y)}`;

/** The default spacing of marks along an edge, in drawing units. */
const EDGE_SPACING = 17;

/** The ellipse that stands for an aura around the wielder, and how many marks sit on it. */
const AURA_RING = Object.freeze({ cx: BOX.width / 2, cy: AXIS_Y, rx: 300, ry: 150, marks: 14 });

/**
 * Where a mark goes: the points of one slot on a drawing. `strike` runs marks along the striking part's edge (or its lower
 * edge with `along: 'drip'`), `socket` and `tip` are one point each, `grip` the centre of the handle, `tag` the foot of the
 * handle (where a condition hangs) and `ring` points on the ellipse that stands for an aura.
 * @param {object} drawing what a shape's `draw` returned
 * @param {string} slot
 * @param {{ along?: string, spacing?: number, offset?: [number, number] }} [mark] `offset` moves every point (two marks at the tip
 *   sit one above the other)
 * @returns {Array<[number, number]>}
 */
export function slotPoints(drawing, slot, mark) {
  const [dx, dy] = Array.isArray(mark?.offset) ? mark.offset : [0, 0];
  return placeSlot(drawing, slot, mark).map(([x, y]) => [x + dx, y + dy]);
}

/**
 * Which of a drawing's `lanes` a `drip` mark stands in: the mark's `lane` (a whole number), kept inside the list; 0 when the mark names none.
 * A lane is a ready-made list of points (a step of the shrine, a row of the room's floor) that a mark takes whole, with no resampling.
 * @param {object} drawing @param {{ lane?: number }} [mark] @returns {number}
 */
export function laneIndex(drawing, mark) {
  const count = Array.isArray(drawing?.lanes) ? drawing.lanes.length : 0;
  return count ? Math.min(Math.max(Math.trunc(Number(mark?.lane)) || 0, 0), count - 1) : 0;
}

/** The points of a slot before any offset. */
function placeSlot(drawing, slot, mark) {
  const spacing = mark?.spacing > 0 ? mark.spacing : EDGE_SPACING;
  switch (slot) {
    case 'strike':
      if (mark?.along === 'drip' && Array.isArray(drawing.lanes) && drawing.lanes.length) return drawing.lanes[laneIndex(drawing, mark)];
      return resample(mark?.along === 'drip' ? drawing.drip : drawing.edge, spacing);
    case 'socket': return [drawing.socket];
    case 'tip': return [drawing.tip];
    case 'grip': return [[drawing.grip.x + drawing.grip.w / 2, drawing.grip.y + drawing.grip.h / 2]];
    case 'tag': return [[drawing.grip.x + 12, drawing.grip.y + drawing.grip.h]];
    case 'ring': return Array.from({ length: AURA_RING.marks }, (_, i) => {
      const angle = (i / AURA_RING.marks) * Math.PI * 2 + 0.2;
      return [AURA_RING.cx + AURA_RING.rx * Math.cos(angle), AURA_RING.cy + AURA_RING.ry * Math.sin(angle)];
    });
    default: return [];
  }
}
