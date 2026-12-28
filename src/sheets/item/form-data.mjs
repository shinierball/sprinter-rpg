/**
 * Item sheet submit transforms, applied to the expanded form object in `_processFormData`.
 *
 * - Row tables submit as `system.<field>.<index>.<key>`; `expandObject` yields index-keyed objects,
 *   turned back into arrays here. Each submitted row is laid over the stored row at that index, so
 *   row keys without an input (an outcome's linked spell name, say) survive the save.
 * - Comma-separated list inputs become string arrays (authoring-time conversion; the author sees the result).
 * - A field with no input in the rendered form is left out, so the update leaves it untouched.
 * - Players cannot write GM-only fields (the gold value of gear and loot).
 */
import { enchantmentTemplateId } from '../../utils/loot/outcome-defaults.mjs';
import { normalizeOutcome } from '../../models/items/base-item-model.mjs';
import { isWeaponFlagShown } from '../../utils/gear/wield-mode.mjs';
import { objectRowArrayKeys, schemaFieldAt, storedTransform, toArray } from './util.mjs';
import { toStringList } from '../../utils/first-scalar.mjs';
import { ADVANCEMENT_ROUTE_DEFS, cleanRankLimits } from '../../utils/skill/advancement-routes.mjs';
import { trimRequirementRow } from './context-requirements.mjs';
import { GRANT_ROW_FIELDS, grantKeyOf } from './grant-row-fields.mjs';
import { PICK_ARRAYS } from '../../utils/gear/row-pick.mjs';
import { rowWaitsForPick } from '../../models/items/grant-validation.mjs';
import { mergeRowPick } from './row-pick-editor.mjs';

/** `system` paths holding string arrays that may be authored as comma-separated text. */
const STRING_LIST_PATHS = [
  'associatedSkills', 'optionalEffects',
  'healing.cleanseDebuffs', 'bonuses.buffs'
];

/**
 * `system` fields only a GM may change, by item type. A buff's `value` is its multiplier, not gold,
 * so it stays player-editable.
 */
export const GM_ONLY_FIELDS = Object.freeze({ gear: ['value', 'valueSet', 'minPrice'], loot: ['value', 'valueSet', 'minPrice'] });

/** Row arrays with their own merge (`mergeIndexedRows`). */
const INDEXED_ROW_PATHS = ['grants', 'rankLimits'];

/**
 * Submitted rows laid over the stored rows by index (the submitted count wins). The merge is deep, so a nested field
 * with no input (`scaleBy.where`, `condition`) survives; arrays inside a row are replaced, not merged.
 */
function mergeRows(stored, submitted) {
  const base = toArray(stored);
  return toArray(submitted).map((row, i) => {
    const prior = base[i];
    return prior && typeof prior === 'object' && row && typeof row === 'object'
      ? foundry.utils.mergeObject(foundry.utils.deepClone(prior), row, { inplace: false })
      : row;
  });
}

/** The limit a new Contingency `use` row starts with (D7.7): once a day. */
const USE_ROW_LIMIT = Object.freeze({ oncePer: 'day', limit: 1 });

/**
 * An `eventTriggers` row whose kind was just set to `use` and that names no limit scope starts
 * once a day (D7.11); a row that already was `use`, or names a scope, keeps what it has.
 */
function prefillUseLimit(stored, rows) {
  const before = toArray(stored);
  return rows.map((row, i) => {
    if (!row || typeof row !== 'object' || row.kind !== 'use' || before[i]?.kind === 'use' || row.oncePer) return row;
    return { ...row, ...USE_ROW_LIMIT };
  });
}

/** The blueprint's and a template's minimums: a blank input stores 0 (no minimum). */
const REQUIREMENT_KEYS = ['minSkillRank', 'minTableTier'];

/**
 * Submitted enchantment templates (a blueprint's, or an `enchant_item` outcome's) laid over the stored ones by index. A
 * template's tag queries, Amazing Success triggers and any row key without an input are kept; its material lines and each
 * `rows.<array>` are merged by index like any row table (the submitted count wins), so a key that was not submitted at all
 * stays as stored.
 */
