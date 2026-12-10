/**
 * src/data/workbench/shapes/spell-plaster.mjs
 * A spell that heals is drawn as the same hand holding up an enormous sticking plaster with a cross on it (10.59 section 4.1).
 * Registered for the spell; picked by `matches` after the fling and the caster. `far` lengthens the plaster, `heavy` makes it taller,
 * `charged` adds three mana sparks over the cuff.
 */
import { registerWorkbenchShape } from '../registry.mjs';
import { CUFF, RING, handLayers } from './spell-hand.mjs';

const LEFT = 250;
const RIGHT = Object.freeze({ near: 500, far: 560 });
const HALF_HEIGHT = Object.freeze({ near: 50, heavy: 64 });
const AXIS = 160;
const PAD_HALF = 34;
const CROSS_ARM = 22;

function drawPlaster(options = {}) {
  const right = options.far ? RIGHT.far : RIGHT.near;
  const half = options.heavy ? HALF_HEIGHT.heavy : HALF_HEIGHT.near;
  const middle = (LEFT + right) / 2;
  const hand = handLayers(options);
  return {
    body: hand.body,
    strike: `M${LEFT},${AXIS - half} H${right} V${AXIS + half} H${LEFT}Z`,
    strikeCls: 'plaster',
    over: [
      { el: 'rect', cls: 'linen', x: middle - PAD_HALF, y: AXIS - PAD_HALF, width: PAD_HALF * 2, height: PAD_HALF * 2, rx: 4 },
      { el: 'line', cls: 'band', x1: middle - CROSS_ARM, y1: AXIS, x2: middle + CROSS_ARM, y2: AXIS },
      { el: 'line', cls: 'band', x1: middle, y1: AXIS - CROSS_ARM, x2: middle, y2: AXIS + CROSS_ARM },
      ...hand.over
    ],
    edge: [[LEFT, AXIS - half], [middle, AXIS - half], [right, AXIS - half]],
    drip: [[LEFT, AXIS + half], [middle, AXIS + half], [right, AXIS + half]],
    socket: [...RING],
    grip: { ...CUFF },
    tip: [right, AXIS]
  };
}

registerWorkbenchShape({
  id: 'spell-plaster',
  labelKey: 'COG.Workbench.Spell.Shape.Plaster',
  createTypes: ['spell'],
  matches: (system) => system?.healing?.hasHealing === true,
  draw: drawPlaster
});
