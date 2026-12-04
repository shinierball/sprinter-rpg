import {
  NATURAL_ONE, NATURAL_TWENTY, sanitizeNaturals
} from '../../documents/session/roll-outcomes.mjs';
import { NATURAL_SIDES, NATURAL_FAIL_FACES, NATURAL_HIT_FACES, NATURAL_TAG_PREFIX } from '../../data/tag-vocabulary.mjs';
import { getActiveModifierSources, isScopedSource } from './damage-modifiers.mjs';
import { resolveReachedRankBreaks } from '../skill/rank-breaks.mjs';
import { actingRank } from '../skill/rank-source.mjs';
import { isRankedItem } from '../document-types.mjs';
import { escapeAttr } from '../escape-attr.mjs';
import { langText } from '../lang-text.mjs';

/**
 * Critical Fail and Critical Hit ranges (core pp. 152, 192-193): an item's `natural.fail.<n>` tags make faces 1..n Critical
 * Fails, `natural.hit.<n>` tags make faces n..20 Critical Hits; a rank-break tier's tag replaces the item's own of that side
 * from its Rank (a Skill whose range narrows as it ranks). The range is collected once per roll and frozen on the check record.
 */

const CARD_TEXT = langText({
  'COG.NaturalRange.Card.fail': 'Critical Fail on {from}-{to}',
  'COG.NaturalRange.Card.hit': 'Critical Hit on {from}-{to}'
});

const warned = new Set();
function warnOnce(id) {
  if (warned.has(id)) return;
  warned.add(id);
  console.warn(`Sprinter RPG | ignoring the unusable natural-range tag "${id}"`);
}

/**
 * Reads a `natural.<side>.<n>` tag id: `{ side, face }`, or null when the id is not one or its face is out of bounds
 * (fail 1-19, hit 2-20, a whole number written with no sign or leading zero).
 * @param {unknown} id
 * @returns {{ side: 'fail'|'hit', face: number }|null}
 */
function parseNaturalTag(id) {
  if (typeof id !== 'string') return null;
  const parts = id.trim().toLowerCase().split('.');
  if (parts.length !== 3 || `${parts[0]}.` !== NATURAL_TAG_PREFIX) return null;
  const [, side, text] = parts;
  if (side !== NATURAL_SIDES.fail && side !== NATURAL_SIDES.hit) return null;
  const face = Number(text);
  if (text === '' || !Number.isInteger(face) || String(face) !== text) return null;
  const bounds = side === NATURAL_SIDES.fail ? NATURAL_FAIL_FACES : NATURAL_HIT_FACES;
  if (face < bounds.min || face > bounds.max) return null;
  return { side, face };
}

/** The widest value of each side among a list of tag ids: the largest fail face, the smallest hit face. */
function widestOf(tags) {
  const out = { fail: null, hit: null };
  for (const raw of Array.isArray(tags) ? tags : []) {
    if (typeof raw !== 'string' || !raw.trim().toLowerCase().startsWith(NATURAL_TAG_PREFIX)) continue;
    const parsed = parseNaturalTag(raw);
    if (!parsed) { warnOnce(raw); continue; }
    if (parsed.side === NATURAL_SIDES.fail) out.fail = out.fail === null ? parsed.face : Math.max(out.fail, parsed.face);
    else out.hit = out.hit === null ? parsed.face : Math.min(out.hit, parsed.face);
  }
  return out;
}

/**
 * One item's range: its `system.tags` give the base of each side, then each reached rank-break tier (ascending Rank) that
 * carries a tag of a side replaces that side. `rank` null judges the base only.
 * @param {object} item
 * @param {number|null} rank the Rank the item is judged at
 * @returns {{ fail: number|null, hit: number|null }}
 */
function sourceNaturals(item, rank) {
  const result = widestOf(item?.system?.tags ?? item?.tags);
  if (rank === null || rank === undefined) return result;
  for (const { tier } of resolveReachedRankBreaks(item, rank).reachedTiers) {
    const t = widestOf(tier?.tags);
    if (t.fail !== null) result.fail = t.fail;
    if (t.hit !== null) result.hit = t.hit;
  }
  return result;
}

const sameItem = (a, b) => {
  if (!a || !b) return false;
  if (a === b) return true;
  const ida = a.id || a._id;
  return Boolean(ida) && ida === (b.id || b._id) && a.type === b.type;
};

/**
 * The Critical Fail / Critical Hit range of an item roll. The roll's own item and the Skill it rolls with count at their own
 * Rank (gear and attack items at that Skill's Rank); active buffs, debuffs, race, class and non-weapon gear count by their
 * base tags on every item roll; the widest range of any source wins, and an overlap keeps the Critical Fail faces.
 * @param {object} actor
 * @param {{ item?: object, skill?: object }} context the roll's context
 * @returns {{ failMax: number, hitMin: number }}
 */
export function collectNaturalRange(actor, context) {
  const skill = context?.skill ?? null;
  const own = [];
  for (const item of [context?.item, skill]) {
    if (item && !own.some((o) => sameItem(o, item))) own.push(item);
  }
  const given = [];
  for (const item of own) {
    const rank = isRankedItem(item) ? actingRank(item) : (skill ? actingRank(skill) : null);
    given.push(sourceNaturals(item, rank));
  }
  for (const source of getActiveModifierSources(actor, context?.item ?? null, { tagSources: false })) {
    if (isScopedSource(source) || own.some((o) => sameItem(o, source))) continue;
    given.push(sourceNaturals(source, null));
  }
  let failMax = NATURAL_ONE;
  let hitMin = NATURAL_TWENTY;
  for (const g of given) {
    if (g.fail !== null) failMax = Math.max(failMax, g.fail);
    if (g.hit !== null) hitMin = Math.min(hitMin, g.hit);
  }
  return sanitizeNaturals({ failMax, hitMin });
}

/**
 * The card flavour tag for a widened range: '' for the default, else " [Critical Fail on 1-3]" and/or
 * " [Critical Hit on 16-20]" (escaped).
 * @param {{ failMax?: number, hitMin?: number }|null} naturals
 * @returns {string}
 */
export function naturalRangeTag(naturals) {
  const n = sanitizeNaturals(naturals);
  let out = '';
  if (n.failMax !== NATURAL_ONE) out += ` [${escapeAttr(CARD_TEXT('COG.NaturalRange.Card.fail', { from: NATURAL_ONE, to: n.failMax }))}]`;
  if (n.hitMin !== NATURAL_TWENTY) out += ` [${escapeAttr(CARD_TEXT('COG.NaturalRange.Card.hit', { from: n.hitMin, to: NATURAL_TWENTY }))}]`;
  return out;
}
