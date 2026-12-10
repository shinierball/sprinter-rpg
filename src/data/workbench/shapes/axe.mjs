/**
 * src/data/workbench/shapes/axe.mjs
 * The axe: a haft with a curved head at its end. Reach lengthens the haft, a heavier head scales the head, a two-handed
 * grip binds a second length of the haft.
 */
import { AXIS_Y, gripWraps, round1, pointText } from '../geometry.mjs';
import { registerWorkbenchShape } from '../registry.mjs';

const HAFT = Object.freeze({ one: 380, reach: 500, thick: 12 });
const HEAD_OFFSET = 40;
const HEAD_SCALE_HEAVY = 1.3;
const GRIP_LENGTH = Object.freeze({ one: 80, two: 190 });
/** How many points describe the blade's curve (the edge marks run along). */
const CURVE_STEPS = 6;

function drawAxe(options = {}) {
  const haft = options.reach ? HAFT.reach : HAFT.one;
  const x0 = (640 - haft) / 2;
  const hx = x0 + haft - HEAD_OFFSET;
  const scale = options.heavy ? HEAD_SCALE_HEAVY : 1;
  const at = (dx, dy) => [round1(hx + dx * scale), round1(AXIS_Y + dy * scale)];
  const a = at(-34, -76);
  const c = at(10, -104);
  const b = at(54, -70);
  const edge = [];
  for (let i = 0; i <= CURVE_STEPS; i++) {
    const t = i / CURVE_STEPS;
    const u = 1 - t;
    edge.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]);
  }
  return {
    body: [
      { el: 'rect', cls: 'wood', x: round1(x0), y: AXIS_Y - 6, width: haft, height: HAFT.thick, rx: 4 },
      ...gripWraps(x0 + 8, x0 + 78, AXIS_Y - 6, AXIS_Y + 6),
      ...(options.twoHanded ? gripWraps(x0 + 118, x0 + 188, AXIS_Y - 6, AXIS_Y + 6) : [])
    ],
    strike: `M${pointText(at(-20, 8))} L${pointText(at(-20, -6))} L${pointText(a)} Q${pointText(c)} ${pointText(b)} L${pointText(at(22, -6))} L${pointText(at(22, 8))}Z`,
    over: [],
    edge,
    drip: [at(-26, -44), at(8, -52), at(40, -44)],
    socket: at(1, -36),
    grip: { x: round1(x0 + 4), y: AXIS_Y - 12, w: options.twoHanded ? GRIP_LENGTH.two : GRIP_LENGTH.one, h: 24 },
    tip: at(74, -56)
  };
}

registerWorkbenchShape({ id: 'axe', labelKey: 'COG.Workbench.Shape.axe', createTypes: ['weapon', 'attack'], tags: ['weapon.axe'], draw: drawAxe });
