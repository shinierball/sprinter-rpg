/**
 * src/data/workbench/shapes/loot/treasure-chest.mjs
 * The treasure chest (10.60 section 4.2): an iron-banded chest with a domed lid and a lock plate. The one registered loot drawing: it
 * is picked by the `container.chest` tag on any loot create type or on gear, whatever window the draft is in. Its id is
 * `treasure-chest` (the torso slot's breastplate takes `chest`), and ids are permanent (a custom tag may store one).
 */
import { LOOT_CREATE_TYPES } from '../../../builders/loot-create-types.mjs';
import { registerWorkbenchShape } from '../../registry.mjs';
import { rectPath } from './props.mjs';

const FRONT = Object.freeze({ x: 180, y: 150, w: 280, h: 150 });
const BAND_W = 20;
const BANDS = Object.freeze([215, 405]);
const LOCK = Object.freeze({ x: 300, y: 190, w: 40, h: 40 });
const HANDLE = Object.freeze({ x: 160, y: 200, w: 20, h: 30 });
const LID = 'M180,150 L180,120 Q320,70 460,120 L460,150Z';

registerWorkbenchShape({
  id: 'treasure-chest',
  labelKey: 'COG.Workbench.Shape.treasure-chest',
  tags: ['container.chest'],
  createTypes: [...LOOT_CREATE_TYPES, 'gear'],
  draw() {
    return {
      body: [
        { el: 'rect', cls: 'wood', x: HANDLE.x, y: HANDLE.y, width: HANDLE.w, height: HANDLE.h, rx: 6 },
        { el: 'path', cls: 'wood', d: LID }
      ],
      strike: rectPath(FRONT.x, FRONT.y, FRONT.w, FRONT.h),
      strikeCls: 'wood',
      over: [
        ...BANDS.flatMap((x) => [{ el: 'rect', cls: 'steel', x, y: FRONT.y, width: BAND_W, height: FRONT.h }]),
        { el: 'rect', cls: 'goldfill', x: LOCK.x, y: LOCK.y, width: LOCK.w, height: LOCK.h, rx: 5 }
      ],
      edge: [[FRONT.x, FRONT.y], [FRONT.x + FRONT.w, FRONT.y]],
      drip: [[FRONT.x, FRONT.y + FRONT.h], [FRONT.x + FRONT.w, FRONT.y + FRONT.h]],
      socket: [LOCK.x + LOCK.w / 2, LOCK.y + LOCK.h / 2],
      grip: { ...HANDLE },
      tip: [320, 90]
    };
  }
});
