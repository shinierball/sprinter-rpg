/**
 * src/data/workbench/shapes/mob/biped.mjs
 * The upright mob (10.62 section 4): two arms with a hand each, two legs, a head and a torso, on the contestant spot. Drawn for a
 * mob with a humanoid creature tag. Registered for the mob kind only.
 */
import { registerWorkbenchShape } from '../../registry.mjs';
import { MOB_BENCH_KEY } from '../../kinds/mob.mjs';
import { assembleFigure, figureCircle, figureEllipse, figureLine, figureShape, placerFor } from './figure.mjs';

const HANDS = Object.freeze([[412, 196], [228, 196]]);

registerWorkbenchShape({
  id: 'mob-biped',
  createTypes: [MOB_BENCH_KEY],
  tags: ['creature.humanoid', 'creature.goblin', 'creature.orc', 'creature.troll', 'creature.elf', 'creature.dwarf', 'creature.rat_kin', 'creature.undead'],
  draw(options = {}) {
    const t = placerFor(options.size);
    return assembleFigure(options, {
      t,
      headTop: 22,
      hands: HANDS,
      body: [
        figureLine(t, 'wrapline', [304, 215], [298, 298], 20),
        figureLine(t, 'wrapline', [336, 215], [342, 298], 20),
        figureLine(t, 'wrapline', [364, 120], HANDS[0], 16),
        figureLine(t, 'wrapline', [276, 120], HANDS[1], 16),
        figureShape(t, 'cloth', ['M', 272, 110, 'Q', 320, 98, 368, 110, 'L', 360, 215, 'Q', 320, 226, 280, 215, 'Z']),
        figureEllipse(t, 'plaster', 320, 56, 30, 34),
        figureCircle(t, 'face', 309, 52, 4),
        figureCircle(t, 'face', 331, 52, 4)
      ],
      strike: figureEllipse(t, 'cloth', 320, 160, 48, 38).d,
      strikeCls: 'cloth',
      edge: [t.p(...HANDS[0]), t.p(320, 175), t.p(...HANDS[1])],
      drip: [t.p(290, 240), t.p(350, 240)],
      socket: t.p(320, 125)
    });
  }
});
