/**
 * src/data/workbench/shapes/loot/box.mjs
 * The loot box (10.60 section 4.2): a crate with a lid and a bow, the front tinted by its tier (a built-in tier has a material of its
 * own, a homebrew one a neutral card). A box that is kept when empty has tape across the lid. Not registered: the box's loot kind
 * names it as its `fallbackShape`.
 */
import { LOOT_BOX_TIERS } from '../../../loot-box-tiers.mjs';
import { rectPath } from './props.mjs';

const FRONT = Object.freeze({ x: 220, y: 150, w: 200, h: 170 });
const LID = Object.freeze({ x: 200, y: 118, w: 240, h: 32 });
const BASE = Object.freeze({ x: 210, y: 320, w: 220, h: 20 });
const BOW = Object.freeze({ cx: 320, cy: 130 });
const RIBBON_W = 20;

/** The layer class of the front for a tier id: the tier's own material when it is built in, else a neutral card. */
const frontClass = (tier) => (Object.hasOwn(LOOT_BOX_TIERS, tier) ? `tier-${tier}` : 'stonefill');

export const LOOT_BOX = Object.freeze({
  id: 'box',
  tags: Object.freeze([]),
  /** @param {{ tier?: string, sealed?: boolean }} [options] */
  draw(options = {}) {
    return {
      body: [
        { el: 'rect', cls: 'wood', x: BASE.x, y: BASE.y, width: BASE.w, height: BASE.h, rx: 3 },
        { el: 'rect', cls: 'wood', x: LID.x, y: LID.y, width: LID.w, height: LID.h, rx: 4 }
      ],
      strike: rectPath(FRONT.x, FRONT.y, FRONT.w, FRONT.h),
      strikeCls: frontClass(String(options.tier ?? '')),
      over: [
        { el: 'rect', cls: 'ribbon', x: BOW.cx - RIBBON_W / 2, y: LID.y, width: RIBBON_W, height: FRONT.y + FRONT.h - LID.y },
        { el: 'path', cls: 'ribbon', d: `M${BOW.cx},${BOW.cy} L${BOW.cx - 36},${BOW.cy - 24} L${BOW.cx - 36},${BOW.cy + 8}Z M${BOW.cx},${BOW.cy} L${BOW.cx + 36},${BOW.cy - 24} L${BOW.cx + 36},${BOW.cy + 8}Z` },
        { el: 'circle', cls: 'goldfill', cx: BOW.cx, cy: BOW.cy, r: 9 },
        ...(options.sealed ? [
          { el: 'path', cls: 'linen', d: 'M230,118 L262,118 L212,150 L200,150 L200,138Z' },
          { el: 'path', cls: 'linen', d: 'M410,118 L440,118 L440,128 L398,150 L378,150Z' }
        ] : [])
      ],
      edge: [[LID.x, LID.y + LID.h], [LID.x + LID.w, LID.y + LID.h]],
      drip: [[FRONT.x, FRONT.y + FRONT.h], [FRONT.x + FRONT.w, FRONT.y + FRONT.h]],
      socket: [BOW.cx, BOW.cy],
      grip: { ...BASE },
      tip: [320, 60]
    };
  }
});
