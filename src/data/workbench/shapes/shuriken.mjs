/**
 * src/data/workbench/shapes/shuriken.mjs
 * The shuriken: a four-pointed throwing star with a hole at its hub. A heavier head is a bigger star; a thrown star has no haft,
 * so two-handed and reach change nothing here.
 */
import { AXIS_Y, round1, pointText } from '../geometry.mjs';
import { registerWorkbenchShape } from '../registry.mjs';

const CENTRE_X = 320;
const RADIUS = Object.freeze({ plain: 76, heavy: 98 });
/** The waist between two points, as a share of the radius. */
const WAIST = 0.3;
const HUB_RADIUS = 7;
const GRIP_HALF = 18;
/** Four points and four waists, drawn alternately. */
const VERTICES = 8;
const TIP_GAP = 28;

function drawShuriken(options = {}) {
  const r = options.heavy ? RADIUS.heavy : RADIUS.plain;
  const star = Array.from({ length: VERTICES }, (_, i) => {
    const angle = (i * 2 * Math.PI) / VERTICES;
    const radius = i % 2 === 0 ? r : r * WAIST;
    return [round1(CENTRE_X + radius * Math.cos(angle)), round1(AXIS_Y + radius * Math.sin(angle))];
  });
  return {
    body: [],
    strike: `M${star.map(pointText).join(' L')}Z`,
    over: [{ el: 'circle', cls: 'goldfill', cx: CENTRE_X, cy: AXIS_Y, r: HUB_RADIUS }],
    edge: [star[6], star[7], star[0]],
    drip: [star[2], star[3], star[4]],
    socket: [CENTRE_X, AXIS_Y],
    grip: { x: CENTRE_X - GRIP_HALF, y: AXIS_Y - GRIP_HALF, w: 2 * GRIP_HALF, h: 2 * GRIP_HALF },
    tip: [round1(CENTRE_X + r + TIP_GAP), AXIS_Y]
  };
}

registerWorkbenchShape({ id: 'shuriken', labelKey: 'COG.Workbench.Shape.shuriken', createTypes: ['weapon', 'attack'], tags: ['weapon.shuriken'], draw: drawShuriken });
