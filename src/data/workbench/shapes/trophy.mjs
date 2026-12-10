/**
 * src/data/workbench/shapes/trophy.mjs
 * The trophy (10.60 section 4.3): a two-step plinth with a blank plaque, the achievement kind's `fallbackShape`. The topper follows the
 * tier's icon (`COG_ACHIEVEMENT_TIERS[tier].icon`): a medal, a shield, a cup, a gem, a dragon; a celestial trophy is a cup with a ringed
 * planet and a tier the table does not hold gets the cup. The metal is the tier's material class (the six built-in tiers have one, any
 * other a plain steel). The reward boxes the draft pays stand at the plinth's foot as a stack of small crates. Not registered: the
 * kind names it.
 */
import { COG_ACHIEVEMENT_TIERS } from '../../rules/achievement-tiers.mjs';
import { round1 } from '../geometry.mjs';

/** The tiers that have a material of their own (`--cog-material-tier-*`). */
const MATERIAL_TIERS = Object.freeze(['bronze', 'silver', 'gold', 'platinum', 'legendary', 'celestial']);
/** The tier whose topper is a cup with a ringed planet. */
const CELESTIAL = 'celestial';
/** The most crates drawn at the plinth's foot. */
const MAX_BOX_CRATES = 5;

const STEP_LOW = Object.freeze({ x: 200, y: 300, w: 240, h: 30 });
const STEP_HIGH = Object.freeze({ x: 240, y: 270, w: 160, h: 30 });
const PLAQUE = Object.freeze({ cx: 320, cy: 290, w: 70, h: 18 });
const STEM = Object.freeze({ x: 308, y: 190, w: 24, h: 80 });
const CRATE = Object.freeze({ x: 130, w: 56, h: 26 });
const RING = Object.freeze({ cx: 320, cy: 118, rx: 74, ry: 16, tilt: -0.35, segments: 16 });

/** A circle as a closed path of two arcs. */
const circlePath = (cx, cy, r) => `M${cx - r},${cy} a${r},${r} 0 1 0 ${2 * r},0 a${r},${r} 0 1 0 ${-2 * r},0Z`;

/** The cup: a bowl with a handle at each side. */
const CUP = 'M250,70 H390 Q390,172 320,186 Q250,172 250,70Z M250,86 H228 Q210,86 210,116 Q210,146 244,152 L250,140 Q226,136 226,116 Q226,98 250,98Z M390,86 H412 Q430,86 430,116 Q430,146 396,152 L390,140 Q414,136 414,116 Q414,98 390,98Z';

/**
 * The dragon, in profile facing right and standing on the stem: tail curling to the left, a two-fingered wing raised behind the
 * shoulder, the neck rising to a head with two swept-back horns and a snout, one clawed foot forward and one back.
 */
const DRAGON = 'M214,178 L236,166 L262,168 L284,150 L300,138 L258,60 L284,92 L306,56 L326,96 L344,76 L338,130 L352,104 L360,84 L362,72 L366,50 L382,68 L396,70 L424,82 L428,90 L426,98 L400,102 L392,108 L378,112 L372,140 L376,168 L386,190 L394,196 L356,196 L352,180 L336,180 L332,196 L298,196 L298,176 L284,172 L262,184 L236,184Z';

/** The topper's strike path, rim and any small layers over it for each icon word. */
const TOPPERS = Object.freeze({
  medal: { strike: circlePath(320, 128, 52), edge: [[268, 128], [372, 128]] },
  shield: { strike: 'M258,76 H382 V140 Q382,184 320,206 Q258,184 258,140Z', edge: [[258, 76], [382, 76]] },
  trophy: { strike: CUP, edge: [[250, 70], [390, 70]] },
  gem: { strike: 'M272,84 H368 L402,124 L320,196 L238,124Z', edge: [[272, 84], [368, 84]] },
  dragon: { strike: DRAGON, edge: [[258, 60], [306, 56], [344, 76], [366, 50], [396, 70], [424, 82]], over: [{ el: 'circle', cls: 'linen', cx: 400, cy: 84, r: 3 }] }
});
const CUP_TOPPER = TOPPERS.trophy;