function mergeTemplates(stored, submitted) {
  const base = toArray(stored);
  return toArray(submitted).map((tpl, i) => {
    const prior = foundry.utils.deepClone(base[i] ?? {});
    if (!tpl || typeof tpl !== 'object') return prior;
    const { materials, rows, ...scalars } = tpl;
    const out = foundry.utils.mergeObject(prior, scalars, { inplace: false });
    for (const key of REQUIREMENT_KEYS) if (scalars[key] !== undefined) out[key] = wholeFrom0(scalars[key]);
    if (materials !== undefined) out.materials = mergeRows(prior.materials, materials);
    if (rows && typeof rows === 'object') {
      out.rows = { ...(prior.rows ?? {}) };
      for (const key of Object.keys(rows)) out.rows[key] = clearBlankScale(mergeRows(prior.rows?.[key], rows[key]));
      if (out.rows.grants) out.rows.grants = out.rows.grants.map((row, j) => keepOneTarget(prior.rows?.grants?.[j], row));
    }
    return out;
  }).reduce((all, out, i) => {
    // The id is the label's slug: a changed label resets it (unique among the other templates of this list).
    const prior = base[i];
    const relabelled = out && typeof out === 'object' && prior && typeof prior === 'object' && String(out.label ?? '') !== String(prior.label ?? '');
    const others = () => [...all, ...base.slice(i + 1)].map((t) => t?.id);
    all.push(relabelled ? { ...out, id: enchantmentTemplateId(out.label, others()) } : out);
    return all;
  }, []);
}

/** The blueprint part's submission: a blank Difficulty override is null, material lines and templates merge by index. */
function mergeBlueprint(stored, submitted) {
  const out = { ...submitted };
  if (out.dc !== undefined) out.dc = blankToNull(out.dc);
  for (const key of REQUIREMENT_KEYS) if (out[key] !== undefined) out[key] = wholeFrom0(out[key]);
  if (out.materials !== undefined) out.materials = mergeRows(stored?.materials, out.materials);
  if (out.enchantments !== undefined) out.enchantments = mergeTemplates(stored?.enchantments, out.enchantments);
  return out;
}

/** An outcome's `enchantments` arrive as an index-keyed object (inputs named `system.outcomes.K.enchantments.N.…`): merge them with the stored list. */
function mergeOutcomeTemplates(stored, submitted) {
  const base = toArray(stored);
  const rows = submitted && typeof submitted === 'object' ? Object.entries(submitted) : [];
  for (const [key, row] of rows) {
    if (row && typeof row === 'object' && row.enchantments && typeof row.enchantments === 'object' && !Array.isArray(row.enchantments)) {
      row.enchantments = mergeTemplates(base[Number(key)]?.enchantments, row.enchantments);
    }
  }
  return submitted;
}

/** A modifier row's blank `scaleBy.source` means no scaling: the whole `scaleBy` is stored as null. */
function clearBlankScale(rows) {
  for (const row of rows) {
    if (row && typeof row === 'object' && row.scaleBy && typeof row.scaleBy === 'object' && !String(row.scaleBy.source ?? '').trim()) row.scaleBy = null;
  }
  return rows;
}

/** A timing object's blank `scaleBy.source` means no scaling: the whole `scaleBy` is stored as null; the amount is a number. */
export function cleanTiming(timing) {
  if (!timing || typeof timing !== 'object') return timing;
  const out = { ...timing };
  if (out.value !== undefined) out.value = Math.max(0, Number(out.value) || 0);
  if (out.scaleBy && typeof out.scaleBy === 'object' && !String(out.scaleBy.source ?? '').trim()) out.scaleBy = null;
  return out;
}

/**
 * A grant row whose editor shows both a skill (`identifier`) and a `tag` (a fixed rank raise or rank cap) names one of
 * them: a tag chosen in this submit clears the skill, and a skill chosen clears the tag, since the row would match either
 * (Question 1069 (a)). A save that changes neither leaves the row as it was.
 */
function keepOneTarget(prior, merged) {
  const fields = GRANT_ROW_FIELDS[grantKeyOf(merged)];
  if (!fields?.includes('identifier') || !fields.includes('tag')) return merged;
  const chosen = (field) => String(merged[field] ?? '').trim() !== '' && String(merged[field] ?? '') !== String(prior?.[field] ?? '');
  if (chosen('tag')) return { ...merged, identifier: '' };
  if (chosen('identifier')) return { ...merged, tag: '' };
  return merged;
}

