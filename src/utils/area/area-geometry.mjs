/**
 * Pure area geometry. What an item's area is, in feet, from its `system.area` fields, the reached rank
 * breaks and the geometry block of its `shape.<id>` tag definition. No canvas, no Foundry documents: the Region builder
 * (`region-shapes.mjs`), placement and zones read this result and turn feet into pixels.
 */
import { resolveAreaShape, getCustomTags } from '../../data/tag-definitions.mjs';
import { COG_TAGS } from '../../data/tag-catalog.mjs';
import { resolveReachedRankBreaks } from '../skill/rank-breaks.mjs';
import { statSizeFeet, statSizeHolder, hasStatSize } from '../skill/stat-size.mjs';
import { durationRounds as configRounds, effectiveDuration } from '../time/durations.mjs';
import { lineLengthFormulaOf } from './area-line-roll.mjs';
import { isAuraSwitchedOn } from './aura-config.mjs';

/** Default width in feet of a line, wall or rectangle when neither the item nor the shape definition names one. */
const FALLBACK_WIDTH = 5;

/**
 * Bare shape id from raw data: array/comma sanitised (CONTRIBUTING §4), `shape.` prefix stripped, lower-cased. An unknown or
 * geometry-less id falls back to `burst` with one console warning per id.
 * @param {*} raw
 * @returns {string}
 */
export function resolveAreaShapeId(raw) {
  return resolveAreaShape(raw).id;
}

const feet = (v) => Math.max(0, Number(v) || 0);

/** Whether the base `area` block already carries an area (`hasArea`, or a size). */
const baseHasArea = (area) => Boolean(area?.hasArea) || Number(area?.radius) > 0 || hasStatSize(area?.radiusPlus) || Number(area?.lineLength) > 0;

/**
 * Whether a reached Rank break switches an area on that the base does not have (core pp. 206, 208): the base names a
 * shape, has no area of its own, and a reached break adds a radius, a line length or a splash. Never while the item's
 * aura is on: an aura's Rank breaks grow the aura, not an area it does not have.
 * @param {object} item an item document or its data
 * @param {number} [rank] the rank to measure at (default: the item's own)
 * @returns {boolean}
 */
export function rankSwitchesAreaOn(item, rank) {
  const area = (item?.system || item || {}).area;
  if (!area || typeof area !== 'object' || baseHasArea(area) || !String(area.shape || '').trim()) return false;
  if (isAuraSwitchedOn({ system: item?.system || item })) return false;
  const bonus = resolveReachedRankBreaks(item, rank).area;
  return feet(bonus.radiusBonus) > 0 || feet(bonus.lineLengthBonus) > 0 || feet(bonus.splashBonus) > 0;
}

/**
 * The item's `system` as the area buttons and cards should read it at `rank`: the same object unless a reached Rank break
 * switches the area on, then a copy whose `area.hasArea` is true.
 * @param {object} item an item document
 * @param {number} [rank]
 * @returns {object}
 */
export function areaSystemAt(item, rank) {
  const sys = item?.system || {};
  return rankSwitchesAreaOn(item, rank) ? { ...sys, area: { ...sys.area, hasArea: true } } : sys;
}

