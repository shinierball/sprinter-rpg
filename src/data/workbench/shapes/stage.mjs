/**
 * src/data/workbench/shapes/stage.mjs
 * The audition stage (10.61 section 4.2): a bare stage with a stool, a mic stand, a lighting truss and a curtain at each side. The
 * patron Workbench's fallback drawing (not registered: the patron kind names it as its `fallbackShape`). The anchors are final: the
 * patron's parts use only `grip` (the velvet rope, where access passes hang). The options draw on top and move no anchor: a cone of
 * light from the truss onto the stool per performance Skill (at most `PATRON_SPOTLIGHT_MAX`), a cue card on the stage front per
 * mentored Skill (at most `PATRON_CUE_MAX`), a winged fairy in the right wing (else a wall phone) and a headshot in the frame on
 * the stool (else the frame stands empty).
 */
const FLOOR = Object.freeze({ x: 60, y: 280, width: 520, height: 40 });
const CURTAINS = Object.freeze(['M60 -20 L120 -20 Q100 140 120 280 L60 280 Z', 'M580 -20 L520 -20 Q540 140 520 280 L580 280 Z']);
const STOOL = Object.freeze({ x: 300, y: 230, width: 40, height: 50 });
const MIC = Object.freeze({ x1: 360, y1: 280, x2: 360, y2: 170, head: { cx: 360, cy: 166, r: 6 } });
const TRUSS = Object.freeze({ x1: 140, y1: 10, x2: 500, y2: 10 });
/** Drawing caps: more Skills than this are still the patron's, the picture just stops adding to the stage. */
const PATRON_SPOTLIGHT_MAX = 4;
const PATRON_CUE_MAX = 6;
/** A cone's width at the truss, and where it lands on the stool's top. */
const CONE_HALF_WIDTH = 6;
const CONE_LANDING = Object.freeze({ left: 300, right: 340, y: 230 });
/** Cue cards stand on the stage front, right of the rope (which ends at x 230): the first card's left edge, the step, the card. */
const CUE_CARD = Object.freeze({ x: 250, y: 296, step: 30, width: 20, height: 16 });
/** The headshot frame on the stool (around `socket`), and the head and shoulders a linked NPC shows in it. */
const FRAME = Object.freeze({ x: 304, y: 194, width: 32, height: 32, rx: 3 });
const HEADSHOT = Object.freeze({ head: { cx: 320, cy: 206, r: 6 }, shoulders: 'M308 226 Q320 212 332 226 Z' });
/** The fairy at `tip`: a body and two wings; the wall phone that stands in for it: a handset and its button. */
const FAIRY = Object.freeze({ body: { cx: 548, cy: 170, r: 5 }, wings: ['M548 170 Q530 148 536 166 Z', 'M548 170 Q566 148 560 166 Z'] });
const PHONE = Object.freeze({ set: { x: 540, y: 156, width: 16, height: 28, rx: 3 }, button: { cx: 548, cy: 176, r: 2 } });

/** The cone `index` of `count` from the truss: its truss points are spread evenly along the truss. */
function spotlightCone(index, count) {
  const x = TRUSS.x1 + ((index + 1) * (TRUSS.x2 - TRUSS.x1)) / (count + 1);
  return { el: 'path', cls: 'glass', d: `M${x - CONE_HALF_WIDTH} ${TRUSS.y1} L${x + CONE_HALF_WIDTH} ${TRUSS.y1} L${CONE_LANDING.right} ${CONE_LANDING.y} L${CONE_LANDING.left} ${CONE_LANDING.y} Z` };
}

const cap = (n, max) => Math.min(Math.max(Math.floor(Number(n) || 0), 0), max);

export const STAGE_SHAPE = Object.freeze({
  id: 'stage',
  tags: Object.freeze([]),
  /** @param {{ spotlights?: number, cues?: number, fairy?: boolean, linked?: boolean }} [options] read by the full drawing */
  draw(options = {}) {
    const spotlights = cap(options.spotlights, PATRON_SPOTLIGHT_MAX);
    const cues = cap(options.cues, PATRON_CUE_MAX);
    const messenger = options.fairy
      ? [{ el: 'circle', cls: 'face', ...FAIRY.body }, ...FAIRY.wings.map((d) => ({ el: 'path', cls: 'glass', d }))]
      : [{ el: 'rect', cls: 'steel', ...PHONE.set }, { el: 'circle', cls: 'face', ...PHONE.button }];
    const headshot = options.linked
      ? [{ el: 'circle', cls: 'face', ...HEADSHOT.head }, { el: 'path', cls: 'face', d: HEADSHOT.shoulders }]
      : [];
    return {
      body: [
        { el: 'rect', cls: 'wood', ...FLOOR },
        ...CURTAINS.map((d) => ({ el: 'path', cls: 'linen', d })),
        ...Array.from({ length: spotlights }, (_, i) => spotlightCone(i, spotlights)),
        { el: 'rect', cls: 'wood', ...STOOL },
        { el: 'line', cls: 'steel', x1: MIC.x1, y1: MIC.y1, x2: MIC.x2, y2: MIC.y2 },
        { el: 'circle', cls: 'steel', ...MIC.head },
        { el: 'line', cls: 'steel', ...TRUSS },
        ...Array.from({ length: cues }, (_, i) => ({ el: 'rect', cls: 'linen', x: CUE_CARD.x + i * CUE_CARD.step, y: CUE_CARD.y, width: CUE_CARD.width, height: CUE_CARD.height })),
        ...messenger,
        { el: 'rect', cls: 'screen', ...FRAME },
        ...headshot
      ],
      strike: `M${FLOOR.x},${FLOOR.y} h${FLOOR.width} v${FLOOR.height} h-${FLOOR.width}Z`,
      strikeCls: 'wood',
      over: [],
      edge: [[140, 10], [500, 10]],
      drip: [[80, 320], [560, 320]],
      socket: [320, 210],
      grip: { x: 80, y: 266, w: 150, h: 24 },
      tip: [548, 170]
    };
  }
});
