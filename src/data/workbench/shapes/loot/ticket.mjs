/**
 * src/data/workbench/shapes/loot/ticket.mjs
 * The scratch ticket (10.60 section 4.2): a card with a stub, up to six silver scratch panels (one per outcome, a blank ticket one)
 * and a barcode. It is always a random pick, so the dice always sit on the stub. Not registered: the ticket's loot kind names it as
 * its `fallbackShape`.
 */
import { dicePair, rectPath } from './props.mjs';

const CARD = Object.freeze({ x: 120, y: 100, w: 400, h: 200 });
const STUB = Object.freeze({ x: 120, y: 100, w: 50, h: 200 });
const PANEL = Object.freeze({ x: 190, y: 130, w: 95, h: 55, gapX: 105, gapY: 65, columns: 3 });
/** The most panels a ticket draws: two rows of three. */
const MAX_PANELS = 6;
const BARCODE = Object.freeze({ x: 300, y: 262, w: 200, h: 28 });
const BAR_GAP = 8;

export const TICKET = Object.freeze({
  id: 'ticket',
  tags: Object.freeze([]),
  /** @param {{ outcomes?: number }} [options] `outcomes`: how many panels (1 to 6; a blank ticket has one) */
  draw(options = {}) {
    const count = Math.min(MAX_PANELS, Math.max(1, Math.trunc(Number(options.outcomes)) || 1));
    const panels = Array.from({ length: count }, (_, i) => rectPath(PANEL.x + (i % PANEL.columns) * PANEL.gapX, PANEL.y + Math.floor(i / PANEL.columns) * PANEL.gapY, PANEL.w, PANEL.h));
    const lastX = PANEL.x + Math.min(count, PANEL.columns) * PANEL.gapX - (PANEL.gapX - PANEL.w);
    const bars = Array.from({ length: Math.floor(BARCODE.w / BAR_GAP) }, (_, i) => ({
      el: 'line', cls: 'wrapline', x1: BARCODE.x + i * BAR_GAP, y1: BARCODE.y, x2: BARCODE.x + i * BAR_GAP, y2: BARCODE.y + BARCODE.h, strokeWidth: i % 3 === 0 ? 4 : 2
    }));
    return {
      body: [
        { el: 'rect', cls: 'linen', x: CARD.x, y: CARD.y, width: CARD.w, height: CARD.h, rx: 10 },
        { el: 'rect', cls: 'goldfill', x: STUB.x, y: STUB.y, width: STUB.w, height: STUB.h, rx: 10 },
        ...bars
      ],
      strike: panels.join(' '),
      strikeCls: 'stonefill',
      over: dicePair(STUB.x + STUB.w / 2, 200),
      edge: [[PANEL.x, PANEL.y], [lastX, PANEL.y]],
      drip: [[CARD.x, CARD.y + CARD.h], [CARD.x + CARD.w, CARD.y + CARD.h]],
      socket: [BARCODE.x + BARCODE.w / 2, BARCODE.y + BARCODE.h / 2],
      grip: { ...STUB },
      tip: [320, 70]
    };
  }
});