/**
 * The area of an item at its current rank, in feet. Null when the item has no area (`hasArea` false and no size).
 * - `distance`: `radius` + radius bonus, for burst, blast and cone (a size-`radius` shape).
 * - `length` / `width`: `lineLength` + bonus by `lineWidth` + bonus, for line, wall and rect (a size-`length` shape);
 *   width falls back to the shape definition's default.
 * - `angle`: the shape definition's fixed angle (cone 60), else null.
 * - `splash`: `area.splash` + rank-break `splashBonus`, the add-on ring beyond the full-damage area.
 * - `durationRounds`: rounds + `durationBonus` for a `rounds` duration, 0 for instant, null for minutes, hours and
 *   permanent (until dismissed, until the 3.12 time model converts them).
 * @param {object} item an item document or its data
 * @param {{ rank?: number, rolledLength?: number, extra?: { radiusBonus?: number, lineLengthBonus?: number, lineWidthBonus?: number, splashBonus?: number } }} [options]
 *   `rank` is the rank to measure at; defaults to the item's own rank (`modifiedRank`, `totalRank`, then `rank`).
 *   `rolledLength` is the feet a `lineLengthFormula` rolled when the area was placed (`rollLineLength`); it replaces the base `lineLength`
 *   while the formula is set, and is 0 until rolled. Callers holding
 *   an actor pass `auraRank(holder, item)`. `extra` adds feet to the rank-break bonus (`collectAreaBonus`: what the owner's gear adds).
 * @returns {{ shape: string, def: object, anchor: 'caster'|'point', regionKind: string, size: 'radius'|'length',
 *   distance: number, length: number, width: number, angle: number|null, splash: number, targetFilter: string,
 *   durationRounds: number|null, isInstant: boolean, lengthFormula: string }|null}
 *   `lengthFormula` is the dice string behind a rolled line length, '' when the length is the stored number.
 */
export function resolveAreaGeometry(item, { rank, extra, rolledLength } = {}) {
  const sys = item?.system || item || {};
  const area = sys.area;
  if (!area || typeof area !== 'object') return null;
  if (!baseHasArea(area) && !rankSwitchesAreaOn(item, rank)) return null;

  const { id, def } = resolveAreaShape(area.shape);
  const bonus = resolveReachedRankBreaks(item, rank).area;
  const defaults = def.defaults || {};
  const size = def.size === 'length' ? 'length' : 'radius';

  // A radius that adds a Stat of the holder ("10 + Int") reads it from the item's owner; the reached breaks' own Stat sizes are already in `bonus`
  const baseRadius = Number(area.radius) + statSizeFeet(statSizeHolder(item), area.radiusPlus);
  const distance = feet(baseRadius) + feet(bonus.radiusBonus) + feet(extra?.radiusBonus);
  const lengthFormula = lineLengthFormulaOf(area);
  const baseLength = lengthFormula ? feet(rolledLength) : feet(area.lineLength);
  const length = baseLength + feet(bonus.lineLengthBonus) + feet(extra?.lineLengthBonus);
  const baseWidth = area.lineWidth === undefined || area.lineWidth === null ? (defaults.width ?? FALLBACK_WIDTH) : area.lineWidth;
  const width = feet(baseWidth) + feet(bonus.lineWidthBonus) + feet(extra?.lineWidthBonus);
  const splash = feet(area.splash) + feet(bonus.splashBonus) + feet(extra?.splashBonus);

  // A reached Upgrade may replace the duration ("Duration is 5 rounds")
  const duration = effectiveDuration(item, { rank });
  const type = duration.type;
  const isInstant = type === 'instant';
  let durationRounds = null;
  if (isInstant) durationRounds = 0;
  else if (type === 'rounds') {
    durationRounds = feet(configRounds(duration)) + feet(duration.bonus);
  }

  return {
    shape: id,
    def,
    anchor: def.anchor === 'point' ? 'point' : 'caster',
    regionKind: def.region,
    size,
    distance,
    length,
    width,
    angle: defaults.angle ?? null,
    splash,
    targetFilter: String(area.targetFilter || 'allies'),
    durationRounds,
    isInstant,
    lengthFormula
  };
}

/**
 * The radius the older callers sized by (a radius shape's distance, else the line length, else 5), kept so the
 * chat buttons keep a single number to print.
 * @param {ReturnType<typeof resolveAreaGeometry>} geometry
 * @returns {number}
 */
export function areaReach(geometry) {
  if (!geometry) return 0;
  return geometry.size === 'length' ? geometry.length : geometry.distance;
}

/**
 * Splash ring geometry: the add-on beyond the full-damage area. The ring is the core shape grown by `splash` feet
 * with the core cut out of it. Null when the item has no splash.
 * @param {ReturnType<typeof resolveAreaGeometry>} geometry
 * @returns {{ kind: 'ring', base: string, regionKind: string, grow: number, innerDistance: number, outerDistance: number|null,
 *   hole: true }|null} `outerDistance` is the grown radius for a radius shape (burst, blast: radius + splash), null
 *   otherwise (the builder grows the core shape by `grow`).
 */
