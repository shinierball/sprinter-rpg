/**
 * Pure derivation helpers for actor DataModels.
 * Each function takes items (or plain item-like objects) and returns plain values; nothing here
 * reads or writes an actor. `BaseActorDataModel` composes them in `prepareDerivedBaseStats` and
 * `prepareDerivedItemRanks`.
 */
import { ANIMAL_TAGS } from '../../data/tag-vocabulary.mjs';
import { getItemAllTags } from '../../documents/active-tags.mjs';
import { roundPercent } from '../../utils/character/stat-percent.mjs';
import { gearSkillGrantBonus, rowWaitsForPick, grantInForce, percentAfterFlats } from '../items/grant-validation.mjs';
import { catalogEntries, findCatalogEntry } from '../../content/catalog-lookup.mjs';
import { slugifyIdentifier } from '../../utils/identifier.mjs';
import { normalizeTiming } from '../../utils/time/timing.mjs';
import { isNonEmptyTagQuery, matchesTagQuery } from '../../utils/tag/tag-query.mjs';
import { matchesAnySuppression } from '../../utils/effects/debuff-suppresses.mjs';
import { baseRankOf } from '../../utils/skill/rank-source.mjs';
import { statGrantFloor, statGrantValue } from '../../utils/character/stat-grant-value.mjs';
import { getCurrentFloor } from '../../utils/floor/current-floor.mjs';
import { SKILL_SOFT_CAP } from '../../utils/skill/rank-limits.mjs';
import { isStaticDefenseRow, meetsMinRank } from '../../utils/roll/damage-modifiers.mjs';
import { raceInForce } from '../../utils/character/overlay-state.mjs';
import { applyRowKind, getRowKind, kindOf } from '../../utils/row-kinds.mjs';

export const STAT_KEYS = ['str', 'int', 'con', 'dex', 'cha'];

/**
 * One ability's gear and buff bonuses (the one code path for the live actor and the floor simulator's payload).
 * Live percents (gear in live mode or with no lock, buffs and debuffs always) are summed per stat and floored once;
 * the gear's share is floored on its own so the sheet can split the two columns.
 * A row with `beforePercent` also adds its flat to the base the live percents of that stat are taken from (core p. 136,
 * "+5 Strength" then "doubled" reads (10 + 5) x 2): the gear column's percents use the gear's early flats, the total
 * uses every early flat on the stat. A gear percent locked at equip is a stored number and is not re-worked.
 * @param {number} unenhanced the score a percent is taken from
 * @param {{flat?: number, pct?: number, early?: number}} [gearStat] `collectGearBonuses(...).stats[key]`
 * @param {number} [buffFlat] buff plus debuff flat total
 * @param {number} [buffPct] buff plus debuff percent total
 * @param {number} [buffEarly] buff plus debuff total of the `beforePercent` flats
 * @param {number} [buffLate] buff plus debuff total of the percents taken after the flats (`percentFrom: 'flats'`)
 * @returns {{gearBonus: number, buffBonus: number}}
 */
export function statBonuses(unenhanced, gearStat, buffFlat = 0, buffPct = 0, buffEarly = 0, buffLate = 0) {
  const gearPct = gearStat?.pct || 0;
  const gearBase = unenhanced + (gearStat?.early || 0);
  const base = gearBase + buffEarly;
  const gearPctBonus = roundPercent(gearBase, gearPct);
  const totalPctBonus = roundPercent(base, gearPct + buffPct);
  // Percents taken after the flats (G12 b): one base, the unenhanced score and every flat in force (a locked gear percent
  // is not a flat); the percents of such rows add and are floored once, so none counts another.
  const gearLate = gearStat?.late || 0;
  const lateBase = unenhanced + (gearStat?.plain ?? gearStat?.flat ?? 0) + buffFlat;
  const gearLateBonus = roundPercent(lateBase, gearLate);
  const totalLateBonus = roundPercent(lateBase, gearLate + buffLate);
  return {
    gearBonus: (gearStat?.flat || 0) + gearPctBonus + gearLateBonus,
    buffBonus: buffFlat + (totalPctBonus - gearPctBonus) + (totalLateBonus - gearLateBonus)
  };
}

const emptyStatMap = (make) => Object.fromEntries(STAT_KEYS.map(k => [k, make()]));

