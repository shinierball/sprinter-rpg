/**
 * src/data/workbench/shapes/gear/arrow.mjs
 * The arrow bundle (10.58 section 4): three arrows tied with string, heads at the right, fletching at the left. Picked by an ammunition
 * tag, never by the name: `ammo.arrow` and `ammo.bolt` by `tags`, any other `ammo.*` tag (a bullet, a shell, a module's own) by `matches`.
 * Its noun is Arrows, Bolts or Ammunition, by which tag it carries.
 */
import { registerGearShape } from './props.mjs';

/** The tag namespace every ammunition tag lives in. */
const AMMO_PREFIX = 'ammo.';
const ARROW_TAG = 'ammo.arrow';
const BOLT_TAG = 'ammo.bolt';

/** The three shafts' heights, the shaft's ends, and the head and fletching sizes. */
const SHAFT_YS = Object.freeze([120, 160, 200]);
const SHAFT = Object.freeze({ x1: 90, x2: 520, thickness: 8 });
const HEAD_LENGTH = 50;
const HEAD_HALF = 18;
const FLETCH = Object.freeze({ length: 60, half: 20 });
const STRING_X = 330;

/** @param {object} [system] a draft's `system` @returns {string[]} its tags */
const tagsOf = (system) => (Array.isArray(system?.tags) ? system.tags : []);

/** @param {object} [system] a draft's `system` @returns {boolean} whether it carries any ammunition tag */
const hasAmmoTag = (system) => tagsOf(system).some((tag) => typeof tag === 'string' && tag.startsWith(AMMO_PREFIX));

/** @param {number} y a shaft's height @returns {object[]} its head and its fletching */
function ends(y) {
  const headBase = SHAFT.x2;
  return [
    { el: 'path', cls: 'steel', d: `M${headBase},${y - HEAD_HALF} L${headBase + HEAD_LENGTH},${y} L${headBase},${y + HEAD_HALF}Z` },
    { el: 'path', cls: 'linen', d: `M${SHAFT.x1},${y} L${SHAFT.x1 - 10},${y - FLETCH.half} H${SHAFT.x1 + FLETCH.length} L${SHAFT.x1 + FLETCH.length + 10},${y} L${SHAFT.x1 + FLETCH.length},${y + FLETCH.half} H${SHAFT.x1 - 10}Z` }
  ];
}

registerGearShape({
  id: 'arrow',
  tags: [ARROW_TAG, BOLT_TAG],
  matches: hasAmmoTag,
  /** @param {boolean} _plated unused @param {object} [system] the draft's `system` @returns {string} the lang key of its noun */
  nounKey: (_plated, system) => {
    const tags = tagsOf(system);
    return `COG.Workbench.Gear.Noun.arrow.${tags.includes(ARROW_TAG) ? 'Arrow' : tags.includes(BOLT_TAG) ? 'Bolt' : 'Other'}`;
  },
  draw() {
    const [top, middle, bottom] = SHAFT_YS;
    const shaft = (y) => ({ el: 'line', cls: 'woodline', x1: SHAFT.x1, y1: y, x2: SHAFT.x2, y2: y, strokeWidth: SHAFT.thickness });
    return {
      body: [shaft(top), shaft(bottom), ...ends(top), ...ends(bottom), ...ends(middle)],
      strike: `M${SHAFT.x1},${middle - SHAFT.thickness / 2} H${SHAFT.x2} V${middle + SHAFT.thickness / 2} H${SHAFT.x1}Z`,
      strikeCls: 'wood',
      over: [{ el: 'line', cls: 'string', x1: STRING_X, y1: top - 14, x2: STRING_X, y2: bottom + 14 }, { el: 'circle', cls: 'goldfill', cx: STRING_X, cy: middle, r: 8 }],
      edge: [[SHAFT.x1, top], [320, top], [SHAFT.x2, top]],
      drip: [[SHAFT.x1, bottom], [320, bottom], [SHAFT.x2, bottom]],
      socket: [STRING_X, middle],
      grip: { x: STRING_X - 16, y: top - 14, w: 32, h: bottom - top + 28 },
      tip: [SHAFT.x2 + HEAD_LENGTH, middle]
    };
  }
});
