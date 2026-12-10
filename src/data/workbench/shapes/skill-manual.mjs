/**
 * src/data/workbench/shapes/skill-manual.mjs
 * The Skill's fallback drawing (10.59 section 4.2): a dog-eared manual with a blank cover and a bookmark ribbon hanging out, a blank
 * cover (a Rank break's star is its clickable mark at the socket, not a sticker). Not registered: the Skill kind names it as its
 * `fallbackShape`, so a Skill neither drawing picks (a check or a passive Skill) is this one.
 */
import { round1 } from '../geometry.mjs';
import { rectPath } from './loot/props.mjs';

const COVER = Object.freeze({ x: 200, y: 70, w: 240, h: 190 });
const SPINE = Object.freeze({ x: 190, y: 70, w: 20, h: 190 });
/**
 * Where the Rank-break marks start: they march from here toward the spine (the grip), `SOCKET_SPACING` apart, on their own row
 * below the cover's top, so a Skill with several breaks keeps every mark off the spine.
 */
const SOCKET = Object.freeze({ x: 410, y: 160 });
const RIBBON = Object.freeze({ x: 350, y: COVER.y + COVER.h, drop: 40, w: 10 });
const DOG_EAR = 26;

export const SKILL_MANUAL = Object.freeze({
  id: 'skill-manual',
  tags: Object.freeze([]),
  draw() {
    return {
      body: [
        { el: 'rect', cls: 'wood', x: SPINE.x, y: SPINE.y, width: SPINE.w, height: SPINE.h, rx: 4 },
        { el: 'rect', cls: 'wood', x: RIBBON.x, y: RIBBON.y, width: RIBBON.w, height: RIBBON.drop, rx: 2 }
      ],
      strike: rectPath(COVER.x, COVER.y, COVER.w, COVER.h),
      strikeCls: 'linen',
      over: [
        // The folded corner (dog-ear), top right.
        { el: 'path', cls: 'woodline', d: `M${COVER.x + COVER.w - DOG_EAR},${COVER.y} L${COVER.x + COVER.w - DOG_EAR},${COVER.y + DOG_EAR} L${COVER.x + COVER.w},${COVER.y + DOG_EAR}` }
      ],
      edge: [[COVER.x + COVER.w, COVER.y], [COVER.x + COVER.w, COVER.y + COVER.h / 2], [COVER.x + COVER.w, COVER.y + COVER.h]],
      drip: [[COVER.x, COVER.y + COVER.h], [COVER.x + COVER.w, COVER.y + COVER.h]],
      socket: [SOCKET.x, SOCKET.y],
      grip: { ...SPINE },
      tip: [round1(RIBBON.x + RIBBON.w / 2), RIBBON.y + RIBBON.drop]
    };
  }
});
