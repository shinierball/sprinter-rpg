/**
 * src/data/workbench/shapes/slingshot.mjs
 * The slingshot: a forked handle, a band and the stone held in it. A heavier head is a bigger stone; reach and a
 * two-handed grip change nothing here.
 */
import { AXIS_Y, gripWraps, round1 } from '../geometry.mjs';
import { registerWorkbenchShape } from '../registry.mjs';

const HANDLE_X = 190;
const STONE_X = HANDLE_X + 262;
const STONE_RADIUS = Object.freeze({ plain: 12, heavy: 18 });
const FORK = Object.freeze({ at: 126, reach: 196, spread: 56 });

function drawSlingshot(options = {}) {
  const r = options.heavy ? STONE_RADIUS.heavy : STONE_RADIUS.plain;
  const edge = [];
  const drip = [];
  for (let i = 0; i <= 5; i++) {
    const t = Math.PI * (1 - i / 5);
    edge.push([STONE_X + r * Math.cos(t), AXIS_Y - r * Math.sin(t)]);
  }
  for (let i = 1; i <= 2; i++) drip.push([STONE_X + r * Math.cos((Math.PI * i) / 3), AXIS_Y + r * Math.sin((Math.PI * i) / 3)]);
  const forkX = HANDLE_X + FORK.at;
  const tipX = HANDLE_X + FORK.reach;
  return {
    body: [
      { el: 'path', cls: 'woodline', strokeWidth: 13, d: `M${forkX},${AXIS_Y} Q${HANDLE_X + 170},${AXIS_Y} ${tipX},${AXIS_Y - FORK.spread} M${forkX},${AXIS_Y} Q${HANDLE_X + 170},${AXIS_Y} ${tipX},${AXIS_Y + FORK.spread}` },
      { el: 'rect', cls: 'wood', x: HANDLE_X, y: AXIS_Y - 8, width: 132, height: 16, rx: 5 },
      ...gripWraps(HANDLE_X + 4, HANDLE_X + 96, AXIS_Y - 8, AXIS_Y + 8),
      { el: 'path', cls: 'band', d: `M${tipX},${AXIS_Y - FORK.spread} L${STONE_X - r - 2},${AXIS_Y} L${tipX},${AXIS_Y + FORK.spread}` }
    ],
    strike: `M${STONE_X - r},${AXIS_Y} a${r},${r} 0 1,0 ${2 * r},0 a${r},${r} 0 1,0 ${-2 * r},0Z`,
    strikeCls: 'stonefill',
    over: [],
    edge,
    drip,
    socket: [forkX, AXIS_Y],
    grip: { x: HANDLE_X - 4, y: AXIS_Y - 13, w: 104, h: 26 },
    tip: [round1(STONE_X + r + 28), AXIS_Y]
  };
}

registerWorkbenchShape({ id: 'slingshot', labelKey: 'COG.Workbench.Shape.slingshot', createTypes: ['weapon', 'attack'], tags: ['weapon.slingshot'], draw: drawSlingshot });
