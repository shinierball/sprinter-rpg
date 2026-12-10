/**
 * src/data/workbench/shapes/gear/patch.mjs
 * The patch (10.58 section 4): a sew-on patch with zigzag edges. Its noun is Patch.
 */
import { polygonPath, registerGearShape, slotOf } from './props.mjs';

const LEFT = 190;
const RIGHT = 450;
const TOP = 60;
const BOTTOM = 270;
const TEETH = 10;
const DEPTH = 14;

/** Points along one side, alternating between the edge and `DEPTH` inside it. */
const zigzag = (fromX, fromY, toX, toY) => Array.from({ length: TEETH + 1 }, (_, i) => {
  const t = i / TEETH;
  const inset = i % 2 ? DEPTH : 0;
  const dx = toX === fromX ? (fromX < 320 ? inset : -inset) : 0;
  const dy = toY === fromY ? (fromY < 160 ? inset : -inset) : 0;
  return [Math.round(fromX + (toX - fromX) * t + dx), Math.round(fromY + (toY - fromY) * t + dy)];
});
const OUTLINE = [
  ...zigzag(LEFT, TOP, RIGHT, TOP), ...zigzag(RIGHT, TOP, RIGHT, BOTTOM).slice(1),
  ...zigzag(RIGHT, BOTTOM, LEFT, BOTTOM).slice(1), ...zigzag(LEFT, BOTTOM, LEFT, TOP).slice(1)
];
const STITCH = Object.freeze({ x: 214, y: 84, w: 212, h: 162 });

registerGearShape({
  id: 'patch',
  matches: (system) => slotOf(system) === 'patch',
  draw() {
    return {
      body: [],
      strike: polygonPath(OUTLINE),
      strikeCls: 'cloth',
      over: [{ el: 'rect', cls: 'linen', x: STITCH.x, y: STITCH.y, width: STITCH.w, height: STITCH.h, rx: 6 }],
      edge: [[LEFT, TOP], [320, TOP], [RIGHT, TOP], [RIGHT, BOTTOM]],
      drip: [[LEFT, BOTTOM], [320, BOTTOM], [RIGHT, BOTTOM]],
      socket: [320, 165],
      grip: { ...STITCH },
      tip: [320, 165]
    };
  }
});
