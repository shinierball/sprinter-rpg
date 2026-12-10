/**
 * src/data/workbench/shapes/bow.mjs
 * The bow: a drawn limb with an arrow nocked. A heavier head thickens the limb and the arrowhead; a bow takes two hands and
 * has no reach to draw, so those two options change nothing here.
 */
import { AXIS_Y, round1 } from '../geometry.mjs';
import { registerWorkbenchShape } from '../registry.mjs';

const LIMB_X = 200;
const LIMB_TOP = 36;
const LIMB_BOTTOM = 284;
const ARROW_LENGTH = 232;
const LIMB_WIDTH = Object.freeze({ plain: 8, heavy: 13 });
const HEAD_SCALE_HEAVY = 1.35;

function drawBow(options = {}) {
  const width = options.heavy ? LIMB_WIDTH.heavy : LIMB_WIDTH.plain;
  const scale = options.heavy ? HEAD_SCALE_HEAVY : 1;
  const ax = LIMB_X + ARROW_LENGTH;
  return {
    body: [
      { el: 'line', cls: 'string', x1: LIMB_X, y1: LIMB_TOP, x2: LIMB_X, y2: LIMB_BOTTOM },
      { el: 'path', cls: 'woodline', strokeWidth: width, d: `M${LIMB_X},${LIMB_TOP} Q${LIMB_X + 96},${AXIS_Y} ${LIMB_X},${LIMB_BOTTOM}` },
      { el: 'rect', cls: 'wood', x: LIMB_X + 40, y: AXIS_Y - 22, width: width + 5, height: 44, rx: 4 },
      { el: 'line', cls: 'woodline', strokeWidth: 3, x1: LIMB_X, y1: AXIS_Y, x2: ax, y2: AXIS_Y },
      { el: 'path', cls: 'goldfill', d: `M${LIMB_X + 6},${AXIS_Y} l14,-9 h16 l-10,9 l10,9 h-16Z` }
    ],
    strike: `M${ax - 4},${round1(AXIS_Y - 10 * scale)} L${round1(ax + 30 * scale)},${AXIS_Y} L${ax - 4},${round1(AXIS_Y + 10 * scale)} L${ax + 5},${AXIS_Y}Z`,
    over: [],
    edge: [[ax - 60, AXIS_Y - 3], [ax - 4, AXIS_Y - 8 * scale], [ax + 26 * scale, AXIS_Y - 2]],
    drip: [[ax - 30, AXIS_Y + 3], [ax + 6, AXIS_Y + 7 * scale]],
    socket: [LIMB_X + 42 + width / 2, AXIS_Y],
    grip: { x: LIMB_X + 34, y: AXIS_Y - 28, w: width + 17, h: 56 },
    tip: [round1(ax + 30 * scale + 28), AXIS_Y]
  };
}

registerWorkbenchShape({ id: 'bow', labelKey: 'COG.Workbench.Shape.bow', createTypes: ['weapon', 'attack'], tags: ['weapon.bow'], draw: drawBow });
