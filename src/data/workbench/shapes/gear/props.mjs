/**
 * src/data/workbench/shapes/gear/props.mjs
 * What the gear drawings share (10.58 section 4): the registration every gear shape goes through (it is drawn for the `gear` create
 * type, picked by `matches(system)`, names its noun by a lang key and gets the glow of a lit draft), what the `matches` of a slot
 * shape read from the draft, and the closed paths and arcs the drawings are written as.
 */
import { round1, pointText } from '../../geometry.mjs';
import { registerWorkbenchShape } from '../../registry.mjs';

/** The create type every gear shape draws. */
const GEAR_CREATE_TYPE = 'gear';

/** The lang key prefix of a drawing's noun: `<prefix>.<shape id>` (one noun) or `<prefix>.<shape id>.Plated` / `.Cloth`. */
const NOUN_KEY_PREFIX = 'COG.Workbench.Gear.Noun';

/** How far past the tip a lit draft's glow reaches, in drawing units. */
const GLOW_RADIUS = 96;

/** @param {object} [system] a draft's `system` @returns {string} its slot, lower-cased and trimmed ('' for none) */
export const slotOf = (system) => String(system?.slot ?? '').trim().toLowerCase();

/** @param {object} [system] a draft's `system` @returns {boolean} whether it sheds light (a bright or dim radius above 0) */
export const hasLight = (system) => Number(system?.light?.bright) > 0 || Number(system?.light?.dim) > 0;

/**
 * Register a gear drawing.
 * @param {{ id: string, matches: (system: object) => boolean, split?: boolean, draw: (options: { plated?: boolean, lit?: boolean, worn?: boolean }) => object }} def
 *   `tags`: type tags that pick it before any `matches` (the arrow); `nounKey(plated, system)`: its own noun key, for a noun the draft's tags choose
 *   (`null`: it has none, and the suggested name uses the slot's label); `split`: the noun differs between the plated and the cloth drawing (a Helmet, a Hat); `draw` is pure geometry as every shape's
 * @returns {object} the registered shape
 */
export function registerGearShape({ id, matches, split = false, nounKey, tags, draw }) {
  return registerWorkbenchShape({
    id,
    createTypes: [GEAR_CREATE_TYPE],
    tags,
    matches,
    /** @param {boolean} plated whether the draft is plated @param {object} [system] the draft's `system` @returns {string} the lang key of the drawing's noun */
    nounKey: nounKey === null ? undefined : nounKey ?? ((plated) => `${NOUN_KEY_PREFIX}.${id}${split ? (plated ? '.Plated' : '.Cloth') : ''}`),
    draw(options = {}) {
      const drawing = draw(options);
      if (!options.lit) return drawing;
      const [cx, cy] = drawing.tip;
      return { ...drawing, body: [{ el: 'circle', cls: 'glow', cx, cy, r: GLOW_RADIUS }, ...drawing.body] };
    }
  });
}

/** A circle as a closed path (drawn clockwise, or anticlockwise with `reverse`, so two of them make a ring under the nonzero rule). */
export function circlePath(cx, cy, r, reverse = false) {
  const sweep = reverse ? 0 : 1;
  return `M${round1(cx - r)},${cy} A${r},${r} 0 1,${sweep} ${round1(cx + r)},${cy} A${r},${r} 0 1,${sweep} ${round1(cx - r)},${cy}Z`;
}

/** `count` points along a circle of radius `r` about (cx, cy), from `fromDeg` to `toDeg` (0 is east, 90 is south). */
export function arcPoints(cx, cy, r, fromDeg, toDeg, count) {
  return Array.from({ length: count }, (_, i) => {
    const angle = ((fromDeg + ((toDeg - fromDeg) * i) / (count - 1)) * Math.PI) / 180;
    return [round1(cx + r * Math.cos(angle)), round1(cy + r * Math.sin(angle))];
  });
}

/** A polygon through the points as a closed path. */
export const polygonPath = (points) => `M${points.map(pointText).join(' L')}Z`;
