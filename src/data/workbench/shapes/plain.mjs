/**
 * src/data/workbench/shapes/plain.mjs
 * The plain fallback shape: a staff with a blunt head, drawn for a weapon whose type tags no registered shape meets (a
 * homebrew type, or none yet). It is not registered; `shapeFor` returns it when nothing else matches.
 */
import { AXIS_Y, gripWraps, round1, pointText } from '../geometry.mjs';

const HAFT = Object.freeze({ one: 250, two: 330, reachExtra: 90 });
const HEAD = Object.freeze({ length: 34, half: 14, halfHeavy: 20, slope: 4 });
const GRIP = Object.freeze({ one: 80, two: 150 });

export const PLAIN_SHAPE = Object.freeze({
  id: 'plain',
  tags: Object.freeze([]),
  /** @param {{ twoHanded?: boolean, reach?: boolean, heavy?: boolean }} [options] */
  draw(options = {}) {
    const haft = (options.twoHanded ? HAFT.two : HAFT.one) + (options.reach ? HAFT.reachExtra : 0);
    const half = options.heavy ? HEAD.halfHeavy : HEAD.half;
    const grip = options.twoHanded ? GRIP.two : GRIP.one;
    const x0 = (640 - (haft + HEAD.length)) / 2;
    const hx = x0 + haft;
    const top = AXIS_Y - half;
    const bottom = AXIS_Y + half;
    const near = hx + HEAD.length;
    return {
      body: [
        { el: 'rect', cls: 'wood', x: round1(x0), y: AXIS_Y - 6, width: haft, height: 12, rx: 4 },
        ...gripWraps(x0 + 6, x0 + grip, AXIS_Y - 6, AXIS_Y + 6)
      ],
      strike: `M${pointText([hx, top])} L${pointText([near, top + HEAD.slope])} L${pointText([near, bottom - HEAD.slope])} L${pointText([hx, bottom])}Z`,
      strikeCls: 'stonefill',
      over: [],
      edge: [[hx, top], [near, top + HEAD.slope], [near, AXIS_Y - 2]],
      drip: [[hx, bottom], [near, bottom - HEAD.slope]],
      socket: [hx - 14, AXIS_Y],
      grip: { x: round1(x0), y: AXIS_Y - 12, w: grip, h: 24 },
      tip: [near + 28, AXIS_Y]
    };
  }
});
