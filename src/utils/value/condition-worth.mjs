/**
 * What a debuff is worth, where it lands, and how often a conditioned row applies (pure). A debuff's level is the one an
 * Amazing Success trigger would carry (core p. 224: the usual Scroll of Upgrade enchantment); the moment it sits on
 * multiplies it by a share (`momentShare`), and a row with a `condition` is scaled the same way (`rowShare`). A buff or a
 * debuff an item names is read through `ctx.conditionOf(kind, ref)` and priced with the same facets as an item's own rows,
 * one level deep (`ctx.depth`): what a named document names in turn is not priced.
 */
import { valueFacetsInOrder } from './value-facets.mjs';
import { enchantmentFactor } from '../../data/rules/crafting-rules.mjs';
import { diceBonusLevel, EVADE_DEGREE_SHARE_STEP } from '../../data/rules/value-rules.mjs';
import { ENGINE_SITUATIONS } from '../../data/tag-vocabulary.mjs';
import { EVADE_FAIL_DEGREES } from '../attack/evade-degrees.mjs';

/** The debuff severity that costs the Major level; every other value reads as Minor. */
const MAJOR_SEVERITY = 'Major';
/** A debuff level's own rows are priced as levels of the `other` category (factor 4), so the summed D is divided by it. */
const OTHER_FACTOR = enchantmentFactor('other');
/** The facets that price a document's own parts: its grants and its modifier rows. */
const PART_FACETS = new Set(['grants', 'rows']);

const list = (value) => (Array.isArray(value) ? value : []);
const text = (value) => (typeof value === 'string' ? value.trim() : '');

/**
 * How often a moment happens, as a share of an Amazing Success (the book's reference).
 * @param {'hit'|'amazing'|'crit'|'evadeFail'|'slotLoss'|'lethal'} moment
 * @param {Record<string, number>} prices `proposedPrices()`
 * @param {{ degree?: string, minSlotsLost?: number }} [opts] `degree`: an `EVADE_FAIL_DEGREES` id; `minSlotsLost`: for `slotLoss`
 * @returns {number} 0 for an unknown moment
 */
export function momentShare(moment, prices, { degree = EVADE_FAIL_DEGREES[0], minSlotsLost = 1 } = {}) {
  switch (moment) {
    case 'hit': return prices.momentHit;
    case 'amazing': return prices.momentAmazing;
    case 'crit': return prices.momentCrit;
    case 'lethal': return prices.momentLethal;
    case 'slotLoss': return prices.momentHit / Math.max(1, Math.floor(Number(minSlotsLost)) || 1);
    case 'evadeFail': return prices.momentEvadeFail * EVADE_DEGREE_SHARE_STEP ** Math.max(0, EVADE_FAIL_DEGREES.indexOf(degree));
    default: return 0;
  }
}

/** The engine moment tags a row's `condition.all` may name, and the moment each is. */
const MOMENT_TAGS = Object.freeze({
  [ENGINE_SITUATIONS.amazingSuccess]: { moment: 'amazing' },
  [ENGINE_SITUATIONS.criticalHit]: { moment: 'crit' },
  [ENGINE_SITUATIONS.evadeMajorFail]: { moment: 'evadeFail', degree: 'major_fail' },
  [ENGINE_SITUATIONS.evadeCriticalFail]: { moment: 'evadeFail', degree: 'critical_fail' }
});

/**
 * The share of its price a modifier row keeps: 0 for a row switched off; a row conditioned on an engine moment takes that
 * moment's share (the rarest when it names several); any other non-empty condition takes `conditionShare`; no condition is 1.
 * @param {{ disabled?: boolean, condition?: { all?: string[], any?: string[], none?: string[] } }} row
 * @param {Record<string, number>} prices
 * @returns {number}
 */
export function rowShare(row, prices) {
  if (row?.disabled === true) return 0;
  const condition = row?.condition;
  if (!condition || typeof condition !== 'object') return 1;
  const moments = list(condition.all).map((tag) => MOMENT_TAGS[text(tag)]).filter(Boolean);
  if (moments.length) return Math.min(...moments.map(({ moment, degree }) => momentShare(moment, prices, { degree })));
  const conditioned = [condition.all, condition.any, condition.none].some((tags) => list(tags).some((tag) => text(tag)));
  return conditioned ? prices.conditionShare : 1;
}

