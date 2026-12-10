/**
 * src/data/workbench/shapes/shrine.mjs
 * The network shrine (10.61 section 4.1): a three-step plinth and an idol whose head is a television set. The deity Workbench's
 * fallback drawing (not registered: the deity kind names it as its `fallbackShape`). The steps, the robe, the screen head, the
 * antennae and the face; `options.frown` turns the mouth down and `options.bare` sets an empty plate on the altar. The anchors are
 * final and no option moves them: tier gifts stand along `drip` (the steps), offerings on `edge` (the altar top), the god's own boon and smite at `socket`
 * (the idol's hands), patronage above the antennae at `tip`, and rival tags hang from `grip` (the plinth's base).
 */
const STEPS = Object.freeze([
  { x: 150, y: 300, width: 340, height: 28 },
  { x: 190, y: 272, width: 260, height: 28 },
  { x: 230, y: 244, width: 180, height: 28 }
]);
const ROBE = Object.freeze({ x: 292, y: 150, width: 56, height: 94 });
const HEAD = Object.freeze({ x: 266, y: 70, width: 108, height: 80, rx: 10 });
/** The antennae: from the head's top to their tips. */
const ANTENNAE = Object.freeze([[300, 70, 280, 38], [340, 70, 362, 38]]);

/** One lane per step, lowest first: the places a tier's gift boxes stand on (the top step's two sides of the robe). A gift's `lane` is its tier minus one. */
const STEP_LANES = Object.freeze([
  Object.freeze([160, 200, 240, 280, 320, 360, 400, 440, 480].map((x) => Object.freeze([x, 300]))),
  Object.freeze([200, 236, 272, 368, 404, 440].map((x) => Object.freeze([x, 272]))),
  Object.freeze([246, 274, 366, 394].map((x) => Object.freeze([x, 244])))
]);

/** The face: two eyes and a mouth, smiling or (with a rival) frowning. */
const EYES = Object.freeze([[300, 104], [340, 104]]);
const EYE_RADIUS = 5;
const MOUTH = Object.freeze({ smile: 'M300 128 Q320 140 340 128', frown: 'M300 136 Q320 124 340 136' });
/** The empty plate of a god that asks for nothing: on the altar, under the idol. */
const PLATE = Object.freeze({ cx: 320, cy: 236, r: 18 });

export const SHRINE_SHAPE = Object.freeze({
  id: 'shrine',
  tags: Object.freeze([]),
  /** @param {{ frown?: boolean, bare?: boolean }} [options] read by the full drawing */
  draw(options = {}) {
    return {
      body: [
        ...STEPS.slice(0, 2).map((step) => ({ el: 'rect', cls: 'stonefill', ...step })),
        { el: 'rect', cls: 'wood', ...ROBE },
        { el: 'rect', cls: 'screen', ...HEAD },
        ...ANTENNAE.map(([x1, y1, x2, y2]) => ({ el: 'line', cls: 'steel', x1, y1, x2, y2 })),
        ...EYES.map(([cx, cy]) => ({ el: 'circle', cls: 'face', cx, cy, r: EYE_RADIUS })),
        { el: 'path', cls: 'string', d: options.frown ? MOUTH.frown : MOUTH.smile }
      ],
      // The top step, which is the altar.
      strike: `M${STEPS[2].x},${STEPS[2].y} h${STEPS[2].width} v${STEPS[2].height} h-${STEPS[2].width}Z`,
      strikeCls: 'stonefill',
      over: options.bare ? [{ el: 'circle', cls: 'linen', ...PLATE }] : [],
      edge: [[238, 244], [402, 244]],
      drip: [[160, 300], [226, 300], [226, 272], [266, 272], [266, 244], [374, 244], [414, 244], [414, 272], [480, 272], [480, 300]],
      lanes: STEP_LANES,
      socket: [320, 196],
      grip: { x: 150, y: 328, w: 340, h: 24 },
      tip: [320, 18]
    };
  }
});
