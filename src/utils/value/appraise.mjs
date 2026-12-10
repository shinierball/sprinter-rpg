/**
 * Item worth (pure): `appraiseItem(data, ctx)` works out the gold an item is worth from what it does.
 *
 *   worth = base + curve(lasting D) + sum of single-use effects (a fifth of the curve each, times uses)
 *
 * Every registered facet (`value-facets.mjs`) and every row kind's `appraise` hook contributes entries; the entries that
 * last add into one D per item and go through the curve once, a used-up effect is priced alone, and a fixed price (a
 * junk piece, a coupon, a box) replaces the sum. The result is rounded down once (`roundPriceDown`). What the engine
 * cannot price is listed as `unpriced`, so the suggestion is flagged as partial. Reads plain data and a `ctx` of
 * resolvers, never a document or a text.
 */
import { enchantmentFactor } from '../../data/rules/crafting-rules.mjs';
import { COG_DAMAGE_TYPE_RARITY } from '../../data/damage-types.mjs';
import { curveGold, roundPriceDown, proposedPrices, SINGLE_USE_SHARE } from '../../data/rules/value-rules.mjs';
import { valueFacetsInOrder } from './value-facets.mjs';
import { getTagDefinition } from '../../data/tag-definitions.mjs';
import './core-facets.mjs';
import './weapon-facets.mjs';
import './gear-facets.mjs';
import './rank-break-facets.mjs';
import './loot-facets.mjs';

const warned = new Set();
function warnOnce(key, message) {
  if (warned.has(key)) return;
  warned.add(key);
  console.warn(`Sprinter RPG | ${message}`);
}

/**
 * Whether the item's price was set by hand: a `valueSet` flag (a 0 set on purpose) or any stored value above 0.
 * @param {object} system an item's `system` data
 * @returns {boolean}
 */
export function isValueSet(system) {
  return system?.valueSet === true || Number(system?.value) > 0;
}

/** The resolvers a facet or a hook may call, with defaults for every one the caller leaves out. */
function resolveContext(data, ctx) {
  const rarity = globalThis.CONFIG?.COG?.damageTypeRarity ?? COG_DAMAGE_TYPE_RARITY;
  return {
    skillCheckType: () => 'active',
    spellCheckType: () => 'active',
    formulaAverage: () => null,
    conditionOf: () => null,
    depth: 0,
    damageTypeRarity: (type) => rarity[type] ?? '',
    skillOf: () => null,
    tagDef: getTagDefinition,
    tableResults: () => null,
    spaceRules: null,
    prices: proposedPrices(),
    ...ctx,
    item: data
  };
}

/**
 * @param {object} data plain item data `{ type, system }` (a document's `toObject()`, a draft, a pack index entry)
 * @param {object} [ctx]
 *   skillCheckType(identifier) -> 'passive'|'active'|''; spellCheckType(identifier) likewise (unknown reads active);
 *   formulaAverage(formula) -> number|null (a box's gold; null reads 0); damageTypeRarity(type) -> 'common'|'uncommon'|'';
 *   conditionOf(kind, ref) -> a buff or debuff definition|null (kind 'buffs'|'debuffs'; null leaves the reference unpriced);
 *   skillOf(ref) -> a Skill definition or null (a weapon's dice are priced against its Skill's); tagDef(id) -> a tag definition or null
 *   (its `price` block, its `rows`; default: the tag registry);
 *   tableResults(ref) -> Array<{ weight, data }>|null (a roll table's results as item data with their weights; null leaves it unpriced);
 *   spaceRules (the space prices, for the rank coupon); prices (`proposedPrices(stored)`, the numbers the books lack)
 * @returns {{
 *   gold: number, fixed: boolean, base: number, lasting: { d: number, gold: number }, uses: number,
 *   parts: Array<{ source: string, label: string, bonusLevel: number, category: string, factor: number, share: number, d: number, use: string, gold: number, note: string }>,
 *   unpriced: Array<{ source: string, label: string }>
 * }}
 */
export function appraiseItem(data, ctx = {}) {
  const full = resolveContext(data, ctx);
  const parts = [];
  const unpriced = [];
  const { prices } = full;
  const bases = [];
  const fixedPrices = [];

  for (const facet of valueFacetsInOrder()) {
    let entries;
    try {
      entries = facet.appraise(data, full);
    } catch (err) {
      warnOnce(`facet:${facet.id}`, `value facet "${facet.id}" threw: ${String(err?.message ?? err)}; its effects are unpriced.`);
      unpriced.push({ source: `facet:${facet.id}`, label: facet.id });
      continue;
    }
    for (const entry of Array.isArray(entries) ? entries : []) {
      if (!entry || typeof entry !== 'object') continue;
      const source = String(entry.source ?? facet.id);
      const label = String(entry.label ?? '');
      if (entry.unpriced) { unpriced.push({ source, label }); continue; }
      if (entry.use === 'base') { bases.push({ source, label, gold: Math.max(0, Number(entry.gold) || 0), plain: entry.plain === true }); continue; }
      if (entry.use === 'fixed') { fixedPrices.push({ source, label, gold: Math.max(0, Number(entry.gold) || 0) }); continue; }
      const bonusLevel = Number(entry.bonusLevel);
      if (!Number.isFinite(bonusLevel)) { unpriced.push({ source, label }); continue; }
      const { category: named } = entry;
      const category = String(named || 'other');
      const factor = enchantmentFactor(category);
      const single = entry.use === 'single';
      const uses = single ? Math.max(1, Math.floor(Number(entry.uses)) || 1) : 1;
      // A lasting effect is worth its share: used by an action (`activated`) `reusableShare`, otherwise `lastingShare`
      const share = single ? 1 : entry.activated === true ? prices.reusableShare : prices.lastingShare;
      const d = bonusLevel * factor * share;
      parts.push({
        source, label, bonusLevel, category, factor, share, d, use: single ? 'single' : 'lasting', uses,
        note: String(entry.note ?? ''),
        gold: single ? curveGold(d) * SINGLE_USE_SHARE * uses : curveGold(d)
      });
    }
  }

  const lastingD = Math.max(0, parts.filter((p) => p.use === 'lasting').reduce((sum, p) => sum + p.d, 0));
  const lastingGold = curveGold(lastingD);
  const usesGold = parts.filter((p) => p.use === 'single').reduce((sum, p) => sum + p.gold, 0);
  const hasPricedEffect = parts.length > 0;
  const baseGold = bases.filter((b) => !b.plain || !hasPricedEffect).reduce((sum, b) => sum + b.gold, 0);
  const fixed = fixedPrices.length > 0;
  const total = fixed ? Math.max(...fixedPrices.map((f) => f.gold)) : baseGold + lastingGold + usesGold;

  const shownParts = [
    ...bases.filter((b) => !b.plain || !hasPricedEffect).map((b) => ({ source: b.source, label: b.label, bonusLevel: 0, category: '', factor: 0, share: 1, d: 0, use: 'base', uses: 1, gold: b.gold, note: '' })),
    ...parts,
    ...fixedPrices.map((f) => ({ source: f.source, label: f.label, bonusLevel: 0, category: '', factor: 0, share: 1, d: 0, use: 'fixed', uses: 1, gold: f.gold, note: '' }))
  ];
  return {
    gold: roundPriceDown(total),
    fixed,
    base: baseGold,
    lasting: { d: lastingD, gold: lastingGold },
    uses: usesGold,
    parts: shownParts,
    unpriced
  };
}
