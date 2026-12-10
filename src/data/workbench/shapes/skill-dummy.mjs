/**
 * src/data/workbench/shapes/skill-dummy.mjs
 * A Skill that rolls an attack (role weapon or attack) is drawn as a straw practice dummy on a post with a target painted on its chest
 * (10.59 section 4.2): "training" is what a Skill is, so a Longsword Skill is the dummy, not the sword. Registered for the Skill; picked by `skillRoleOf`.
 */
import { skillRoleOf } from '../../../utils/skill/skill-role.mjs';
import { round1 } from '../geometry.mjs';
import { registerWorkbenchShape } from '../registry.mjs';

const SACK = Object.freeze({ cx: 320, cy: 150, rx: 70, ry: 90 });
const HEAD = Object.freeze({ cx: 320, cy: 40, r: 30 });
const POST = Object.freeze({ x: 305, y: 240, w: 30, h: 90 });
const ARMS = Object.freeze([[250, 120, 180, 150], [390, 120, 460, 150]]);
const BULLSEYE = Object.freeze({ cx: 320, cy: 150, rings: [34, 22, 10] });
const EYE = Object.freeze([310, 36]);

function drawDummy() {
  return {
    body: [
      { el: 'rect', cls: 'wood', x: POST.x, y: POST.y, width: POST.w, height: POST.h, rx: 3 },
      { el: 'circle', cls: 'linen', cx: HEAD.cx, cy: HEAD.cy, r: HEAD.r },
      ...ARMS.map(([x1, y1, x2, y2]) => ({ el: 'line', cls: 'wrapline', x1, y1, x2, y2 }))
    ],
    strike: `M${SACK.cx - SACK.rx},${SACK.cy} a${SACK.rx},${SACK.ry} 0 1,0 ${2 * SACK.rx},0 a${SACK.rx},${SACK.ry} 0 1,0 ${-2 * SACK.rx},0Z`,
    strikeCls: 'linen',
    over: [
      ...BULLSEYE.rings.map((r, i) => ({ el: 'circle', cls: i % 2 === 0 ? 'woodline' : 'goldfill', cx: BULLSEYE.cx, cy: BULLSEYE.cy, r })),
      { el: 'circle', cls: 'wood', cx: EYE[0], cy: EYE[1], r: 3 }
    ],
    edge: [[ARMS[0][2], ARMS[0][3]], [ARMS[0][0], ARMS[0][1]], [ARMS[1][0], ARMS[1][1]], [ARMS[1][2], ARMS[1][3]]],
    drip: [[SACK.cx - 40, round1(SACK.cy + SACK.ry - 12)], [SACK.cx + 40, round1(SACK.cy + SACK.ry - 12)]],
    socket: [...EYE],
    grip: { ...POST },
    tip: [BULLSEYE.cx, BULLSEYE.cy]
  };
}

registerWorkbenchShape({
  id: 'skill-dummy',
  labelKey: 'COG.Workbench.Skill.Shape.Dummy',
  createTypes: ['skill'],
  matches: (system) => ['weapon', 'attack'].includes(skillRoleOf(system)),
  draw: drawDummy
});
