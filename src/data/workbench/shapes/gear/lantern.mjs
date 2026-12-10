/**
 * src/data/workbench/shapes/gear/lantern.mjs
 * The camping lantern (10.58 section 4): a body 140 x 180 from (250, 90) under a ring handle, a glass window in its front. A hands
 * slot item that sheds light. Checked before the shield.
 */
import { hasLight, registerGearShape, slotOf } from './props.mjs';

const BODY = Object.freeze({ x: 250, y: 90, w: 140, h: 180 });
const WINDOW = Object.freeze({ x: 270, y: 112, w: 100, h: 136 });
const CAP_H = 18;
const HANDLE = Object.freeze({ x: 290, y: 30, w: 60, h: 60 });

registerGearShape({
  id: 'lantern',
  matches: (system) => slotOf(system) === 'hands' && hasLight(system),
  draw() {
    return {
      body: [{ el: 'path', cls: 'woodline', d: `M${HANDLE.x},${BODY.y} Q320,${HANDLE.y - 30} ${HANDLE.x + HANDLE.w},${BODY.y}`, strokeWidth: 6 }],
      strike: `M${BODY.x},${BODY.y} h${BODY.w} v${BODY.h} h${-BODY.w}Z`,
      strikeCls: 'steel',
      over: [
        { el: 'rect', cls: 'glass', x: WINDOW.x, y: WINDOW.y, width: WINDOW.w, height: WINDOW.h, rx: 6 },
        { el: 'rect', cls: 'wood', x: BODY.x - 8, y: BODY.y - CAP_H / 2, width: BODY.w + 16, height: CAP_H, rx: 5 },
        { el: 'rect', cls: 'wood', x: BODY.x - 8, y: BODY.y + BODY.h - CAP_H / 2, width: BODY.w + 16, height: CAP_H, rx: 5 }
      ],
      edge: [[BODY.x, BODY.y], [BODY.x + BODY.w, BODY.y]],
      drip: [[BODY.x, BODY.y + BODY.h], [BODY.x + BODY.w, BODY.y + BODY.h]],
      socket: [320, BODY.y],
      grip: { ...HANDLE },
      tip: [320, 180]
    };
  }
});
