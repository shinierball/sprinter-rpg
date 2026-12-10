/**
 * src/data/workbench/shapes/mob/beast.mjs
 * The four-legged mob (10.62 section 4): a long body on four legs, a head forward with ears and a snout, and a tail, on the
 * contestant spot. Its front paws are its hands. Drawn for a mob with an animal creature tag. Registered for the mob kind only.
 */
import { registerWorkbenchShape } from '../../registry.mjs';
import { MOB_BENCH_KEY } from '../../kinds/mob.mjs';
import { assembleFigure, figureCircle, figureEllipse, figureLine, figureShape, placerFor } from './figure.mjs';

const PAWS = Object.freeze([[388, 296], [352, 296]]);

registerWorkbenchShape({
  id: 'mob-beast',
  createTypes: [MOB_BENCH_KEY],
  tags: ['creature.animal', 'creature.beast', 'creature.dog', 'creature.feline', 'creature.reptile'],
  draw(options = {}) {
    const t = placerFor(options.size);
    return assembleFigure(options, {
      t,
      headTop: 84,
      hands: PAWS,
      skin: 'wool',
      body: [
        figureLine(t, 'wrapline', [262, 235], [258, 298], 16),
        figureLine(t, 'wrapline', [292, 238], [296, 298], 16),
        figureLine(t, 'wrapline', [352, 238], PAWS[1], 16),
        figureLine(t, 'wrapline', [382, 235], PAWS[0], 16),
        figureShape(t, 'wool', ['M', 224, 176, 'Q', 168, 172, 178, 106, 'Q', 200, 150, 236, 204, 'Z']),
        figureEllipse(t, 'wool', 320, 195, 105, 52),
        figureShape(t, 'wool', ['M', 410, 124, 'L', 418, 84, 'L', 438, 122, 'Z']),
        figureEllipse(t, 'wool', 432, 150, 40, 34),
        figureEllipse(t, 'plaster', 466, 160, 18, 13),
        figureCircle(t, 'face', 440, 142, 4)
      ],
      strike: figureEllipse(t, 'wool', 432, 150, 40, 34).d,
      strikeCls: 'wool',
      edge: [t.p(474, 166), t.p(440, 190), t.p(...PAWS[0])],
      drip: [t.p(280, 255), t.p(360, 255)],
      socket: t.p(320, 165)
    });
  }
});
