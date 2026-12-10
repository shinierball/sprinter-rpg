/**
 * src/data/workbench/shapes/loot/book.mjs
 * The book (10.60 section 4.2): an open book on its cover with a clasp, drawn for the recipe book; a blueprint is one rolled blue
 * sheet over the same frame. Not registered: the blueprint's and the recipe book's loot kinds name it as their `fallbackShape`.
 * `options.blueprint` picks the sheet.
 */
const SPINE = Object.freeze({ x: 312, y: 108, w: 16, h: 172 });
const TOP = Object.freeze([[130, 130], [320, 110], [510, 130]]);
const BOTTOM = Object.freeze([[130, 290], [320, 270], [510, 290]]);
const CLASP = Object.freeze({ x: 500, y: 198, w: 16, h: 24 });
const COVER = Object.freeze({ x: 120, y: 120, w: 400, h: 180 });
const ROLL = Object.freeze({ cx: 150, cy: 210, r: 45 });

const closed = (points) => `M${points.map((point) => point.join(',')).join(' L')}Z`;
const LEFT_PAGE = closed([TOP[0], TOP[1], BOTTOM[1], BOTTOM[0]]);
const RIGHT_PAGE = closed([TOP[1], TOP[2], BOTTOM[2], BOTTOM[1]]);
/** The sheet of a blueprint: both pages as one piece. */
const SHEET = closed([TOP[0], TOP[1], TOP[2], BOTTOM[2], BOTTOM[1], BOTTOM[0]]);

export const BOOK = Object.freeze({
  id: 'book',
  tags: Object.freeze([]),
  /** @param {{ blueprint?: boolean }} [options] */
  draw(options = {}) {
    const blueprint = options.blueprint === true;
    return {
      body: [{ el: 'rect', cls: 'wood', x: COVER.x, y: COVER.y, width: COVER.w, height: COVER.h, rx: 8 }],
      strike: blueprint ? SHEET : `${LEFT_PAGE} ${RIGHT_PAGE}`,
      strikeCls: blueprint ? 'glass' : 'linen',
      over: [
        { el: 'rect', cls: 'wood', x: SPINE.x, y: SPINE.y, width: SPINE.w, height: SPINE.h },
        ...(blueprint ? [{ el: 'circle', cls: 'glass', cx: ROLL.cx, cy: ROLL.cy, r: ROLL.r }, { el: 'circle', cls: 'linen', cx: ROLL.cx, cy: ROLL.cy, r: 12 }] : []),
        { el: 'rect', cls: 'goldfill', x: CLASP.x, y: CLASP.y, width: CLASP.w, height: CLASP.h, rx: 3 }
      ],
      edge: TOP.map((point) => [...point]),
      drip: BOTTOM.map((point) => [...point]),
      socket: [CLASP.x + CLASP.w / 2, CLASP.y + CLASP.h / 2],
      grip: { ...SPINE },
      tip: [320, 80]
    };
  }
});