/**
 * Rows edited in place by index (`system.grants`): the table shows only some rows, so each submitted row is laid over
 * the stored row with the same index and every other stored row is kept. Rows are added and removed by actions only.
 */
function mergeIndexedRows(stored, submitted) {
  const base = toArray(stored);
  const byIndex = submitted && typeof submitted === 'object' ? submitted : {};
  return base.map((prior, i) => {
    const row = byIndex[i] ?? byIndex[String(i)];
    if (!row || typeof row !== 'object' || !prior || typeof prior !== 'object') return prior;
    const merged = { ...prior, ...row };
    if (row.value !== undefined) merged.value = Number(row.value) || 0;
    if (row.rank !== undefined) merged.rank = Math.max(1, parseInt(row.rank, 10) || 1);
    if (row.pick !== undefined) merged.pick = mergeRowPick(prior.pick, row.pick);
    // A blank Skill keeps the stored one, except on a row that waits for its pick (12.45): it names none until chosen
    if (row.identifier !== undefined) merged.identifier = String(row.identifier ?? '').trim() || (rowWaitsForPick(merged) ? '' : prior.identifier);
    if (row.cooldown !== undefined) merged.cooldown = cleanTiming(row.cooldown);
    // A stat row's Minimum (7.1g): blank means no minimum, anything else a whole number from 0 up
    if (row.floor !== undefined) {
      const floor = blankToNull(row.floor);
      if (floor === null) delete merged.floor;
      else merged.floor = Math.max(0, Math.trunc(floor));
    }
    return keepOneTarget(prior, merged);
  });
}

/**
 * A debuff's Transformation section (7.1g): the form rows (`system.transform.forms.N.*`) laid over the stored rows by
 * index with their text trimmed. The effects have no input (their pick list writes them), so they stay as stored. A
 * debuff that is not a transformation has no section, so a submitted block is dropped rather than creating one.
 */
function cleanTransform(stored, submitted) {
  if (!stored || typeof stored !== 'object' || !submitted || typeof submitted !== 'object') return undefined;
  const out = { ...submitted };
  if (out.forms !== undefined) {
    out.forms = mergeRows(stored.forms, out.forms).map((row) => cleanFormRow(Object.fromEntries(
      Object.entries(row ?? {}).map(([key, value]) => [key, typeof value === 'string' ? value.trim() : value])
    )));
  }
  return out;
}

/** A form row's Health percent as a whole number from 0 to 100, and its on-enter refs as a list (the input is a comma list). */
function cleanFormRow(row) {
  const out = { ...row };
  if (out.atHealth !== undefined) out.atHealth = Math.min(100, Math.max(0, Math.trunc(Number(out.atHealth)) || 0));
  if (typeof out.onEnter === 'string') out.onEnter = out.onEnter.split(',').map((ref) => ref.trim()).filter(Boolean);
  return out;
}

