/**
 * src/data/workbench/shapes/mob/blob.mjs
 * The limbless mob (10.62 section 4): a mound with two eyes and a few bubbles, a bump at each side for a hand, on the contestant
 * spot. Drawn for a mob with an ooze or elemental creature tag. Registered for the mob kind only.
 */
import { registerWorkbenchShape } from '../../registry.mjs';
import { MOB_BENCH_KEY } from '../../kinds/mob.mjs';
import { assembleFigure, figureCircle, figureEllipse, figureShape, placerFor } from './figure.mjs';

const BUMPS = Object.freeze([[430, 270], [210, 270]]);

registerWorkbenchShape({
  id: 'mob-blob',
  createTypes: [MOB_BENCH_KEY],
  tags: ['creature.ooze', 'creature.elemental'],
  draw(options = {}) {
    const t = placerFor(options.size);
    return assembleFigure(options, {
      t,
      headTop: 130,
      hands: BUMPS,
      skin: 'liquid',
      body: [
        figureShape(t, 'liquid', ['M', 200, 300, 'Q', 196, 140, 320, 130, 'Q', 444, 140, 440, 300, 'Q', 320, 314, 200, 300, 'Z']),
        figureEllipse(t, 'glass', 262, 172, 22, 12),
        figureCircle(t, 'linen', 290, 190, 16),
        figureCircle(t, 'linen', 350, 190, 16),
        figureCircle(t, 'face', 294, 192, 6),
        figureCircle(t, 'face', 354, 192, 6),
        figureCircle(t, 'glass', 240, 250, 9),
        figureCircle(t, 'glass', 400, 262, 7)
      ],
      strike: figureEllipse(t, 'liquid', 320, 215, 60, 50).d,
      strikeCls: 'liquid',
      edge: [t.p(...BUMPS[0]), t.p(320, 250), t.p(...BUMPS[1])],
      drip: [t.p(270, 290), t.p(370, 290)],
      socket: t.p(320, 235)
    });
  }
});
