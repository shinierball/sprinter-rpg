/**
 * src/data/workbench/shapes/mob/costume.mjs
 * The mob's fallback drawing (10.62 section 4): a contestant in a lumpy monster suit with a zip up the back, standing on a
 * numbered contestant spot. Not registered: it is the mob kind's `fallbackShape`, drawn for any mob no registered creature drawing
 * picks (a mob with no creature type). The size, the Health Bar strip, the held props and the hands are the shared figure's.
 */
import { assembleFigure, figureCircle, figureEllipse, figureLine, placerFor } from './figure.mjs';

const ARMS = Object.freeze([[[394, 170], [434, 214]], [[246, 170], [206, 214]]]);

export const COSTUME_SHAPE = Object.freeze({
  id: 'mob-costume',
  tags: Object.freeze([]),
  /** @param {{ size?: string, bars?: number, held?: object, boss?: boolean, attackClass?: string }} [options] what the draft says that changes the drawing */
  draw(options = {}) {
    const t = placerFor(options.size);
    return assembleFigure(options, {
      t,
      headTop: 94,
      hands: ARMS.map(([, hand]) => hand),
      body: [
        ...ARMS.map(([shoulder, hand]) => figureLine(t, 'wrapline', shoulder, hand, 14)),
        figureEllipse(t, 'cloth', 320, 180, 78, 96),
        figureEllipse(t, 'face', 320, 118, 28, 24),
        figureCircle(t, 'linen', 308, 114, 5),
        figureCircle(t, 'linen', 332, 114, 5)
      ],
      strike: figureEllipse(t, 'cloth', 320, 210, 50, 40).d,
      strikeCls: 'cloth',
      over: [figureLine(t, 'woodline', [320, 140], [320, 266], 3)],
      edge: [t.p(...ARMS[0][1]), t.p(320, 200), t.p(...ARMS[1][1])],
      drip: [t.p(270, 280), t.p(370, 280)],
      socket: t.p(320, 130)
    });
  }
});
