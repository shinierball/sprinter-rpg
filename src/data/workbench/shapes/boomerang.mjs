/**
 * src/data/workbench/shapes/boomerang.mjs
 * The boomerang: a bent, flat throwing blade. A heavier head is a thicker blade; a thrown boomerang has no haft, so two-handed
 * and reach change nothing here.
 */
import { AXIS_Y, round1, pointText } from '../geometry.mjs';
import { registerWorkbenchShape } from '../registry.mjs';

const ELBOW_X = 250;
const TIP_X = 400;
const ARM_RISE = 84;
const THICKNESS = Object.freeze({ plain: 18, heavy: 28 });
/** How far the inner elbow sits from the outer one, as a multiple of the thickness. */
const BEND = 1.6;
const GRIP_HALF = 18;
const TIP_GAP = 28;

function drawBoomerang(options = {}) {
  const t = options.heavy ? THICKNESS.heavy : THICKNESS.plain;
  const outerUp = [TIP_X, AXIS_Y - ARM_RISE];
  const outerDown = [TIP_X, AXIS_Y + ARM_RISE];
  const elbow = [ELBOW_X, AXIS_Y];
  const innerUp = [TIP_X, AXIS_Y - ARM_RISE + t];
  const innerDown = [TIP_X, AXIS_Y + ARM_RISE - t];
  const innerElbow = [round1(ELBOW_X + t * BEND), AXIS_Y];
  return {
    body: [],
    strike: `M${[outerUp, elbow, outerDown, innerDown, innerElbow, innerUp].map(pointText).join(' L')}Z`,
    over: [{ el: 'circle', cls: 'goldfill', cx: round1(ELBOW_X + t * BEND * 0.5), cy: AXIS_Y, r: 4 }],
    edge: [outerUp, elbow, outerDown],
    drip: [innerUp, innerElbow, innerDown],
    socket: [ELBOW_X, AXIS_Y],
    grip: { x: ELBOW_X - GRIP_HALF, y: AXIS_Y - GRIP_HALF, w: 2 * GRIP_HALF, h: 2 * GRIP_HALF },
    tip: [TIP_X + TIP_GAP, AXIS_Y]
  };
}

registerWorkbenchShape({ id: 'boomerang', labelKey: 'COG.Workbench.Shape.boomerang', createTypes: ['weapon', 'attack'], tags: ['weapon.boomerang'], draw: drawBoomerang });
