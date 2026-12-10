/**
 * src/data/workbench/shapes/gear/shield.mjs
 * The dustbin lid (10.58 section 4): a circle of radius 150 at (320, 160) with a dish pressed into it, a strap across it and a boss
 * at its middle. Every hands slot item the mitt and the lantern did not take.
 */
import { arcPoints, circlePath, registerGearShape, slotOf } from './props.mjs';

const CENTRE = Object.freeze({ x: 320, y: 160 });
const RADIUS = 150;
const DISH_RADIUS = 120;
const BOSS_RADIUS = 18;
const STRAP = Object.freeze({ x: 250, y: 148, w: 140, h: 24 });
const RIM_POINTS = 12;

registerGearShape({
  id: 'shield',
  matches: (system) => slotOf(system) === 'hands',
  draw() {
    return {
      body: [],
      strike: circlePath(CENTRE.x, CENTRE.y, RADIUS),
      strikeCls: 'steel',
      over: [
        { el: 'path', cls: 'stonefill', d: circlePath(CENTRE.x, CENTRE.y, DISH_RADIUS) },
        { el: 'rect', cls: 'wood', x: STRAP.x, y: STRAP.y, width: STRAP.w, height: STRAP.h, rx: 8 },
        { el: 'circle', cls: 'goldfill', cx: CENTRE.x, cy: CENTRE.y, r: BOSS_RADIUS }
      ],
      edge: arcPoints(CENTRE.x, CENTRE.y, RADIUS, 180, 360, RIM_POINTS),
      drip: arcPoints(CENTRE.x, CENTRE.y, RADIUS, 180, 0, RIM_POINTS),
      socket: [CENTRE.x, CENTRE.y],
      grip: { ...STRAP },
      tip: [CENTRE.x, 100]
    };
  }
});