/** True when a stored base score means "not set" (null, undefined or empty string). Zero and negatives are real scores. */
export function isUnsetScore(raw) {
  return raw === null || raw === undefined || raw === '';
}

/**
 * Resolve an ability's base score. An unset or non-finite `unenhanced` falls back to `value`, then 10.
 * @param {{unenhanced?: *, value?: *}} ability
 * @returns {number}
 */
export function resolveBaseScore(ability) {
  const raw = ability?.unenhanced;
  const own = isUnsetScore(raw) ? NaN : Number(raw);
  if (Number.isFinite(own)) return own;
  const v = Number(ability?.value);
  return Number.isFinite(v) ? v : 10;
}

/**
 * The base score as stored (`_source`), whatever a transformation overlay makes of the derived `unenhanced`. Anything
 * that reads a score to write it back, or to show it in an input a save will submit, reads this (1193 a: while changed
 * the derived `unenhanced` is the form's body, the stored one still holds the original race's numbers).
 * @param {object} actor
 * @param {string} key a stat key
 * @returns {number}
 */
export function storedBaseScore(actor, key) {
  const stat = String(key ?? '').toLowerCase().trim();
  return resolveBaseScore(actor?.system?._source?.abilities?.[stat] ?? actor?.system?.abilities?.[stat]);
}

function addLimbs(sys, limbs) {
  const l = sys.limbModifiers || {};
  if (l.arms) limbs.arms += Number(l.arms) || 0;
  if (l.legs) limbs.legs += Number(l.legs) || 0;
  if (l.hands) limbs.hands += Number(l.hands) || 0;
}

/**
 * Equipped gear totals (ability scores from `grants[kind: stat]` rows, `drBonus`). Per stat `flat` is the sum of
 * the rows' `value` plus, in `fixed` mode, every row's `locked` number; `pct` is the sum of percents still
 * worked out live (every percent in `live` mode, a row with `locked: null` in `fixed` mode).
 * Resistances and immunities are typed `defenseModifiers` rows, summed separately by `collectStaticDefense`.
 * @param {object[]} equippedGear
 * A row with `percentFrom: 'flats'` sums its percent into `late` (taken by `statBonuses` from the score plus every flat, never
 * locked); `plain` is the flat sum without locked percent numbers (the base `late` is taken from).
 * @param {'fixed'|'live'} [mode] the `percentStatBonuses` setting
 * @param {{ tags?: Iterable<string> }} [wearer] the wearer's own tags: a row whose `condition` they do not match is skipped
 */
export function collectGearBonuses(equippedGear, mode = 'fixed', { tags } = {}) {
  const out = {
    stats: emptyStatMap(() => ({ flat: 0, pct: 0, early: 0, late: 0, plain: 0 })),
    dr: 0
  };
  const floor = statGrantFloor();
  for (const item of (equippedGear || [])) {
    const sys = item?.system;
    if (!sys) continue;
    if (Array.isArray(sys.grants)) {
      for (const g of sys.grants) {
        if (g?.kind !== 'stat' || (g.mode && g.mode !== 'fixed') || !grantInForce(g, tags)) continue;
        const slot = out.stats[String(g.stat ?? '').toLowerCase().trim()];
        if (!slot) continue;
        const value = statGrantValue(g, { floor });
        slot.flat += value;
        slot.plain += value;
        if (g.beforePercent === true) slot.early += value;
        const percent = Number(g.percent) || 0;
        if (!percent) continue;
        if (percentAfterFlats(g.percentFrom)) { slot.late += percent; continue; }
        const locked = g.locked === null || g.locked === undefined || g.locked === '' ? NaN : Number(g.locked);
        if (mode === 'fixed' && Number.isFinite(locked)) slot.flat += locked;
        else slot.pct += percent;
      }
    }
    out.dr += Number(sys.drBonus) || 0;
  }
  return out;
}

/**
 * Totals of the typed `defenseModifiers` rows that hold without an incoming attack:
 * - `tempHp` and `evade` rows apply when their condition matches the defender's own `self.*` tags (empty matches);
 * - `resistance`, `immunity` and `dr` rows apply only when their condition is empty. A conditioned row can
 *   name attack tags, so it is decided per hit by `collectDefenseModifiers` instead (never counted twice);
 * - `reduction` rows are always decided per hit.
 * @param {object[]} sources items or buff-slot entries carrying `defenseModifiers`
 * @param {{ tags: Iterable<string> }} derivedContext a `derived` RollContext of the defender (its `self.*` tags)
 */