export function resolveSplashRing(geometry) {
  // A whole-scene area has no edge to grow a ring from
  if (!geometry || !(geometry.splash > 0) || geometry.regionKind === 'scene') return null;
  const isCircle = geometry.regionKind === 'burst' || geometry.regionKind === 'circle';
  return {
    kind: 'ring',
    base: geometry.shape,
    regionKind: geometry.regionKind,
    grow: geometry.splash,
    innerDistance: geometry.distance,
    outerDistance: isCircle ? geometry.distance + geometry.splash : null,
    hole: true
  };
}

/**
 * Every registered shape that carries a geometry block (core `shape.<id>` tags plus module and world tags), in
 * registration order. The sheets build their shape select from this, so a module shape appears without a core patch.
 * @returns {{ id: string, label: string, anchor: 'caster'|'point', size: 'radius'|'length', region: string }[]}
 */
export function listAreaShapes() {
  const seen = new Set();
  const out = [];
  for (const tag of [...COG_TAGS, ...getCustomTags()]) {
    if (!tag?.id || !tag.area || typeof tag.area !== 'object' || !String(tag.id).startsWith('shape.')) continue;
    const id = tag.id.slice('shape.'.length);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ id, label: tag.label || id, anchor: tag.area.anchor === 'point' ? 'point' : 'caster', size: tag.area.size === 'length' ? 'length' : 'radius', region: tag.area.region });
  }
  return out;
}

/** Core p. 84: a battle-map space is 5 ft x 5 ft; an area is priced by the spaces it covers. */
export const FEET_PER_SPACE = 5;
/** A cone with no angle in its definition is read as a full circle. */
const FULL_CIRCLE_DEGREES = 360;

/**
 * The spaces each region kind covers, origin space counted, from the geometry's size in feet (n = feet / 5). A burst and a
 * blast of radius 5n ft cover (2n + 1) x (2n + 1) spaces (core p. 84: a 10 ft Blast extends two spaces every way); a cone of
 * angle a covers about 1 + a / 360 x pi n^2; a line (or wall) 1 + n x width / 5; a rectangle its length x width in spaces.
 * Exposed as `CONFIG.COG.areaFootprints`: a module's region kind adds its own entry.
 */
export const AREA_FOOTPRINTS = {
  burst: (g) => (2 * (g.distance / FEET_PER_SPACE) + 1) ** 2,
  circle: (g) => (2 * (g.distance / FEET_PER_SPACE) + 1) ** 2,
  cone: (g) => 1 + ((g.angle ?? FULL_CIRCLE_DEGREES) / FULL_CIRCLE_DEGREES) * Math.PI * (g.distance / FEET_PER_SPACE) ** 2,
  line: (g) => 1 + (g.length / FEET_PER_SPACE) * (g.width / FEET_PER_SPACE),
  rectangle: (g) => Math.max(1, (g.length / FEET_PER_SPACE) * (g.width / FEET_PER_SPACE))
};

/**
 * The spaces an area covers, origin space counted (at least 1). A region kind with no entry reads as a burst of `distance`.
 * @param {ReturnType<typeof resolveAreaGeometry>} geometry
 * @param {{ grow?: number }} [options] feet added to the shape's size field (a Splash ring's outer edge)
 * @returns {number}
 */
export function areaFootprint(geometry, { grow = 0 } = {}) {
  if (!geometry) return 1;
  const extra = feet(grow);
  const grown = geometry.size === 'length' ? { ...geometry, length: geometry.length + extra } : { ...geometry, distance: geometry.distance + extra };
  const registry = globalThis.CONFIG?.COG?.areaFootprints ?? AREA_FOOTPRINTS;
  const count = Number((registry[geometry.regionKind] ?? AREA_FOOTPRINTS.burst)(grown));
  return Number.isFinite(count) ? Math.max(1, count) : 1;
}
