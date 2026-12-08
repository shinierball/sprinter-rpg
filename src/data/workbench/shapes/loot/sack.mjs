/**
 * src/data/workbench/shapes/loot/sack.mjs
 * The sack (10.60 section 4.2): a tied cloth sack, the fallback drawing of the loot types with no part of their own (treasure,
 * crafting material, quest item). Not registered: the loot kinds name it as their `fallbackShape`. Plain until 10.60d2 draws it in full.
 */
const BELLY = Object.freeze({ cx: 320, cy: 235, rx: 125, ry: 95 });
const NECK = Object.freeze([[285, 150], [355, 150], [375, 108], [265, 108]]);
const KNOT = Object.freeze({ x: 295, y: 92, w: 50, h: 30 });
const PATCH = Object.freeze({ x: 300, y: 215, w: 40, h: 40 });

/** The belly as an ellipse path (two arcs, so the striking part is one shape). */
const BELLY_PATH = `M${BELLY.cx - BELLY.rx},${BELLY.cy} a${BELLY.rx},${BELLY.ry} 0 1,0 ${BELLY.rx * 2},0 a${BELLY.rx},${BELLY.ry} 0 1,0 ${-BELLY.rx * 2},0Z`;

export const SACK = Object.freeze({
  id: 'sack',
  tags: Object.freeze([]),
  draw() {
    return {
      body: [
        { el: 'path', cls: 'linen', d: `M${NECK.map((point) => point.join(',')).join(' L')}Z` },
        { el: 'rect', cls: 'wood', x: KNOT.x, y: KNOT.y, width: KNOT.w, height: KNOT.h, rx: 6 }
      ],
      strike: BELLY_PATH,
      strikeCls: 'linen',
      over: [{ el: 'rect', cls: 'stonefill', x: PATCH.x, y: PATCH.y, width: PATCH.w, height: PATCH.h, rx: 3 }],
      edge: [[265, 108], [285, 150], [355, 150], [375, 108]],
      drip: [[215, 300], [320, 330], [425, 300]],
      socket: [PATCH.x + PATCH.w / 2, PATCH.y + PATCH.h / 2],
      grip: { ...KNOT },
      tip: [320, 60]
    };
  }
});
