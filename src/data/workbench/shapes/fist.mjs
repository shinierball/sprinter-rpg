/**
 * src/data/workbench/shapes/fist.mjs
 * The fist: a cartoon fist with knuckle lines on a forearm with a sweatband (10.59 section 4.3). Drawn for an attack with the no-hands
 * class `weaponClass.unarmed`, and the attack kind's drawing when nothing else is picked. A heavier hit draws a bigger fist; hands
 * and reach change nothing, as for the ranged weapon shapes. Not registered: a kind's fallback drawing never is (a shape id is registered
 * once, and the kind file imports this one), so `shapeFor` reaches it as the attack kind's `fallbackShape`, which also draws the type
 * `weaponClass.unarmed` since nothing else is picked for it.
 */
import { round1 } from '../geometry.mjs';

const FOREARM = Object.freeze({ x: 100, y: 130, w: 120, h: 60 });
const CENTRE = Object.freeze([300, 160]);
const SCALE_HEAVY = 1.25;
const BAND_X = 150;
const BAND_WIDTH = 24;

function drawFist(options = {}) {
  const scale = options.heavy ? SCALE_HEAVY : 1;
  const at = ([x, y]) => [round1(CENTRE[0] + (x - CENTRE[0]) * scale), round1(CENTRE[1] + (y - CENTRE[1]) * scale)];
  const text = ([x, y]) => `${x},${y}`;
  const [left, top] = at([220, 110]);
  const [right, bottom] = at([380, 210]);
  const tip = at([408, 160]);
  return {
    body: [
      { el: 'rect', cls: 'linen', x: FOREARM.x, y: FOREARM.y, width: FOREARM.w, height: FOREARM.h, rx: 10 },
      { el: 'rect', cls: 'goldfill', x: BAND_X, y: FOREARM.y - 4, width: BAND_WIDTH, height: FOREARM.h + 8, rx: 4 }
    ],
    strike: `M${text([left, top + 12])} Q${text([left, top])} ${text([left + 20, top])} L${text([right - 20, top])} Q${text([right, top])} ${text([right, top + 20])} L${text([right, bottom - 20])} Q${text([right, bottom])} ${text([right - 20, bottom])} L${text([left + 20, bottom])} Q${text([left, bottom])} ${text([left, bottom - 12])}Z`,
    strikeCls: 'linen',
    over: [
      ...[135, 160, 185].map((y) => {
        const [x1, y1] = at([335, y]);
        const [x2, y2] = at([380, y]);
        return { el: 'line', cls: 'woodline', x1, y1, x2, y2 };
      }),
      { el: 'path', cls: 'woodline', d: `M${text(at([250, 120]))} Q${text(at([290, 150]))} ${text(at([260, 190]))}` }
    ],
    edge: [at([360, 115]), at([380, 140]), at([380, 180])],
    drip: [at([240, 210]), at([300, 214]), at([360, 210])],
    socket: at([356, 185]),
    grip: { ...FOREARM },
    tip
  };
}

/** The fist: the attack kind's `fallbackShape`. */
export const FIST_SHAPE = Object.freeze({
  id: 'fist',
  labelKey: 'COG.Workbench.Attack.Shape.Fist',
  tags: Object.freeze(['weaponClass.unarmed']),
  draw: drawFist
});