/**
 * The priced entries of a document's own grants and rows (a buff's or a debuff's data), one level deeper than the caller.
 * @param {object} system a buff's or debuff's `system`
 * @param {object} ctx the appraisal context
 * @returns {Array<{ source: string, label: string, bonusLevel: number, category: string }>} only entries with a level
 */
function effectParts(system, ctx) {
  const probe = { type: 'gear', system: system ?? {} };
  const inner = { ...ctx, depth: (ctx.depth ?? 0) + 1 };
  const out = [];
  for (const facet of valueFacetsInOrder()) {
    if (!PART_FACETS.has(facet.id)) continue;
    let entries;
    try { entries = facet.appraise(probe, inner) ?? []; } catch { entries = []; }
    for (const entry of entries) if (entry && !entry.unpriced && Number.isFinite(Number(entry.bonusLevel))) out.push({ ...entry, bonusLevel: Number(entry.bonusLevel) });
  }
  return out;
}

/** A debuff's control level: the largest `price.level` among its tags whose price block lists `debuff` (a tag the world does not define has none). */
function controlLevel(system, ctx) {
  let level = 0;
  for (const tag of list(system?.tags)) {
    const price = typeof ctx.tagDef === 'function' ? ctx.tagDef(tag)?.price : null;
    if (price && list(price.on).includes('debuff') && Number.isFinite(Number(price.level))) level = Math.max(level, Number(price.level));
  }
  return level;
}

/** A debuff's severity and round damage as text ("Minor, 1d10 a round"), for a label. */
const describeDebuff = (system, bonus) => {
  const dice = text(system?.damagePerRound);
  const round = dice ? `${dice}${bonus > 0 ? ` +${bonus}` : ''} a round` : '';
  return [system?.severity === MAJOR_SEVERITY ? MAJOR_SEVERITY : 'Minor', round].filter(Boolean).join(', ');
};

/** The level of a resolved debuff definition (see `debuffWorth`). `withAlso` false stops at the debuffs it also applies. */
function debuffLevel(def, ctx, withAlso) {
  const system = def?.system ?? {};
  const severity = system.severity === MAJOR_SEVERITY ? ctx.prices.debuffMajor : ctx.prices.debuffMinor;
  const rowsD = effectParts(system, ctx).reduce((sum, { bonusLevel, category }) => sum + bonusLevel * enchantmentFactor(category || 'other'), 0);
  const bonus = Math.max(0, Math.floor(Number(system.roundDamageBonus)) || 0);
  const damage = diceBonusLevel(system.damagePerRound) + bonus;
  let level = Math.max(severity, Math.abs(rowsD) / OTHER_FACTOR, controlLevel(system, ctx)) + damage;
  if (withAlso) {
    for (const ref of list(system.alsoApplies)) {
      const also = ctx.conditionOf('debuffs', text(ref));
      if (also) level += debuffLevel(also, ctx, false).level;
    }
  }
  return { level, label: `${def?.name || text(system.identifier) || 'Debuff'} (${describeDebuff(system, bonus)})` };
}

/**
 * What a named debuff is worth as a level (an Amazing Success trigger's own level): the largest of its severity level, its
 * rows' level and its control tags' level, plus its damage a round and the levels of the debuffs it also applies (one deep).
 * @param {string} ref a debuff reference (identifier, `_id` or condition tag)
 * @param {object} ctx the appraisal context (`conditionOf`, `prices`, `depth`, `tagDef`)
 * @returns {{ level: number, label: string }|null} null when the reference does not resolve, or this is already inside a named document
 */
export function debuffWorth(ref, ctx) {
  if ((ctx.depth ?? 0) >= 1) return null;
  const def = text(ref) ? ctx.conditionOf('debuffs', text(ref)) : null;
  return def ? debuffLevel(def, ctx, true) : null;
}

/**
 * The parts a named buff is worth: its own grants and rows, each with its category.
 * @param {string} ref a buff reference (identifier or `_id`)
 * @param {object} ctx the appraisal context
 * @returns {{ label: string, parts: Array<{ bonusLevel: number, category: string, label: string }> }|null} null when it does not resolve, or this is already inside a named document
 */
export function buffParts(ref, ctx) {
  if ((ctx.depth ?? 0) >= 1) return null;
  const def = text(ref) ? ctx.conditionOf('buffs', text(ref)) : null;
  if (!def) return null;
  const label = def.name || text(def.system?.identifier) || 'Buff';
  return { label, parts: effectParts(def.system, ctx).map(({ bonusLevel, category, label: own }) => ({ bonusLevel, category: category || 'other', label: own || label })) };
}