/**
 * The topper a tier gets.
 * @param {string} tier
 * @returns {{ strike: string, edge: number[][] }}
 */
function topperOf(tier) {
  if (tier === CELESTIAL) return CUP_TOPPER;
  const word = String(COG_ACHIEVEMENT_TIERS[tier]?.icon ?? '').split('-').at(-1);
  return Object.hasOwn(TOPPERS, word) ? TOPPERS[word] : CUP_TOPPER;
}

/** The planet's ring: a tilted ellipse as short lines. */
function ringLines() {
  const { cx, cy, rx, ry, tilt, segments } = RING;
  const point = (i) => {
    const angle = (i / segments) * 2 * Math.PI;
    const x = rx * Math.cos(angle);
    const y = ry * Math.sin(angle);
    return [round1(cx + x * Math.cos(tilt) - y * Math.sin(tilt)), round1(cy + x * Math.sin(tilt) + y * Math.cos(tilt))];
  };
  return Array.from({ length: segments }, (_, i) => {
    const [x1, y1] = point(i);
    const [x2, y2] = point(i + 1);
    return { el: 'line', cls: 'wrapline', x1, y1, x2, y2 };
  });
}

/** One small crate per reward box (at most five) stood on the lower step's level, to the plinth's left, rising. */
function crates(count) {
  const n = Math.min(MAX_BOX_CRATES, Math.max(0, Math.trunc(Number(count)) || 0));
  return Array.from({ length: n }, (_, i) => ({ el: 'rect', cls: 'wood', x: CRATE.x, y: STEP_LOW.y + STEP_LOW.h - CRATE.h * (i + 1), width: CRATE.w, height: CRATE.h, rx: 3 }));
}

export const TROPHY = Object.freeze({
  id: 'trophy',
  tags: Object.freeze([]),
  /** @param {{ tier?: string, boxes?: number }} [options] */
  draw(options = {}) {
    const tier = String(options.tier ?? '');
    const topper = topperOf(tier);
    const metal = MATERIAL_TIERS.includes(tier) ? `tier-${tier}` : 'steel';
    return {
      body: [
        { el: 'rect', cls: 'stonefill', x: STEP_LOW.x, y: STEP_LOW.y, width: STEP_LOW.w, height: STEP_LOW.h, rx: 3 },
        { el: 'rect', cls: 'stonefill', x: STEP_HIGH.x, y: STEP_HIGH.y, width: STEP_HIGH.w, height: STEP_HIGH.h, rx: 3 },
        { el: 'rect', cls: metal, x: STEM.x, y: STEM.y, width: STEM.w, height: STEM.h, rx: 4 },
        { el: 'rect', cls: 'linen', x: PLAQUE.cx - PLAQUE.w / 2, y: PLAQUE.cy - PLAQUE.h / 2, width: PLAQUE.w, height: PLAQUE.h, rx: 2 },
        ...crates(options.boxes)
      ],
      strike: topper.strike,
      strikeCls: metal,
      over: tier === CELESTIAL ? [{ el: 'circle', cls: 'goldfill', cx: RING.cx, cy: RING.cy, r: 12 }, ...ringLines()] : (topper.over ?? []).map((layer) => ({ ...layer })),
      edge: topper.edge.map((point) => [...point]),
      drip: [[STEP_LOW.x, STEP_LOW.y + STEP_LOW.h], [STEP_LOW.x + STEP_LOW.w, STEP_LOW.y + STEP_LOW.h]],
      socket: [PLAQUE.cx, PLAQUE.cy],
      grip: { x: STEP_LOW.x, y: STEP_HIGH.y, w: STEP_LOW.w, h: STEP_HIGH.h + STEP_LOW.h },
      tip: [320, -10]
    };
  }
});
