/**
 * src/data/workbench/shapes/spell-aura.mjs
 * A spell whose aura is on is drawn as a small caster in a pointed hat with a star on it, standing in the middle with the wand out
 * (10.59 section 4.1); the aura ellipse is the bench's fixed one, around the middle. Registered for the spell; picked by
 * `isAuraSwitchedOn`. `far` lengthens the wand, `heavy` puts a second star on the hat, `charged` adds three mana sparks over the hat.
 */
import { isAuraSwitchedOn } from '../../../utils/area/aura-config.mjs';
import { registerWorkbenchShape } from '../registry.mjs';
import { starPath } from './loot/props.mjs';

const MIDDLE = 320;
const HAT = Object.freeze({ apexY: 10, brimY: 76, brimHalf: 46, sideHalf: 24, starY: 52 });
const HEAD = Object.freeze({ cy: 92, r: 17 });
const ROBE = Object.freeze({ top: 106, hem: 290, shoulderHalf: 26, hemHalf: 62 });
const HAND = Object.freeze([372, 156]);
const WAND = Object.freeze({ nearEnd: [452, 112], farEnd: [532, 100] });
const STAR_RADIUS = 11;
const SPARKS = Object.freeze([[262, 40], [250, 62], [270, 84]]);
const SPARK_RADIUS = 4;

function drawAura(options = {}) {
  const end = options.far ? WAND.farEnd : WAND.nearEnd;
  return {
    body: [
      { el: 'line', cls: 'wood', x1: HAND[0], y1: HAND[1], x2: end[0], y2: end[1], strokeWidth: 5 },
      { el: 'circle', cls: 'linen', cx: MIDDLE, cy: HEAD.cy, r: HEAD.r }
    ],
    strike: `M${MIDDLE - ROBE.shoulderHalf},${ROBE.top} L${MIDDLE + ROBE.shoulderHalf},${ROBE.top} L${MIDDLE + ROBE.hemHalf},${ROBE.hem} L${MIDDLE - ROBE.hemHalf},${ROBE.hem}Z`,
    strikeCls: 'cloth',
    over: [
      { el: 'path', cls: 'cloth', d: `M${MIDDLE},${HAT.apexY} L${MIDDLE + HAT.brimHalf},${HAT.brimY} L${MIDDLE - HAT.brimHalf},${HAT.brimY}Z` },
      { el: 'path', cls: 'goldfill', d: starPath(MIDDLE, HAT.starY, STAR_RADIUS) },
      ...(options.heavy ? [{ el: 'path', cls: 'goldfill', d: starPath(MIDDLE + 20, HAT.starY + 16, STAR_RADIUS - 4) }] : []),
      { el: 'circle', cls: 'linen', cx: HAND[0], cy: HAND[1], r: 7 },
      ...(options.charged ? SPARKS.map(([cx, cy]) => ({ el: 'circle', cls: 'goldfill', cx, cy, r: SPARK_RADIUS })) : [])
    ],
    edge: [[MIDDLE - HAT.sideHalf, HAT.apexY + 30], [MIDDLE - HAT.brimHalf, HAT.brimY], [MIDDLE + HAT.brimHalf, HAT.brimY], [MIDDLE + HAT.sideHalf, HAT.apexY + 30]],
    drip: [[MIDDLE - ROBE.hemHalf, ROBE.hem], [MIDDLE, ROBE.hem], [MIDDLE + ROBE.hemHalf, ROBE.hem]],
    socket: [MIDDLE, HAT.starY],
    grip: { x: HAND[0] - 18, y: HAND[1] - 18, w: 36, h: 36 },
    tip: [...end]
  };
}

registerWorkbenchShape({
  id: 'spell-aura',
  labelKey: 'COG.Workbench.Spell.Shape.Aura',
  createTypes: ['spell'],
  matches: (system) => isAuraSwitchedOn({ type: 'spell', system }),
  draw: drawAura
});
