/**
 * src/data/workbench/shapes/mob/figure.mjs
 * What the mob drawings share (10.62 section 4): a figure stands on a numbered contestant spot, is scaled by the mob's size about
 * the spot's centre, wears a strip of Health Bar segments over its head, carries a small prop for what the mob holds and has the
 * hands its attack class gives it. Every shape draws its figure at scale 1 through a `placer` (the size's scale applied to each
 * coordinate), then hands the pieces to `assembleFigure`, which adds the spot, the bar strip, the props and the hands and returns
 * the drawing the framework expects. Pure geometry; the colours are material classes (`styles/apps-workbench.css`, theme tokens).
 */
import { BOX, round1, pointText } from '../../geometry.mjs';

/** The figure's size on the stage, by size id: 1 is the full-height figure; a size past Large grows until its head leaves the top of the box. */
const MOB_SIZE_SCALE = Object.freeze({ tiny: 0.45, small: 0.6, petite: 0.75, medium: 0.9, large: 1, huge: 1.15, colossal: 1.3, gargantuan: 1.5 });
const DEFAULT_SCALE = MOB_SIZE_SCALE.medium;

/** How many Health Bar segments the strip draws at most; more bars draw one fewer plain segment and a folded last one ("and more"). */
const MOB_BAR_STRIP_CAP = 12;

/** How many props of one kind of held thing are drawn. */
const MOB_HELD_CAP = 3;

/** The contestant spot: an ellipse on the floor, and the blank number plate on its front. Its centre is the point the figure scales about. */
const SPOT = Object.freeze({ cx: 320, cy: 312, rx: 110, ry: 17 });
const BOSS_SPOT_RX = 130;
const PLATE = Object.freeze({ x: 302, y: 322, w: 36, h: 10 });

/** The Health Bar strip: its width, a segment's height and the gap, and where it sits relative to the figure's head and the box top. */
const STRIP = Object.freeze({ width: 200, height: 10, gap: 4, aboveHead: 18, topLimit: 14 });
/** The tip (the crown, the star) sits this far above the strip, never higher than the limit. */
const TIP_ABOVE_STRIP = 22;
const TIP_LIMIT = BOX.y + 24;

/** Where each held kind's props stand and which way a kind's row of copies runs (left of the figure: 'out' is -1; right: +1). */
const PROP_LANES = Object.freeze({
  spell: { x: 150, y: 70, dir: -1 },
  skill: { x: 150, y: 125, dir: -1 },
  buff: { x: 150, y: 180, dir: -1 },
  debuff: { x: 150, y: 235, dir: -1 },
  weapon: { x: 490, y: 70, dir: 1 },
  gear: { x: 490, y: 125, dir: 1 },
  loot: { x: 490, y: 180, dir: 1 }
});
const PROP_STEP = 44;

/**
 * The transform of a size: each coordinate is moved about the spot's centre by the size's scale.
 * @param {string} size a size id
 * @returns {{ s: number, p: (x: number, y: number) => [number, number], len: (n: number) => number }} `p` a point, `len` a length
 */
export function placerFor(size) {
  const s = MOB_SIZE_SCALE[size] ?? DEFAULT_SCALE;
  return { s, p: (x, y) => [round1(SPOT.cx + (x - SPOT.cx) * s), round1(SPOT.cy + (y - SPOT.cy) * s)], len: (n) => round1(n * s) };
}

/** An ellipse as a closed path (two arcs), through the placer. */
function ellipsePath(t, cx, cy, rx, ry) {
  const [x, y] = t.p(cx, cy);
  const [a, b] = [t.len(rx), t.len(ry)];
  return `M${round1(x - a)},${y} a${a},${b} 0 1,0 ${2 * a},0 a${a},${b} 0 1,0 ${-2 * a},0Z`;
}

/**
 * A path of absolute `M`, `L` and `Q` commands as design coordinates, through the placer.
 * @param {object} t the placer
 * @param {Array<string|number>} commands e.g. `['M', 10, 20, 'Q', 30, 40, 50, 60, 'Z']`
 * @returns {string}
 */
function figurePath(t, commands) {
  const out = [];
  for (let i = 0; i < commands.length; i++) {
    const c = commands[i];
    if (typeof c === 'string') { out.push(c); continue; }
    out.push(pointText(t.p(c, commands[i + 1])));
    i += 1;
  }
  return out.join(' ').replace(/ Z/g, 'Z');
}

/** A circle primitive through the placer. */
export const figureCircle = (t, cls, cx, cy, r) => { const [x, y] = t.p(cx, cy); return { el: 'circle', cls, cx: x, cy: y, r: t.len(r) }; };

