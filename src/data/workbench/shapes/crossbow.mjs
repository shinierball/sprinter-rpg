/**
 * src/data/workbench/shapes/crossbow.mjs
 * The crossbow: a stock, a bowed prod across its front and a bolt laid on it. A heavier head thickens the prod and the bolt's
 * head; a crossbow's grip and length are fixed, so two-handed and reach change nothing here.
 */
import { AXIS_Y, round1 } from '../geometry.mjs';
import { registerWorkbenchShape } from '../registry.mjs';

const STOCK = Object.freeze({ x: 130, length: 320, thick: 18 });
const PROD = Object.freeze({ x: 420, top: 44, bottom: 276, bow: 40 });
const BOLT = Object.freeze({ tail: 300, lift: 14 });
const LIMB_WIDTH = Object.freeze({ plain: 8, heavy: 13 });
const HEAD_SCALE_HEAVY = 1.35;

function drawCrossbow(options = {}) {
  const width = options.heavy ? LIMB_WIDTH.heavy : LIMB_WIDTH.plain;
  const scale = options.heavy ? HEAD_SCALE_HEAVY : 1;
  const ax = PROD.x + 40;
  const by = AXIS_Y - BOLT.lift;
  const nockX = STOCK.x + 200;
  return {
    body: [
      { el: 'rect', cls: 'wood', x: STOCK.x, y: AXIS_Y - STOCK.thick / 2, width: STOCK.length, height: STOCK.thick, rx: 5 },
      { el: 'path', cls: 'woodline', strokeWidth: width, d: `M${PROD.x},${PROD.top} Q${PROD.x + 2 * PROD.bow},${AXIS_Y} ${PROD.x},${PROD.bottom}` },
      { el: 'path', cls: 'string', d: `M${PROD.x},${PROD.top} L${nockX},${AXIS_Y} L${PROD.x},${PROD.bottom}` },
      { el: 'line', cls: 'woodline', strokeWidth: 3, x1: BOLT.tail, y1: by, x2: ax, y2: by },
      { el: 'rect', cls: 'goldfill', x: STOCK.x + 150, y: AXIS_Y + STOCK.thick / 2, width: 10, height: 22, rx: 2 }
    ],
    strike: `M${ax - 4},${round1(by - 9 * scale)} L${round1(ax + 28 * scale)},${by} L${ax - 4},${round1(by + 9 * scale)} L${ax + 4},${by}Z`,
    over: [],
    edge: [[ax - 40, by - 3], [ax - 4, by - 7 * scale], [ax + 24 * scale, by - 2]],
    drip: [[ax - 30, by + 3], [ax + 4, by + 7 * scale]],
    socket: [STOCK.x + 110, AXIS_Y],
    grip: { x: STOCK.x, y: AXIS_Y - 14, w: 100, h: 52 },
    tip: [round1(ax + 28 * scale + 28), by]
  };
}

registerWorkbenchShape({ id: 'crossbow', labelKey: 'COG.Workbench.Shape.crossbow', createTypes: ['weapon', 'attack'], tags: ['weapon.crossbow'], draw: drawCrossbow });
