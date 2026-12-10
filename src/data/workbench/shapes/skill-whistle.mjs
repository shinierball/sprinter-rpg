/**
 * src/data/workbench/shapes/skill-whistle.mjs
 * A technique is drawn as a clipboard with three scribbled plays (crosses and circles) and a coach's whistle on a lanyard
 * (10.59 section 4.2). Registered for the Skill; picked by `skillRoleOf`.
 */
import { skillRoleOf } from '../../../utils/skill/skill-role.mjs';
import { registerWorkbenchShape } from '../registry.mjs';
import { rectPath } from './loot/props.mjs';

const BOARD = Object.freeze({ x: 210, y: 60, w: 200, h: 240 });
const CLIP = Object.freeze({ x: 270, y: 44, w: 80, h: 28 });
const PLAYS = Object.freeze([
  { x1: 240, y1: 110, x2: 270, y2: 140 },
  { x1: 240, y1: 140, x2: 270, y2: 110 },
  { x1: 340, y1: 125, x2: 380, y2: 125 }
]);
const CIRCLES = Object.freeze([[300, 190, 12], [350, 220, 12]]);
const WHISTLE = Object.freeze({ cx: 470, cy: 240, r: 22, mouthX: 508, peaY: 240 });
const LANYARD = Object.freeze({ from: [350, 56], via: [470, -10], to: [WHISTLE.cx, WHISTLE.cy - WHISTLE.r] });

function drawWhistle() {
  return {
    body: [
      { el: 'path', cls: 'woodline', d: `M${LANYARD.from.join(',')} Q${LANYARD.via.join(',')} ${LANYARD.to.join(',')}` },
      { el: 'rect', cls: 'wood', x: CLIP.x, y: CLIP.y, width: CLIP.w, height: CLIP.h, rx: 6 }
    ],
    strike: rectPath(BOARD.x, BOARD.y + CLIP.h / 2, BOARD.w, BOARD.h - CLIP.h / 2),
    strikeCls: 'linen',
    over: [
      ...PLAYS.map((line) => ({ el: 'line', cls: 'woodline', ...line })),
      ...CIRCLES.map(([cx, cy, r]) => ({ el: 'circle', cls: 'woodline', cx, cy, r })),
      { el: 'circle', cls: 'goldfill', cx: WHISTLE.cx, cy: WHISTLE.cy, r: WHISTLE.r },
      { el: 'rect', cls: 'goldfill', x: WHISTLE.cx, y: WHISTLE.cy - 10, width: WHISTLE.mouthX - WHISTLE.cx, height: 20, rx: 4 }
    ],
    edge: [[BOARD.x, BOARD.y + CLIP.h / 2], [BOARD.x + BOARD.w / 2, BOARD.y + CLIP.h / 2], [BOARD.x + BOARD.w, BOARD.y + CLIP.h / 2]],
    drip: [[BOARD.x, BOARD.y + BOARD.h], [BOARD.x + BOARD.w, BOARD.y + BOARD.h]],
    socket: [WHISTLE.cx - 6, WHISTLE.peaY - 4],
    grip: { x: 300, y: LANYARD.via[1] + 10, w: 40, h: 40 },
    tip: [WHISTLE.mouthX, WHISTLE.cy]
  };
}

registerWorkbenchShape({
  id: 'skill-whistle',
  labelKey: 'COG.Workbench.Skill.Shape.Whistle',
  createTypes: ['skill'],
  matches: (system) => skillRoleOf(system) === 'technique',
  draw: drawWhistle
});