/** A line primitive through the placer (its stroke width scales too). */
export function figureLine(t, cls, [x1, y1], [x2, y2], width) {
  const [a, b] = t.p(x1, y1);
  const [c, d] = t.p(x2, y2);
  return { el: 'line', cls, x1: a, y1: b, x2: c, y2: d, ...(width ? { strokeWidth: t.len(width) } : {}) };
}

/** A filled ellipse primitive (a path) through the placer. */
export const figureEllipse = (t, cls, cx, cy, rx, ry) => ({ el: 'path', cls, d: ellipsePath(t, cx, cy, rx, ry) });

/** A filled path primitive through the placer. */
export const figureShape = (t, cls, commands) => ({ el: 'path', cls, d: figurePath(t, commands) });

/**
 * The hands of a figure for an attack class (10.62 section 4): `natural` three talons, `unarmed` fists, `melee` a club in the
 * right hand, `ranged` a sling in it; none draws plain hands. Each hand is a point; the first is the right hand.
 * @param {object} t the placer
 * @param {string} attackClass the first `weaponClass.*` of the mob's attacks, lower case ('' for none)
 * @param {Array<[number, number]>} hands the hand points at scale 1, right hand first
 * @param {string} skin the material class of a hand
 * @returns {object[]} primitives
 */
function handsFor(t, attackClass, hands, skin) {
  const pieces = [];
  hands.forEach(([x, y], i) => {
    const side = i % 2 === 0 ? 1 : -1;
    if (attackClass === 'natural') {
      pieces.push(figureCircle(t, skin, x, y, 8));
      for (const dx of [-7, 0, 7]) pieces.push(figureShape(t, 'stonefill', ['M', x + dx - 3, y + 4, 'L', x + dx + 3, y + 4, 'L', x + dx + side * 2, y + 24, 'Z']));
    } else if (attackClass === 'unarmed') {
      pieces.push(figureCircle(t, skin, x, y, 14), figureLine(t, 'woodline', [x - 8, y - 3], [x + 8, y - 3], 2));
    } else {
      pieces.push(figureCircle(t, skin, x, y, 8));
    }
  });
  const [rx, ry] = hands[0] ?? [];
  if (rx !== undefined && attackClass === 'melee') {
    pieces.push(figureLine(t, 'wood', [rx, ry + 12], [rx + 10, ry - 62], 9), figureCircle(t, 'wood', rx + 10, ry - 66, 13));
  }
  if (rx !== undefined && attackClass === 'ranged') {
    pieces.push(
      figureShape(t, 'wrapline', ['M', rx, ry, 'Q', rx + 34, ry + 40, rx + 16, ry - 40]),
      figureCircle(t, 'stonefill', rx + 16, ry - 44, 7)
    );
  }
  return pieces;
}

/** The Health Bar strip over a head: `bars` segments, at most `MOB_BAR_STRIP_CAP`, the last one drawn folded when there are more. */
function barStrip(bars, y) {
  const count = Math.min(Math.max(Math.floor(Number(bars) || 0), 0), MOB_BAR_STRIP_CAP);
  if (!count) return [];
  const folded = bars > MOB_BAR_STRIP_CAP;
  const width = (STRIP.width - STRIP.gap * (count - 1)) / count;
  const left = SPOT.cx - STRIP.width / 2;
  return Array.from({ length: count }, (_, i) => {
    const x = round1(left + i * (width + STRIP.gap));
    if (folded && i === count - 1) {
      const w = round1(width);
      const zig = [[x, y], [x + w, y], [x + w * 0.4, y + STRIP.height / 2], [x + w, y + STRIP.height], [x, y + STRIP.height], [x + w * 0.6, y + STRIP.height / 2]];
      return { el: 'path', cls: 'barfold', d: `M${zig.map(pointText).join(' L')}Z` };
    }
    return { el: 'rect', cls: 'barseg', x, y, width: round1(width), height: STRIP.height, rx: 2 };
  });
}