export function collectStaticDefense(sources, derivedContext) {
  const out = { dr: 0, drFactor: 1, drFactorSources: [], evade: 0, tempHp: 0, slotCount: 0, topSlotAdd: 0, resistances: new Set(), immunities: new Set() };
  for (const source of (sources || [])) {
    const rows = source?.system?.defenseModifiers ?? source?.defenseModifiers;
    if (!Array.isArray(rows)) continue;
    for (const row of rows) {
      if (!row || row.disabled === true || !isStaticDefenseRow(row, derivedContext) || !meetsMinRank(source, row)) continue;
      applyRowKind('defenseModifiers', getRowKind('defenseModifiers', kindOf('defenseModifiers', row)), 'derived', out, row, { source, tags: derivedContext.tags });
    }
  }
  return out;
}

/**
 * Add every `grants[kind: stat]` row of a buff or debuff into `stats` (flat deltas) and `pct` (percent sums).
 * Buff and debuff percents are always live whatever the setting: they never lock. A `beforePercent` row's flat is
 * also summed into `early` (the base the percents are taken from).
 */
function addStatGrants(sys, stats, pct, floored, early, late, floor, tags) {
  for (const g of (Array.isArray(sys?.grants) ? sys.grants : [])) {
    if (g?.kind !== 'stat' || (g.mode && g.mode !== 'fixed') || !grantInForce(g, tags)) continue;
    const key = String(g.stat ?? '').toLowerCase().trim();
    if (!key || stats[key] === undefined) continue;
    const value = statGrantValue(g, { floor });
    stats[key] += value;
    if (percentAfterFlats(g.percentFrom)) late[key] += Number(g.percent) || 0;
    else pct[key] += Number(g.percent) || 0;
    if (g.beforePercent === true) early[key] += value;
    // A negative row with a `floor` never takes the score below it (D5); the highest floor on a stat wins.
    const minimum = Number(g.floor);
    if (floored && value < 0 && Number.isFinite(minimum) && minimum > 0) {
      const slot = floored[key] ?? (floored[key] = { sum: 0, floor: 0 });
      slot.sum += value;
      slot.floor = Math.max(slot.floor, minimum);
    }
  }
}

/** Merge the `floored` maps of the buff and debuff sums: per stat, the summed floored rows and the highest floor. */
export function mergeFloored(...maps) {
  const out = {};
  for (const map of maps) {
    for (const [key, slot] of Object.entries(map || {})) {
      const into = out[key] ?? (out[key] = { sum: 0, floor: 0 });
      into.sum += slot.sum;
      into.floor = Math.max(into.floor, slot.floor);
    }
  }
  return out;
}

/**
 * Active buff totals (`getActiveBuffs()` entries: `{ system, ...system }`): ability scores (`grants[kind: stat]` rows),
 * and limbs. Temp HP, resistance and immunity come from `defenseModifiers` rows (`collectStaticDefense`).
 * @param {object[]} activeBuffs
 * @param {{ tags?: Iterable<string> }} [wearer] the holder's own tags (see {@link collectGearBonuses})
 */
export function collectBuffBonuses(activeBuffs, { tags } = {}) {
  const out = {
    stats: emptyStatMap(() => 0),
    pct: emptyStatMap(() => 0),
    early: emptyStatMap(() => 0),
    late: emptyStatMap(() => 0),
    limbs: { arms: 0, legs: 0, hands: 0 },
    floored: {}
  };
  const floor = statGrantFloor();

  for (const buff of (activeBuffs || [])) {
    if (!buff) continue;
    const bSys = buff.system || buff;
    addLimbs(bSys, out.limbs);
    addStatGrants(bSys, out.stats, out.pct, out.floored, out.early, out.late, floor, tags);
  }
  return out;
}

