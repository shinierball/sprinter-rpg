/**
 * src/data/workbench/shapes/mob/flyer.mjs
 * The winged mob (10.62 section 4): a body with two spread wings, a head and beak, hovering a hand's width over the contestant spot
 * (a dashed shadow marks the spot under it). Its talons are its hands. Drawn for a mob with an avian or fairy creature tag.
 * Registered for the mob kind only.
 */
import { registerWorkbenchShape } from '../../registry.mjs';
import { MOB_BENCH_KEY } from '../../kinds/mob.mjs';
import { assembleFigure, figureCircle, figureEllipse, figureLine, figureShape, placerFor } from './figure.mjs';

/** How far the figure hovers over the spot, in drawing units at scale 1. */
const HOVER = 26;
const up = (y) => y - HOVER;
const TALONS = Object.freeze([[342, up(266)], [298, up(266)]]);

/** A wing as a path at the left, and the same wing mirrored about the figure's axis. */
const WING = Object.freeze(['M', 296, up(150), 'Q', 190, up(40), 100, up(70), 'Q', 120, up(130), 150, up(160), 'Q', 220, up(190), 300, up(190), 'Z']);
const mirrored = (wing) => wing.map((value, i) => (typeof value === 'number' && wing.slice(0, i).filter((v) => typeof v === 'number').length % 2 === 0 ? 640 - value : value));

registerWorkbenchShape({
  id: 'mob-flyer',
  createTypes: [MOB_BENCH_KEY],
  tags: ['creature.avian', 'creature.fairy'],
  draw(options = {}) {
    const t = placerFor(options.size);
    return assembleFigure(options, {
      t,
      headTop: up(66),
      hands: TALONS,
      skin: 'goldfill',
      shadow: [figureEllipse(t, 'shadow', 320, 312, 60, 9)],
      body: [
        figureShape(t, 'linen', WING),
        figureShape(t, 'linen', mirrored(WING)),
        figureLine(t, 'wrapline', [334, up(228)], TALONS[0], 6),
        figureLine(t, 'wrapline', [306, up(228)], TALONS[1], 6),
        figureEllipse(t, 'wool', 320, up(170), 40, 62),
        figureEllipse(t, 'linen', 320, up(185), 22, 40),
        figureEllipse(t, 'wool', 320, up(92), 24, 26),
        figureCircle(t, 'face', 310, up(86), 4),
        figureCircle(t, 'face', 330, up(86), 4)
      ],
      strike: figureShape(t, 'goldfill', ['M', 306, up(96), 'L', 334, up(96), 'L', 320, up(124), 'Z']).d,
      strikeCls: 'goldfill',
      edge: [t.p(...TALONS[0]), t.p(320, up(200)), t.p(...TALONS[1])],
      drip: [t.p(300, up(240)), t.p(340, up(240))],
      socket: t.p(320, up(160))
    });
  }
});
