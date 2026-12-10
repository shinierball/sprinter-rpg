/**
 * src/data/workbench/shapes/gear/mitt.mjs
 * The oven mitt (10.58 section 4): a quilted mitt, thumb up, 220 wide and centred at (320, 160), for a worn hand slot item. It is
 * checked before the shield, which takes every other hands slot item. One drawing for plated and cloth (the noun is Gloves).
 */
import { hasRuleFlag, RULE_FLAGS } from '../../../../utils/tag/tag-behaviour.mjs';
import { registerGearShape, slotOf } from './props.mjs';

const BODY = 'M210,290 V150 Q210,100 260,100 H380 Q430,100 430,150 V290Z';
const THUMB = 'M210,215 L150,175 Q138,160 152,142 L172,134 Q192,140 210,165Z';
const CUFF = Object.freeze({ x: 200, y: 268, w: 240, h: 36 });
/** The quilting: two diagonal lines each way across the back of the mitt. */
const QUILTING = Object.freeze([[250, 112, 210, 152], [330, 108, 210, 228], [430, 150, 350, 100], [430, 228, 290, 100]]);

registerGearShape({
  id: 'mitt',
  matches: (system) => slotOf(system) === 'hands' && hasRuleFlag(Array.isArray(system?.tags) ? system.tags : [], RULE_FLAGS.worn),
  draw() {
    return {
      body: [{ el: 'path', cls: 'cloth', d: THUMB }],
      strike: BODY,
      strikeCls: 'cloth',
      over: [
        ...QUILTING.map(([x1, y1, x2, y2]) => ({ el: 'line', cls: 'wrapline', x1, y1, x2, y2 })),
        { el: 'rect', cls: 'linen', x: CUFF.x, y: CUFF.y, width: CUFF.w, height: CUFF.h, rx: 6 }
      ],
      edge: [[210, 150], [220, 115], [260, 100], [380, 100], [420, 115], [430, 150]],
      drip: [[200, CUFF.y + CUFF.h], [440, CUFF.y + CUFF.h]],
      socket: [320, 150],
      grip: { ...CUFF },
      tip: [320, 200]
    };
  }
});