/**
 * Resolve equipped gear `persistentDebuffs` references (names are slugged to identifiers) to debuff
 * documents or catalog definitions, so their `limbModifiers` and stat grants are read. A reference
 * the actor already owns as a debuff item is skipped (the item counts itself); one that matches no
 * catalog entry stays a name-only stub carrying just its identifier (roll modifiers key on it).
 * @param {Iterable<object>} items - the actor's items
 * @param {object[]} equippedGear
 * @returns {object[]} debuff-like objects with `name`, `system.identifier`, and the source gear ids
 */
export function resolvePersistentDebuffs(items, equippedGear) {
  const owned = new Set();
  for (const i of (items || [])) {
    if (i?.type === 'debuff' && i.system?.identifier) owned.add(i.system.identifier);
  }
  const out = [];
  const seen = new Set();
  for (const gear of (equippedGear || [])) {
    const refs = Array.isArray(gear?.system?.persistentDebuffs) ? gear.system.persistentDebuffs : [];
    for (const ref of refs) {
      const identifier = slugifyIdentifier(ref);
      if (!identifier || owned.has(identifier) || seen.has(identifier)) continue;
      seen.add(identifier);
      const def = findCatalogEntry('debuffs', identifier);
      const system = { ...(def?.system || {}), identifier };
      out.push({
        name: def?.name || String(ref),
        system,
        sourceGearId: gear.id || gear._id,
        sourceGearName: gear.name
      });
    }
  }
  return out;
}

/**
 * Embedded debuff items plus resolved equipped-gear persistent debuffs (limb modifiers and `grants[kind: stat]` rows).
 * @param {object[]} debuffItems - owned debuff items plus the output of {@link resolvePersistentDebuffs}
 */
export function collectDebuffEffects(debuffItems, { tags } = {}) {
  const out = { stats: emptyStatMap(() => 0), pct: emptyStatMap(() => 0), early: emptyStatMap(() => 0), late: emptyStatMap(() => 0), limbs: { arms: 0, legs: 0, hands: 0 }, floored: {} };
  const floor = statGrantFloor();
  for (const debuff of (debuffItems || [])) {
    const dSys = debuff.system || {};
    addLimbs(dSys, out.limbs);
    addStatGrants(dSys, out.stats, out.pct, out.floored, out.early, out.late, floor, tags);
  }
  return out;
}

const isTagBonus = (g) => g?.kind === 'rank_bonus';

/**
 * rank_bonus grants: equipped gear, active buffs, embedded class and race items.
 * @returns {Array<{query?: object, tag?: string, value?: number, floor?: number, onlyIfOwned?: boolean}>}
 */
export function collectTagBonusGrants({ equippedGear = [], activeBuffs = [], items = [], tags } = {}) {
  const out = [];
  let anonymous = 0;
  // Each row remembers its source item so rows from one item can be reduced to the largest per skill.
  const take = (item) => {
    const list = item?.system?.grants;
    if (!Array.isArray(list)) return;
    const sourceKey = String(item.id ?? item.uuid ?? item._id ?? '') || `anonymous-${anonymous++}`;
    for (const g of list) if (isTagBonus(g) && grantInForce(g, tags)) out.push({ ...g, sourceKey });
  };
  for (const i of equippedGear) take(i);
  for (const b of activeBuffs) take(b);
  for (const i of items) if (i?.type === 'class' || (i?.type === 'race' && raceInForce(items, i))) take(i);
  return out;
}

/**
 * rank_raise grants: the sources' rows (equipped gear and active buffs) plus the embedded class and race items in force.
 * A row whose Rank comes from its carrier (`floorFrom: 'rank'`) is marked `fromCarrier` when it also opts in (`giveIfMissing`) to give the skill to a holder who has none.
 * @returns {Array<{identifier?: string, tag?: string, query?: object, floor: number, value: number, fromCarrier?: boolean}>}
 */
export function collectRankRaiseGrants({ sources = [], items = [], tags } = {}) {
  const out = [];
  const take = (item) => {
    const list = item?.system?.grants;
    if (!Array.isArray(list)) return;
    for (const g of list) {
      if (g?.kind !== 'rank_raise' || (g.mode && g.mode !== 'fixed') || rowWaitsForPick(g) || !grantInForce(g, tags)) continue;
      // A row that names its Skill and opts in (`giveIfMissing`) gives the Skill at its own `floor` to a holder who has none (12.43d)
      if (g.floorFrom !== 'rank') { out.push(g.giveIfMissing === true && g.identifier ? { ...g, fromCarrier: true } : g); continue; }
      // Rank N is the stored Rank of the buff carrying the row; a carrier with no Rank (any other item, a buff nothing
      // applied) drops the row, since with floor 0 its value would raise every Rank.
      const rank = item.type === 'buff' ? Number(item.system?.rank) || 0 : 0;
      if (rank >= 1) out.push({ ...g, floor: rank, fromCarrier: g.giveIfMissing === true });
    }
  };
  for (const s of sources) take(s);
  for (const i of items) if (i?.type === 'class' || (i?.type === 'race' && raceInForce(items, i))) take(i);
  return out;
}