/** A blank or non-numeric value becomes null; anything else is the number. */
function blankToNull(value) {
  if (value === null || value === undefined || String(value).trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** A whole number from 0 up; blank or not a number is 0. */
const wholeFrom0 = (value) => Math.max(0, Math.trunc(Number(value) || 0));

/**
 * A skill's or spell's applied-buff rows after the merge: blank number inputs are 0 (Within: no distance, Buff's Rank:
 * the item's own Rank, From Rank: every Rank) and a blank To Rank is null (no ceiling).
 */
function cleanAppliedBuffs(rows) {
  return rows.map((row) => {
    if (!row || typeof row !== 'object') return row;
    const out = { ...row };
    if (out.buff !== undefined) out.buff = String(out.buff ?? '').trim();
    if (out.range !== undefined) out.range = Math.max(0, Number(out.range) || 0);
    for (const key of ['minRank', 'rank']) if (out[key] !== undefined) out[key] = wholeFrom0(out[key]);
    if (out.maxRank !== undefined) {
      const max = blankToNull(out.maxRank);
      out.maxRank = max === null ? null : wholeFrom0(max);
    }
    return out;
  });
}

/** Rank-break tier fields holding a nullable timing override. */
const RANK_BREAK_TIMINGS = ['cooldown', 'duration'];
const RANK_BREAK_STRINGS = ['damageDice', 'baseDiceCountMod', 'buffsResistances', 'debuff', 'notes', 'damageType', 'debuffOn', 'rankDamageTiming'];
const RANK_BREAK_INTEGERS = ['rankDamageDice', 'rank', 'critMultiplier', 'baseDiceMultiplier', 'toHitBonus', 'checkBonus', 'rangeBonus', 'durationBonus', 'damageMultiplier'];
const RANK_BREAK_NESTED_INTEGERS = [['healing', 'barsBonus'], ['area', 'radiusBonus'], ['area', 'lineLengthBonus'], ['area', 'lineWidthBonus'], ['area', 'splashBonus'], ['tempBars', 'hpPerSlot'], ['contest', 'dcBonus'], ['interrupt', 'rangeBonus'], ['interrupt', 'drBonus'], ['onHit', 'healBonus']];
const RANK_BREAK_NESTED_STRINGS = [['healing', 'barsFormula'], ['healing', 'cleanseDebuff'], ['healing', 'restBenefit'], ['contest', 'onFailDebuff']];

/** Read a dotted path inside a plain object. */
function getPath(obj, path) {
  return path.split('.').reduce((cur, key) => (cur && typeof cur === 'object' ? cur[key] : undefined), obj);
}

/** Write a dotted path inside a plain object whose parents already exist. */
function setPath(obj, path, value) {
  const keys = path.split('.');
  const last = keys.pop();
  const parent = keys.reduce((cur, key) => cur?.[key], obj);
  if (parent && typeof parent === 'object') parent[last] = value;
}

/**
 * Coerce one submitted rank-break tier. Every submitted key is kept; known keys are trimmed or
 * parsed. Keys the form did not submit stay out (the update leaves them as stored).
 */
function cleanRankBreak(raw, stored = {}) {
  const out = { ...raw };
  // A tier's timing override is on only when stored (the Override toggle writes it); a stale or absent input never
  // creates one, and a null stays null (an override of `{ 0, '' }` would mean "no cooldown from this rank").
  for (const key of RANK_BREAK_TIMINGS) {
    if (out[key] === undefined || out[key] === null) continue;
    if (stored?.[key] && typeof stored[key] === 'object') out[key] = cleanTiming(out[key]);
    else delete out[key];
  }
  for (const key of RANK_BREAK_STRINGS) {
    if (out[key] !== undefined) out[key] = String(out[key] ?? '').trim();
  }
  for (const key of RANK_BREAK_INTEGERS) {
    if (out[key] !== undefined) out[key] = parseInt(out[key], 10) || 0;
  }
  if (out.critMultiplier !== undefined) out.critMultiplier = Math.max(1, out.critMultiplier);
  if (out.baseDiceMultiplier !== undefined) out.baseDiceMultiplier = Math.max(1, out.baseDiceMultiplier);
  if (out.damageMultiplier !== undefined) out.damageMultiplier = Math.max(1, out.damageMultiplier);
  if (out.debuffOn !== undefined && out.debuffOn !== 'crit') out.debuffOn = 'hit';
  if (out.rankDamageTiming !== undefined && out.rankDamageTiming !== 'roundEnd') out.rankDamageTiming = 'hit';
  if (out.rank !== undefined && out.rank < 1) delete out.rank;
  if (out.isArmorPiercing !== undefined) out.isArmorPiercing = Boolean(out.isArmorPiercing);
  for (const [group, key] of RANK_BREAK_NESTED_INTEGERS) {
    if (out[group]?.[key] !== undefined) out[group] = { ...out[group], [key]: parseInt(out[group][key], 10) || 0 };
  }
  for (const [group, key] of RANK_BREAK_NESTED_STRINGS) {
    if (out[group]?.[key] !== undefined) out[group] = { ...out[group], [key]: String(out[group][key] ?? '').trim() };
  }
  return out;
}

/** The item's stored rank-break map (its source, not prepared data). */
function storedRankBreaks(item) {
  const map = item._source?.system?.rankBreaks ?? item.system?._source?.rankBreaks ?? item.system?.rankBreaks;
  return map && typeof map === 'object' ? map : {};
}

/** `system.upgrades` summary of a spell's rank break (still read as the formatRankBreak fallback). */
function upgradeSummary(tier, existing) {
  if (tier.notes) return tier.notes;
  const parts = [];
  if (tier.damageDice) parts.push(`+${String(tier.damageDice).replace(/^\+/, '')} base damage`);
  if (tier.rankDamageDice) parts.push(`and ${tier.rankDamageDice} Rank damage die`);
  if (tier.debuff) parts.push(`and target gains the ${tier.debuff} Debuff`);
  return parts.length > 0 ? `${parts.join(', ')}.` : (existing || '');
}

/** Outcome rows: integer weights and per-type defaults (the item model's rules). Weights are relative, so no total is enforced. */
function cleanOutcomes(outcomes) {
  for (const out of outcomes) {
    if (out) normalizeOutcome(out);
  }
}

/**
 * The gear Weapon box on save. A flag never set (null) stays unset while the box still shows what the sheet drew, so a first
 * submit changes nothing and a hands-slot gear stays a weapon by default; unticking (or ticking against the default) stores it.
 */
function settleWeaponFlag(item, sys) {
  const stored = item.system ?? {};
  if (sys.isWeapon === undefined || stored.isWeapon != null) return;
  if (sys.isWeapon === isWeaponFlagShown(stored)) delete sys.isWeapon;
}

/**
 * The gold value input is blank while the worth is automatic: a blank or non-number stores 0 with
 * `valueSet` off, a typed number (0 included) stores it with `valueSet` on, so a save never turns the suggestion into a price.
 */
function settleGoldValue(sys) {
  if (sys.value === undefined) return;
  const typed = blankToNull(sys.value);
  sys.value = typed === null ? 0 : Math.max(0, Math.trunc(typed));
  sys.valueSet = typed !== null;
}

/**
 * Normalise an item sheet submission in place.
 * @param {COGItem} item the edited item (stored values fill gaps; never mutated)
 * @param {object} data expanded form data (`{ name, system: {...} }`), mutated and returned
 * @param {{ isGM: boolean }} options
 * @returns {object} data
 */
export function processItemFormData(item, data, { isGM } = {}) {
  const sys = data.system;
  if (!sys || typeof sys !== 'object') return data;

  if (item.type === 'gear') settleWeaponFlag(item, sys);
  if (!isGM) for (const field of GM_ONLY_FIELDS[item.type] ?? []) delete sys[field];
  if (isGM && (item.type === 'gear' || item.type === 'loot')) settleGoldValue(sys);

  for (const path of STRING_LIST_PATHS) {
    const value = getPath(sys, path);
    if (typeof value === 'string') setPath(sys, path, toStringList(value));
  }
  if (sys.outcomes !== undefined) sys.outcomes = mergeOutcomeTemplates(item.system?.outcomes, sys.outcomes);
  if (sys.blueprint && typeof sys.blueprint === 'object') sys.blueprint = mergeBlueprint(item.system?.blueprint, sys.blueprint);
  for (const path of objectRowArrayKeys(item)) {
    if (INDEXED_ROW_PATHS.includes(path) || sys[path] === undefined) continue;
    sys[path] = clearBlankScale(mergeRows(item.system?.[path], sys[path]));
    if (Object.hasOwn(PICK_ARRAYS, path)) sys[path] = sys[path].map((row) => (row && typeof row === 'object' && row.pick && typeof row.pick === 'object' ? { ...row, pick: mergeRowPick(null, row.pick) } : row));
  }
  if (Array.isArray(sys.eventTriggers)) sys.eventTriggers = prefillUseLimit(item.system?.eventTriggers, sys.eventTriggers);
  if (Array.isArray(sys.appliedBuffs)) sys.appliedBuffs = cleanAppliedBuffs(sys.appliedBuffs);
  // The Advancement box: a blank line is no limit (no row); a row naming a route the box does not show (a module's, gone) is kept.
  if (sys.rankLimits !== undefined) {
    const kept = toArray(item.system?.rankLimits).filter((row) => row && !Object.hasOwn(ADVANCEMENT_ROUTE_DEFS, row.route));
    sys.rankLimits = [...cleanRankLimits(toArray(sys.rankLimits)), ...kept];
  }
  if (sys.grants !== undefined) sys.grants = mergeIndexedRows(item.system?.grants, sys.grants);
  // A requirement row keeps only what its kind shows, so changing the kind leaves no stale Stat or reference behind; the
  // schema fills the rest with its initials.
  if (Array.isArray(sys.requirements)) {
    const element = schemaFieldAt(item, 'system.requirements')?.element;
    sys.requirements = sys.requirements.map((row) => {
      const trimmed = trimRequirementRow(row);
      return typeof element?.clean === 'function' ? element.clean(trimmed) : trimmed;
    });
  }
  if (sys.transform !== undefined) {
    const transform = cleanTransform(storedTransform(item), sys.transform);
    if (transform) sys.transform = transform; else delete sys.transform;
  }
  // A blank number input means "unset" for a nullable number: an attack's hit difficulty then falls back to the mob's Evade.
  if (sys.hitDifficulty !== undefined) sys.hitDifficulty = blankToNull(sys.hitDifficulty);
  // A Skill heal's slots per degree is a whole number from 0; a blank input is 0.
  if (sys.healing?.perDegree !== undefined) sys.healing.perDegree = wholeFrom0(sys.healing.perDegree);
  if (sys.cooldown && typeof sys.cooldown === 'object') sys.cooldown = cleanTiming(sys.cooldown);
  if (sys.durationConfig && typeof sys.durationConfig === 'object') sys.durationConfig = cleanTiming(sys.durationConfig);
  // A charges timeline is a timing too; a blank Amount means the timeline refills to the most (null).
  if (sys.charges?.recharge && typeof sys.charges.recharge === 'object') {
    sys.charges.recharge = cleanTiming(sys.charges.recharge);
    if (sys.charges.recharge.amount !== undefined) sys.charges.recharge.amount = blankToNull(sys.charges.recharge.amount);
  }
  // A buff's Mana scale: a blank Scale by stores no scaling
  if (sys.manaScaleBy && typeof sys.manaScaleBy === 'object' && !String(sys.manaScaleBy.source ?? '').trim()) sys.manaScaleBy = null;
  // A buff's activation cooldown is a timing too: a blank Scale by stores no scaling.
  if (sys.activation?.cooldown && typeof sys.activation.cooldown === 'object') sys.activation.cooldown = cleanTiming(sys.activation.cooldown);
  if (sys.area?.lasts && typeof sys.area.lasts === 'object') sys.area.lasts = cleanTiming(sys.area.lasts);
  // The Light section is always on the sheet, so its burn time posts on every save; an amount of 0 is an untimed light (null).
  if (sys.light?.duration && typeof sys.light.duration === 'object') {
    const burn = cleanTiming(sys.light.duration);
    sys.light.duration = burn.value > 0 ? burn : null;
  }

  if (sys.rankBreaks && typeof sys.rankBreaks === 'object') {
    // A break exists only once Add stored it, so a submitted key the item does not store is dropped.
    for (const key of Object.keys(sys.rankBreaks)) {
      if (!Object.hasOwn(storedRankBreaks(item), key)) { delete sys.rankBreaks[key]; continue; }
      sys.rankBreaks[key] = cleanRankBreak(sys.rankBreaks[key] ?? {}, item.system?.rankBreaks?.[key]);
    }
    if (item.type === 'spell' && sys.upgrades === undefined) {
      // A break is stored under an id its Add control made; the summary of a Rank is that of the break at the Rank.
      const stored = item.system?.rankBreaks ?? {};
      const existing = item.system?.upgrades ?? {};
      const atRank = (rank) => {
        const id = Object.keys({ ...stored, ...sys.rankBreaks }).find((key) => Number({ ...stored[key], ...sys.rankBreaks[key] }.rank) === rank);
        return id === undefined ? {} : { ...stored[id], ...sys.rankBreaks[id] };
      };
      sys.upgrades = {};
      for (const rank of [5, 10, 15, 20]) sys.upgrades[`rank${rank}`] = upgradeSummary(atRank(rank), existing[`rank${rank}`]);
    }
  }

  if (sys.outcomes !== undefined) cleanOutcomes(sys.outcomes);

  return data;
}
