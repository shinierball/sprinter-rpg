/**
 * src/data/workbench/shapes/gear/ring.mjs
 * The ring (10.58 section 4): seen from the side, a band of outer radius 110 at (320, 190) with a setting at (320, 80).
 */
import { arcPoints, circlePath, polygonPath, registerGearShape, slotOf } from './props.mjs';

const BAND = Object.freeze({ cx: 320, cy: 190, outer: 110, inner: 86 });
const SETTING = Object.freeze({ x: 296, y: 66, w: 48, h: 28 });
const STONE = [[320, 52], [338, 74], [320, 96], [302, 74]];
const SHANK = Object.freeze({ x: 290, y: 282, w: 60, h: 18 });
const RIM_POINTS = 10;

registerGearShape({
  id: 'ring',
  matches: (system) => slotOf(system) === 'accessory',
  draw() {
    return {
      body: [],
      // The outer circle clockwise and the inner anticlockwise: the nonzero fill rule leaves the finger hole empty.
      strike: `${circlePath(BAND.cx, BAND.cy, BAND.outer)} ${circlePath(BAND.cx, BAND.cy, BAND.inner, true)}`,
      strikeCls: 'goldfill',
      over: [
        { el: 'rect', cls: 'goldfill', x: SETTING.x, y: SETTING.y, width: SETTING.w, height: SETTING.h, rx: 6 },
        { el: 'path', cls: 'glass', d: polygonPath(STONE) }
      ],
      edge: arcPoints(BAND.cx, BAND.cy, BAND.outer, 180, 360, RIM_POINTS),
      drip: arcPoints(BAND.cx, BAND.cy, BAND.outer, 180, 0, RIM_POINTS),
      socket: [320, 80],
      grip: { ...SHANK },
      tip: [BAND.cx, BAND.cy]
    };
  }
});