/**
 * The rank_bonus and rank_raise rows that reach an actor's Skills and Spells: the gear whose Ranks count, the active
 * buffs, and the class and race in force. One definition for owned Skills (prepareDerivedItemRanks) and granted ones
 * (buildSkillStandIn).
 * @param {{ gear?: object[], activeBuffs?: object[], items?: object[], tags?: Iterable<string> }} sources
 * @returns {{ tagGrants: object[], rankRaises: object[] }}
 */
export function skillRankRows({ gear = [], activeBuffs = [], items = [], tags } = {}) {
  return {
    tagGrants: collectTagBonusGrants({ equippedGear: gear, activeBuffs, items, tags }),
    rankRaises: collectRankRaiseGrants({ sources: [...gear, ...activeBuffs], items, tags })
  };
}

/**
 * A Rank after its rank_raise rows: each row takes a Rank below its `floor` up to the floor and a Rank at or above it
 * up by `value`; the best row wins and a Rank is never lowered.
 * @param {number} pre the acting Rank before the rows
 * @param {Array<{floor: number, value: number}>} rows the rows that match the skill or spell
 * @returns {number}
 */
export function raisedRank(pre, rows) {
  let best = pre;
  for (const r of rows) best = Math.max(best, pre < Number(r.floor) ? Number(r.floor) : pre + (Number(r.value) || 0));
  return best;
}

/** The rank_raise rows that apply to an owned skill or spell (its identifier, a tag, or a tag query). */
export function raiseRowsFor(item, rankRaises) {
  if (!rankRaises?.length) return [];
  const rawTags = item.allTags instanceof Set ? item.allTags : getItemAllTags(item);
  const tagSet = rawTags instanceof Set ? rawTags : new Set(rawTags || []);
  const id = item.system?.identifier;
  // An emptied query names nothing: it matches no Skill or Spell.
  const queryMatches = (query) => Boolean(query && isNonEmptyTagQuery(query) && matchesTagQuery(tagSet, query));
  return rankRaises.filter((g) => (g.identifier && g.identifier === id) || (g.tag && tagSet.has(g.tag)) || queryMatches(g.query));
}

/**
 * Display name of the catalog skill or spell with this `system.identifier`, or '' when the catalog
 * has none. The rank pipeline keys gear bonuses by normalized name; the identifier is what resolves it.
 */
export function catalogNameFor(identifier, catalogs) {
  if (!identifier) return '';
  for (const list of catalogs) {
    const hit = (list || []).find(d => d?.system?.identifier === identifier);
    if (hit) return hit.name;
  }
  return '';
}

/**
 * Name the sheet shows for a skill or spell grant: the catalog document with the grant's
 * `system.identifier`, else the row's `label`. Display only; nothing resolves a grant by this name.
 * @param {{identifier?: string, label?: string}} grant
 * @param {'skill'|'spell'} kind
 * @returns {string}
 */
export function grantDisplayName(grant, kind) {
  const catalogs = [catalogEntries(kind === 'spell' ? 'spells' : 'skills')];
  return catalogNameFor(grant?.identifier, catalogs) || grant?.label || grant?.identifier || '';
}

/** Key of a gear skill/spell bonus entry: a skill and a spell with the same identifier never collide. */
export function gearGrantKey(kind, identifier) {
  return `${kind}:${identifier}`;
}

