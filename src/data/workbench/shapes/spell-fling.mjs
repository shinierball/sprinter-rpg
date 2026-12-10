/**
 * src/data/workbench/shapes/spell-fling.mjs
 * A spell that rolls an attack is drawn as an open cartoon hand flinging a wobbly comet (10.59 section 4.1). Registered for the spell;
 * picked by `matches`. `far` moves the comet's head right, `heavy` draws a bigger head, `charged` adds three mana sparks over the cuff.
 */
import { registerWorkbenchShape } from '../registry.mjs';
import { CUFF, RING, handLayers } from './spell-hand.mjs';

const TAIL_FROM = Object.freeze([240, 160]);
const HEAD = Object.freeze({ y: 160, nearX: 518, farX: 578, radius: 18, heavyRadius: 26 });
/** The comet's upper arc (the elements burn along it), ending short of the head. */
const ARC = Object.freeze([[240, 140], [330, 120], [420, 128], [490, 146]]);
const UNDER = Object.freeze([[260, 180], [340, 192], [420, 190]]);

function drawFling(options = {}) {
  const hx = options.far ? HEAD.farX : HEAD.nearX;
  const r = options.heavy ? HEAD.heavyRadius : HEAD.radius;
  const hand = handLayers(options);
  return {
    body: [...hand.body, { el: 'circle', cls: 'goldfill', cx: hx, cy: HEAD.y, r }],
    strike: `M${TAIL_FROM.join(',')} C300,110 420,118 ${hx},${HEAD.y - r} L${hx},${HEAD.y + r} C420,202 300,210 ${TAIL_FROM.join(',')}Z`,
    strikeCls: 'goldfill',
    over: hand.over,
    edge: ARC.map((point) => [...point]),
    drip: [...UNDER.map((point) => [...point]), [hx - r, HEAD.y + r - 6]],
    socket: [...RING],
    grip: { ...CUFF },
    tip: [hx, HEAD.y]
  };
}

registerWorkbenchShape({
  id: 'spell-fling',
  labelKey: 'COG.Workbench.Spell.Shape.Fling',
  createTypes: ['spell'],
  matches: (system) => system?.checkType === 'attack',
  draw: drawFling
});