/** One held kind's prop at a point (about 30 units across). */
const PROPS = Object.freeze({
  // A scroll: a sheet with a rod at each end.
  spell: (x, y) => [{ el: 'rect', cls: 'linen', x: x - 11, y: y - 14, width: 22, height: 28, rx: 2 }, { el: 'rect', cls: 'wood', x: x - 14, y: y - 16, width: 28, height: 5, rx: 2 }, { el: 'rect', cls: 'wood', x: x - 14, y: y + 11, width: 28, height: 5, rx: 2 }],
  // A manual: a bound cover with a page edge.
  skill: (x, y) => [{ el: 'rect', cls: 'cloth', x: x - 12, y: y - 15, width: 24, height: 30, rx: 2 }, { el: 'rect', cls: 'linen', x: x - 8, y: y - 12, width: 4, height: 24 }],
  // A pinned rosette: a gold disc with two ribbon tails.
  buff: (x, y) => [{ el: 'path', cls: 'ribbon', d: `M${x - 7},${y} L${x - 11},${y + 17} L${x - 3},${y + 12} Z M${x + 7},${y} L${x + 11},${y + 17} L${x + 3},${y + 12} Z` }, { el: 'circle', cls: 'goldfill', cx: x, cy: y - 3, r: 11 }],
  // A bandage: a rolled strip across a cross.
  debuff: (x, y) => [{ el: 'rect', cls: 'linen', x: x - 15, y: y - 6, width: 30, height: 12, rx: 3 }, { el: 'line', cls: 'wrapline', x1: x - 5, y1: y - 6, x2: x - 5, y2: y + 6 }, { el: 'line', cls: 'wrapline', x1: x + 5, y1: y - 6, x2: x + 5, y2: y + 6 }],
  // A held weapon: a blade and its hilt.
  weapon: (x, y) => [{ el: 'rect', cls: 'steel', x: x - 3, y: y - 20, width: 6, height: 30, rx: 2 }, { el: 'rect', cls: 'wood', x: x - 9, y: y + 8, width: 18, height: 5, rx: 2 }, { el: 'rect', cls: 'wood', x: x - 3, y: y + 12, width: 6, height: 8, rx: 2 }],
  // A satchel: a pouch with a strap.
  gear: (x, y) => [{ el: 'rect', cls: 'wood', x: x - 14, y: y - 6, width: 28, height: 20, rx: 4 }, { el: 'path', cls: 'wrapline', d: `M${x - 10},${y - 6} Q${x},${y - 22} ${x + 10},${y - 6}` }],
  // A sack of takings with a coin on it.
  loot: (x, y) => [{ el: 'path', cls: 'linen', d: `M${x - 12},${y + 14} Q${x - 16},${y - 4} ${x - 5},${y - 10} L${x + 5},${y - 10} Q${x + 16},${y - 4} ${x + 12},${y + 14} Z` }, { el: 'circle', cls: 'goldfill', cx: x, cy: y + 3, r: 6 }]
});

/** The props for what the mob holds: at most `MOB_HELD_CAP` of a kind, at fixed points beside the figure. */
function heldProps(held) {
  return Object.keys(PROP_LANES).flatMap((kind) => {
    const { x, y, dir } = PROP_LANES[kind];
    const count = Math.min(Math.max(Math.floor(Number(held?.[kind]) || 0), 0), MOB_HELD_CAP);
    return Array.from({ length: count }, (_, i) => PROPS[kind](x + dir * i * PROP_STEP, y)).flat();
  });
}

/** The contestant spot, gold-edged and larger for a boss. */
function spotLayers(boss) {
  const rx = boss ? BOSS_SPOT_RX : SPOT.rx;
  return [
    { el: 'path', cls: boss ? 'spotboss' : 'stonefill', d: `M${SPOT.cx - rx},${SPOT.cy} a${rx},${SPOT.ry} 0 1,0 ${2 * rx},0 a${rx},${SPOT.ry} 0 1,0 ${-2 * rx},0Z` },
    { el: 'rect', cls: 'linen', x: PLATE.x, y: PLATE.y, width: PLATE.w, height: PLATE.h, rx: 2 }
  ];
}

/**
 * A drawing from a figure's pieces.
 * @param {object} options the kind's draw options (`size`, `bars`, `held`, `boss`, `attackClass`)
 * @param {object} figure `{ t, behind, body, strike, strikeCls, over, edge, drip, socket, tip, headTop, hands }`: `t` the placer, the layers
 *   (already placed), `headTop` the y of the head's top at scale 1 (the strip and the tip stand over it), `hands` the hand points at scale 1
 *   (right first), `skin` their material class, `edge`, `drip` and `socket` already placed, `shadow` an optional ghost layer under the figure
 * @returns {object} what a shape's `draw` returns
 */
export function assembleFigure(options, figure) {
  const { t, headTop } = figure;
  const stripY = Math.max(t.p(SPOT.cx, headTop)[1] - STRIP.aboveHead, STRIP.topLimit);
  return {
    body: [...spotLayers(options.boss === true), ...(figure.shadow ?? []), ...figure.body, ...handsFor(t, options.attackClass ?? '', figure.hands, figure.skin ?? 'plaster'), ...barStrip(options.bars, stripY), ...heldProps(options.held)],
    strike: figure.strike,
    strikeCls: figure.strikeCls,
    over: figure.over ?? [],
    edge: figure.edge,
    drip: figure.drip,
    socket: figure.socket,
    grip: { x: SPOT.cx - SPOT.rx, y: SPOT.cy - 17, w: SPOT.rx * 2, h: 34 },
    tip: [SPOT.cx, Math.max(stripY - TIP_ABOVE_STRIP, TIP_LIMIT)]
  };
}