/**
 * Gear skill and spell bonuses from equipped gear `grants` rows of kind `skill` / `spell`, keyed
 * {@link gearGrantKey}. A row's `value` adds to the owned skill or spell with that `system.identifier`; a spell row's
 * `rank` is the rank an unowned spell is granted at. Names are never matched.
 * @param {{ tags?: Iterable<string> }} [wearer] the wearer's own tags: a row whose `condition` they do not match is skipped
 * @returns {Map<string, {kind: 'skill'|'spell', identifier: string, bonus: number, rank: number, cooldown: ({value: number, unit: string, scaleBy: object|null}|null), label: string, sources: string[], itemIds: string[], grantSources: {itemId: string, key: string, grantIndex: number, rank: number}[]}>}
 */
export function collectGearSkillBonuses(equippedGear, { tags } = {}) {
  const map = new Map();
  for (const item of (equippedGear || [])) {
    const grants = item?.system?.grants;
    if (!Array.isArray(grants)) continue;
    for (const [grantIndex, g] of grants.entries()) {
      if ((g?.kind !== 'skill' && g?.kind !== 'spell') || g.mode === 'choice' || rowWaitsForPick(g) || !grantInForce(g, tags)) continue;
      const identifier = String(g.identifier ?? '').trim();
      if (!identifier) continue;
      const key = gearGrantKey(g.kind, identifier);
      if (!map.has(key)) map.set(key, { kind: g.kind, identifier, bonus: 0, rank: 0, cooldown: null, label: String(g.label ?? ''), sources: [], itemIds: [], grantSources: [] });
      const entry = map.get(key);
      const bonus = gearSkillGrantBonus(g);
      entry.bonus += bonus;
      entry.itemIds.push(item.id ?? item._id ?? '');
      if (g.kind === 'spell') {
        const rowRank = Number(g.rank) || 1;
        const rowCooldown = normalizeTiming(g.cooldown);
        // The shown spell is the highest-Rank row in force: its cooldown, or none when that row has none (7.5)
        if (rowRank > entry.rank) entry.cooldown = rowCooldown.unit ? rowCooldown : null;
        else if (rowRank === entry.rank && !entry.cooldown && rowCooldown.unit) entry.cooldown = rowCooldown;
        entry.rank = Math.max(entry.rank, rowRank);
        entry.sources.push(bonus ? `${item.name} (+${bonus})` : item.name);
        // Where the use record lives: on this gear, under `grant.spell.<identifier>` (3.12c)
        entry.grantSources.push({ itemId: item.id ?? item._id ?? '', key: `grant.spell.${identifier}`, grantIndex, rank: Number(g.rank) || 1 });
      } else {
        entry.sources.push(`${item.name} (+${bonus})`);
      }
    }
  }
  return map;
}

/**
 * The gear bonus entry for an owned skill or spell: the entry for its `system.identifier`.
 * @param {Map<string, object>} gearSkillBonuses from {@link collectGearSkillBonuses}
 * @param {object} item an owned skill or spell
 * @param {'skill'|'spell'} [kind] defaults to the item's type
 */
export function gearBonusEntryFor(gearSkillBonuses, item, kind = item?.type) {
  const id = item?.system?.identifier;
  if (!id || !gearSkillBonuses) return undefined;
  return gearSkillBonuses.get(gearGrantKey(kind, id));
}

/** A row's identity for stacking: tag or query (key order ignored), floor and onlyIfOwned. */
function rowIdentity(g) {
  const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object'
    ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
  return JSON.stringify([g.tag || null, g.tag ? null : canon(g.query ?? null), Number(g.floor) || 0, Boolean(g.onlyIfOwned)]);
}

/**
 * The `rank_bonus` total for one skill or spell. Across source items the rows add. Within one source, rows that match the
 * item and differ give only the largest (a fire row and an ice row do not both lift a fire-and-ice spell). Identical
 * rows on one source (the same benefit taken twice) add first, and the largest group counts.
 */
function tagBonusFor(item, tagGrants) {
  if (!tagGrants?.length) return 0;
  const rawTags = item.allTags instanceof Set ? item.allTags : getItemAllTags(item);
  const tagSet = rawTags instanceof Set ? rawTags : new Set(rawTags || []);
  const baseRank = Number(item.system?.rank) || 0;
  const clamp = (g, val) => (g.floor > 0 && val < 0 ? Math.max(val, g.floor - baseRank) : val);
  const groups = new Map();
  for (const g of tagGrants) {
    const matches = g.tag ? tagSet.has(g.tag) : Boolean(g.query && isNonEmptyTagQuery(g.query) && matchesTagQuery(tagSet, g.query));
    if (!matches) continue;
    if (g.onlyIfOwned && baseRank <= 0) continue;
    const key = g.sourceKey ?? Symbol('row');
    const id = rowIdentity(g);
    if (!groups.has(key)) groups.set(key, new Map());
    const sources = groups.get(key);
    const group = sources.get(id);
    if (group) group.sum += Number(g.value) || 0;
    else sources.set(id, { row: g, sum: Number(g.value) || 0 });
  }
  let bonus = 0;
  for (const sources of groups.values()) {
    bonus += Math.max(...[...sources.values()].map(({ row, sum }) => clamp(row, sum)));
  }
  return bonus;
}

const signed = (n) => (n >= 0 ? `+${n}` : `${n}`);

/**
 * Writes item.system.{itemBonus, boonBonus, modifiedRank, totalSkill, statMod} and the
 * document accessors (baseRank, itemBonus, ..., itemSources).
 * The one place a skill's acting Rank is derived: with `highRankActive` false (a crawler below the Sixth Floor), a stored
 * Rank past the soft cap acts as the soft cap, and so does the whole derived Rank, so every reader of `modifiedRank` follows.
 */
export function deriveSkillRanks(skills, { abilities, gearSkillBonuses = new Map(), tagGrants = [], rankRaises = [], animalSkillsLocked = false, skillSuppressions = [], highRankActive = true, ranksFollowFloor = false, formLocked = () => false, shapeLocked = () => false } = {}) {
  // The soft cap holds for the derived Rank too (gear, buffs and raises included), not only the stored one
  // Each skill's itemBonus (gear + tag grants) is computed once and used in both passes.
  const bonuses = new Map();
  for (const item of skills) {
    const gearData = gearBonusEntryFor(gearSkillBonuses, item, 'skill');
    bonuses.set(item, (gearData ? gearData.bonus : 0) + tagBonusFor(item, tagGrants));
  }

  // Weapon groups are tags (`weaponGroup.*`), not skills: there is no group-skill type bonus.
  for (const item of skills) {
    // An owner whose Ranks follow the Floor (a pet): the Floor is the Rank; nothing stored counts, only gear and buffs add.
    const storedRank = ranksFollowFloor ? getCurrentFloor() : baseRankOf(item);
    const baseRank = highRankActive || ranksFollowFloor ? storedRank : Math.min(storedRank, SKILL_SOFT_CAP);
    const gearData = gearBonusEntryFor(gearSkillBonuses, item, 'skill');
    const itemBonus = bonuses.get(item);
    const boonBonus = ranksFollowFloor ? 0 : Number(item.system?.boonBonus) || 0;
    const preRank = Math.max(0, baseRank + itemBonus + boonBonus);
    const raisedTo = raisedRank(preRank, raiseRowsFor(item, rankRaises));
    const modifiedRank = !highRankActive && !ranksFollowFloor ? Math.min(raisedTo, SKILL_SOFT_CAP) : raisedTo;
    const raiseBonus = raisedTo - preRank;
    const stat = item.system?.stat || 'str';
    const statMod = abilities?.[stat]?.mod ?? 0;
    const totalSkill = modifiedRank + statMod;

    if (item.system) {
      item.system.itemBonus = itemBonus;
      item.system.boonBonus = boonBonus;
      item.system.raiseBonus = raiseBonus;
      item.system.modifiedRank = modifiedRank;
      item.system.effectiveRank = modifiedRank;
      item.system.totalSkill = totalSkill;
      item.system.statMod = statMod;
    }
    item.baseRank = baseRank;
    item.storedRank = storedRank;
    item.itemBonus = itemBonus;
    item.boonBonus = boonBonus;
    item.raiseBonus = raiseBonus;
    item.modifiedRank = modifiedRank;
    item.effectiveRank = modifiedRank;
    item.statMod = statMod;
    item.statModStr = signed(statMod);
    item.totalSkill = totalSkill;
    item.totalSkillStr = signed(totalSkill);
    item.itemSources = gearData ? gearData.sources.join(', ') : '';

    // Animal skills (`skillGroup.animal`) are kept but unusable while the actor is locked out of them, and a skill a smite
    // suppresses is unusable too, and so is one a form created that is not the form in force (permissive: all are a Rule Break)
    const tags = getItemAllTags(item);
    const unusableReason = animalSkillsLocked && tags.has?.(ANIMAL_TAGS.skill) ? 'animal'
      : matchesAnySuppression(tags, skillSuppressions) ? 'smite'
        : formLocked(item) ? 'form'
          : shapeLocked(item) ? 'shape' : '';
    setUnusable(item, unusableReason);
  }
}

/** Writes the derived `unusable` flag and its reason on an item and its data (the item sheet and the roll gate both read them). */
function setUnusable(item, reason) {
  const unusable = reason !== '';
  if (item.system) { item.system.unusable = unusable; item.system.unusableReason = reason; }
  item.unusable = unusable;
  item.unusableReason = reason;
}

/**
 * Marks each attack item whose `usableWhile` lock does not hold unusable, reason `'shape'` (a Chomp that works only in the shark form).
 * Attacks derive no Rank here: this pass only writes `unusable` and `unusableReason`.
 * @param {object[]} attacks the actor's attack items
 * @param {(item: object) => boolean} shapeLocked
 */
export function deriveAttackLocks(attacks, shapeLocked) {
  for (const item of attacks) setUnusable(item, shapeLocked(item) ? 'shape' : '');
}

/**
 * An animal-origin actor (`species.animal`) that holds a race item whose tags do not include `creature.animal`
 * (and carries `creature.animal` from nowhere else, e.g. a polymorph buff) cannot use its animal skills.
 * Derived on every prepare: nothing is stored, so race swaps, reverts and polymorph need no bookkeeping.
 * @param {Set<string>} tagSet the actor's collected tag set
 * @param {object[]} items the actor's items
 * @returns {boolean}
 */
export function animalSkillsLockedFor(tagSet, items = []) {
  if (!tagSet?.has?.(ANIMAL_TAGS.origin)) return false;
  if (tagSet.has(ANIMAL_TAGS.creature)) return false;
  return items.some(i => i?.type === 'race');
}

/**
 * Writes spell.system.{itemBonus, modifiedRank, effectiveRank, statMod} and spell.{baseRank, itemBonus, modifiedRank, effectiveRank, statMod, statModStr}.
 * baseRank = Number(rank) || 1; modifiedRank = Math.max(1, baseRank + itemBonus).
 */
export function deriveSpellRanks(spells, { abilities, gearSkillBonuses = new Map(), tagGrants = [], rankRaises = [], ranksFollowFloor = false, highRankActive = true, shapeLocked = () => false } = {}) {
  for (const spell of spells) {
    const storedRank = Number(spell.system?.rank) || 1;
    // A stored Rank past the soft cap acts at the soft cap below the Sixth Floor, as for a Skill (p. 128)
    const baseRank = ranksFollowFloor ? Math.max(1, getCurrentFloor()) : (highRankActive ? storedRank : Math.min(storedRank, SKILL_SOFT_CAP));
    const gearData = gearBonusEntryFor(gearSkillBonuses, spell, 'spell');
    const itemBonus = (gearData ? gearData.bonus : 0) + tagBonusFor(spell, tagGrants);
    const preRank = Math.max(1, baseRank + itemBonus);
    const raisedTo = raisedRank(preRank, raiseRowsFor(spell, rankRaises));
    const modifiedRank = !highRankActive && !ranksFollowFloor ? Math.min(raisedTo, SKILL_SOFT_CAP) : raisedTo;
    const raiseBonus = raisedTo - preRank;
    const stat = spell.system?.stat || 'int';
    const statMod = abilities?.[stat]?.mod ?? 0;
    if (spell.system) {
      spell.system.itemBonus = itemBonus;
      spell.system.raiseBonus = raiseBonus;
      spell.system.modifiedRank = modifiedRank;
      spell.system.effectiveRank = modifiedRank;
      spell.system.statMod = statMod;
    }
    spell.baseRank = baseRank;
    spell.itemBonus = itemBonus;
    spell.raiseBonus = raiseBonus;
    spell.modifiedRank = modifiedRank;
    spell.effectiveRank = modifiedRank;
    spell.statMod = statMod;
    spell.statModStr = signed(statMod);
    setUnusable(spell, shapeLocked(spell) ? 'shape' : '');
  }
}
