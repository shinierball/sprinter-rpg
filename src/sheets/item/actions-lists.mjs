/**
 * Pill-list editors for string-array fields (associated skills, optional effects, cleanse debuffs), the shared multi-pick
 * list (persistent buffs/debuffs, aura resistances/immunities) and the buff/debuff scope toggles. Entries compare
 * case-insensitively.
 * Every handler runs with `this` = the item sheet.
 */
import { recommendedWeaponSkillIdentifiers, recommendedOptionalEffects } from './weapon-recommendations.mjs';
import { getCompendiumSkills } from './catalogs.mjs';
import { schemaFieldAt, swapWithNeighbour } from './util.mjs';
import { toStringList } from '../../utils/first-scalar.mjs';
import { slugifyIdentifier } from '../../utils/identifier.mjs';
import { configuredDamageTypes } from '../../utils/ui/field-options.mjs';

/** `system` path of each pill list, by the name used in its actions. */
export const LIST_FIELDS = Object.freeze({
  associatedSkills: 'associatedSkills',
  optionalEffects: 'optionalEffects',
  cleanseDebuffs: 'healing.cleanseDebuffs'
});

const readList = (item, path) => toStringList(path.split('.').reduce((cur, key) => cur?.[key], item.system));
const has = (list, value) => list.some((v) => v.toLowerCase() === value.toLowerCase());

/**
 * Append values not already present (case-insensitive) to a list field.
 * @returns {Promise<boolean>} true when the item changed
 */
async function addToList(item, path, values) {
  const current = readList(item, path);
  let changed = false;
  for (const raw of values) {
    const value = String(raw ?? '').trim();
    if (value && !has(current, value)) { current.push(value); changed = true; }
  }
  if (changed) await item.update({ [`system.${path}`]: current });
  return changed;
}

/** Remove a value (case-insensitive) from a list field. */
async function removeFromList(item, path, value) {
  const needle = String(value ?? '').trim().toLowerCase();
  await item.update({ [`system.${path}`]: readList(item, path).filter((v) => v.toLowerCase() !== needle) });
}

/** The damage types a typed damage-type entry is matched against (registry, else the defaults). */
const damageTypes = configuredDamageTypes;

/** A typed damage type in the registry's spelling ("fire" -> "Fire"); an unregistered type is kept as typed. */
const damageTypeValue = (raw) => {
  const value = String(raw ?? '').trim();
  return damageTypes().find((t) => t.toLowerCase() === value.toLowerCase()) ?? value;
};

/** A typed condition or debuff reference: an explicit `condition.*` / `id.debuff.*` tag is kept, anything else is a debuff identifier slug. */
const effectRefValue = (raw) => {
  const value = String(raw ?? '').trim().toLowerCase();
  return /^(condition|id\.debuff)\.[a-z0-9_.-]+$/.test(value) ? value : slugifyIdentifier(raw);
};

/** The `system` path of one debuff list of a loot item's trap effects. */
const trapEffectPath = (field) => `trap.effects.${field}`;

/**
 * Fields the shared multi-pick list (`pick-list.hbs`) may edit, by the `data-list` key its controls carry.
 * `custom` turns a typed entry into the stored value: identifier lists store the slug, damage types the registered
 * spelling. A key outside this table, or a path the item's schema lacks, is ignored.
 */
export const PICK_LISTS = Object.freeze({
  persistentBuffs: Object.freeze({ path: 'persistentBuffs', custom: slugifyIdentifier }),
  persistentDebuffs: Object.freeze({ path: 'persistentDebuffs', custom: slugifyIdentifier }),
  alsoApplies: Object.freeze({ path: 'alsoApplies', custom: slugifyIdentifier }),
  // The Stat Checks a debuff's escape offers (12.10b): stat keys
  escapeStats: Object.freeze({ path: 'escape.stats', custom: (raw) => String(raw ?? '').trim().toLowerCase() }),
  onHitDebuffs: Object.freeze({ path: 'onHit.debuffs', custom: effectRefValue }),
  evadeFailDebuffs: Object.freeze({ path: 'onHit.evadeFail.debuffs', custom: effectRefValue }),
  slotLossDebuffs: Object.freeze({ path: 'onHit.slotLoss.debuffs', custom: effectRefValue }),
  critDebuffs: Object.freeze({ path: 'onHit.crit.debuffs', custom: effectRefValue }),
  lethalDebuffs: Object.freeze({ path: 'onHit.lethal.debuffs', custom: effectRefValue }),
  // The types an attack with several damage types may have, one per roll (registered spelling, a typed type kept)
  baseDamageTypes: Object.freeze({ path: 'baseDamage.damageTypes', custom: damageTypeValue }),
  // The `area.*` paths below are spell and skill paths: `pickListFor` replaces `area` with the block the control names (`data-effect-root`: `area` or `aura`) when `auraKey` is set.
  grantedResistances: Object.freeze({ path: 'area.grantedResistances', auraKey: 'grantedResistances', custom: damageTypeValue }),
  grantedImmunities: Object.freeze({ path: 'area.grantedImmunities', auraKey: 'grantedImmunities', custom: damageTypeValue }),
  areaGrantedBuffs: Object.freeze({ path: 'area.grantedBuffs', auraKey: 'grantedBuffs', custom: slugifyIdentifier }),
  areaCleanseDebuffs: Object.freeze({ path: 'area.cleanseDebuffs', auraKey: 'cleanseDebuffs', custom: effectRefValue }),
  areaInflictedDebuffs: Object.freeze({ path: 'area.inflictedDebuffs', auraKey: 'inflictedDebuffs', custom: effectRefValue }),
  // The buffs and debuffs a transformation adds (7.1g): identifiers of either kind
  transformEffects: Object.freeze({ path: 'transform.effects', custom: slugifyIdentifier }),
  areaPulseConditions: Object.freeze({ path: 'area.pulseConditions', auraKey: 'pulseConditions', custom: effectRefValue }),
  // A list inside a row of `system.grants` (a stat pool's stats, a choice row's options): the control sits in an element
  // carrying `data-grant-path` and `data-grant-index`, and the whole `grants` array is written back.
  grantOptions: Object.freeze({ array: 'grants', rowField: 'options', custom: slugifyIdentifier }),
  // The same inside a row of `system.requirements` (the references a requirement accepts).
  requirementOptions: Object.freeze({ array: 'requirements', rowField: 'options', custom: slugifyIdentifier }),
  // A deity's rivals and signature skills and spells: identifiers.
  deityRivals: Object.freeze({ path: 'rivals', custom: slugifyIdentifier }),
  deitySignatureSkills: Object.freeze({ path: 'signature.skills', custom: slugifyIdentifier }),
  // A patron's performance Skills and its additional Skills and Spells: identifiers.
  patronPerformanceSkills: Object.freeze({ path: 'performanceSkills', custom: slugifyIdentifier }),
  patronSkills: Object.freeze({ path: 'skills', custom: slugifyIdentifier }),
  // The debuffs a trap lands at each degree of the victim's avoid check
  trapOnSuccess: Object.freeze({ path: trapEffectPath('onSuccess'), custom: effectRefValue }),
  trapOnFail: Object.freeze({ path: trapEffectPath('onFail'), custom: effectRefValue }),
  trapOnMajorFail: Object.freeze({ path: trapEffectPath('onMajorFail'), custom: effectRefValue }),
  trapOnCriticalFail: Object.freeze({ path: trapEffectPath('onCriticalFail'), custom: effectRefValue })
});

/** The blocks of an item an aura effect list may live in. */
const EFFECT_ROOTS = new Set(['area', 'aura']);

/** The `PICK_LISTS` entry a control names, or null when the key is unknown or the item has no such field. */
export function pickListFor(item, key, root) {
  const def = Object.hasOwn(PICK_LISTS, String(key ?? '')) ? PICK_LISTS[key] : null;
  if (!def) return null;
  // An aura list lives under the block its control names: a spell's or skill's `area` (a placed zone) or `aura`; a bare control means gear's `aura`, else `area`.
  const block = EFFECT_ROOTS.has(root) ? root : (item?.type === 'gear' ? 'aura' : 'area');
  const resolved = def.auraKey ? { ...def, path: `${block}.${def.auraKey}` } : def;
  const path = def.rowField ? `system.${def.array}.0.${def.rowField}` : `system.${resolved.path}`;
  return schemaFieldAt(item, path) ? resolved : null;
}

/** The index of the row a row-level pick control sits in (`[data-grant-index]`), or -1. */
function grantRowIndex(target) {
  const raw = target?.closest?.('[data-grant-path]')?.dataset?.grantIndex;
  const idx = Number(raw);
  return raw === undefined || raw === '' || !Number.isInteger(idx) ? -1 : idx;
}

/**
 * Edit the pick list inside one row of a row array (`def.array`): `edit(list)` returns the new list, or null for no
 * change. The whole array is written back, because a dotted update into an array is not safe on a real document.
 * @returns {Promise<boolean>} true when the item was updated
 */
async function editRowList(item, def, index, edit) {
  const rows = (Array.isArray(item.system?.[def.array]) ? item.system[def.array] : []).map((row) => foundry.utils.deepClone(row));
  if (index < 0 || index >= rows.length) return false;
  const next = edit(toStringList(rows[index][def.rowField]));
  if (!next) return false;
  rows[index][def.rowField] = next;
  await item.update({ [`system.${def.array}`]: rows });
  return true;
}

/** Actions of the shared multi-pick list. Each control names its field with `data-list`. */
export const PICK_LIST_ACTIONS = {
  /** Change action on the unnamed Add select; the chosen option's `data-list` names the field. */
  async addPick(event, target) {
    if (!this.isEditable) return;
    const option = target?.selectedOptions?.[0] ?? [...(target?.querySelectorAll?.('option') ?? [])].find((o) => o.selected);
    const def = pickListFor(this.item, option?.dataset?.list, option?.dataset?.effectRoot);
    const value = String(option?.value ?? '').trim();
    if (!def || !value) return;
    if (def.rowField) {
      await editRowList(this.item, def, grantRowIndex(target), (list) => (has(list, value) ? null : [...list, value]));
      return;
    }
    await addToList(this.item, def.path, [value]);
  },
  /** Button (`data-list`) next to the unnamed text input inside `[data-custom-entry]`. */
  async addCustomPick(event, target) {
    if (!this.isEditable) return;
    const def = pickListFor(this.item, target?.dataset?.list, target?.dataset?.effectRoot);
    const input = target?.closest?.('[data-custom-entry]')?.querySelector('input');
    if (!def || !input) return;
    const value = def.custom(input.value);
    if (!value) return;
    if (def.rowField) {
      if (await editRowList(this.item, def, grantRowIndex(target), (list) => (has(list, value) ? null : [...list, value]))) input.value = '';
      return;
    }
    if (await addToList(this.item, def.path, [value])) input.value = '';
  },
  /** The chip's remove link (`data-list`, `data-value`). */
  async removePick(event, target) {
    if (!this.isEditable) return;
    const def = pickListFor(this.item, target?.dataset?.list, target?.dataset?.effectRoot);
    if (!def) return;
    if (def.rowField) {
      const needle = String(target.dataset.value ?? '').trim().toLowerCase();
      await editRowList(this.item, def, grantRowIndex(target), (list) => list.filter((v) => v.toLowerCase() !== needle));
      return;
    }
    await removeFromList(this.item, def.path, target.dataset.value);
  }
};

/** The three actions of one pill editor: pick from a select, type a custom entry, remove a pill. */
function listActions(name, path, removeKey) {
  const cap = name[0].toUpperCase() + name.slice(1);
  return {
    /** Change action on the unnamed picker select. */
    async [`add${cap}`](event, target) {
      if (!this.isEditable) return;
      await addToList(this.item, path, [target.value]);
    },
    /** Button next to an unnamed text input inside `[data-custom-entry]`. */
    async [`addCustom${cap}`](event, target) {
      if (!this.isEditable) return;
      const input = target.closest('[data-custom-entry]')?.querySelector('input');
      if (!input) return;
      const value = input.value;
      if (await addToList(this.item, path, [value])) input.value = '';
    },
    async [`remove${cap}`](event, target) {
      if (!this.isEditable) return;
      await removeFromList(this.item, path, target.dataset[removeKey]);
    }
  };
}

/** Swap one entry of a list field with its neighbour (`up` or `down`); out of range does nothing. */
async function moveInList(item, path, index, direction) {
  const list = swapWithNeighbour(readList(item, path), index, direction);
  if (list) await item.update({ [`system.${path}`]: list });
}

/** The editable fields of a cast option row and how a control's value becomes the stored one (12.19). */
const CAST_OPTION_FIELDS = Object.freeze({
  // The id a macro names (`castOption`); a blank id is not stored (the schema needs one)
  id: (target) => String(target.value ?? '').trim(),
  label: (target) => String(target.value ?? '').trim(),
  // Blank = the spell's own Mana (null)
  manaCost: (target) => (String(target.value ?? '').trim() === '' ? null : Math.max(0, parseInt(target.value, 10) || 0)),
  damageBonus: (target) => parseInt(target.value, 10) || 0,
  rankDamageDice: (target) => Math.max(0, parseInt(target.value, 10) || 0),
  replacesDamage: (target) => target.checked === true
});

/**
 * Edit one break's `castOptions` list: `edit(list, index)` changes the cloned rows. The whole array is written back (a
 * dotted update into an array is not safe on a real document).
 */
async function editCastOptions(item, target, edit) {
  const key = target?.dataset?.rankBreak;
  const stored = item.system?.rankBreaks;
  if (!key || !stored || !Object.hasOwn(stored, key)) return;
  const rows = (Array.isArray(stored[key]?.castOptions) ? stored[key].castOptions : []).map((row) => foundry.utils.deepClone(row));
  if (edit(rows, Number(target.dataset.index)) === false) return;
  await item.update({ [`system.rankBreaks.${key}.castOptions`]: rows });
}

/** Cast option row actions (a spell's rank-break editor). The controls carry `data-action` or `data-change-action` and no `name`. */
const CAST_OPTION_ACTIONS = {
  /** Add an option under a new stable id. */
  async addCastOption(event, target) {
    if (!this.isEditable) return;
    await editCastOptions(this.item, target, (rows) => { rows.push({ id: foundry.utils.randomID(), manaCost: null }); });
  },
  async removeCastOption(event, target) {
    if (!this.isEditable) return;
    await editCastOptions(this.item, target, (rows, index) => (rows[index] ? void rows.splice(index, 1) : false));
  },
  /** Change action on a row's unnamed input (`data-field` names which). */
  async setCastOption(event, target) {
    if (!this.isEditable) return;
    const read = Object.hasOwn(CAST_OPTION_FIELDS, target?.dataset?.field) ? CAST_OPTION_FIELDS[target.dataset.field] : null;
    if (!read) return;
    await editCastOptions(this.item, target, (rows, index) => {
      if (!rows[index]) return false;
      const value = read(target);
      if (target.dataset.field === 'id' && !value) return false;
      rows[index][target.dataset.field] = value;
    });
  },
  /** Change action on a row's debuff select. */
  async addCastOptionDebuff(event, target) {
    if (!this.isEditable) return;
    const value = effectRefValue(target.value);
    if (!value) return;
    await editCastOptions(this.item, target, (rows, index) => {
      if (!rows[index]) return false;
      const list = toStringList(rows[index].debuffs);
      if (has(list, value)) return false;
      rows[index].debuffs = [...list, value];
    });
  },
  async removeCastOptionDebuff(event, target) {
    if (!this.isEditable) return;
    const needle = String(target.dataset.value ?? '').trim().toLowerCase();
    await editCastOptions(this.item, target, (rows, index) => {
      if (!rows[index]) return false;
      rows[index].debuffs = toStringList(rows[index].debuffs).filter((v) => v.toLowerCase() !== needle);
    });
  }
};

export const LIST_ACTIONS = {
  ...PICK_LIST_ACTIONS,
  ...CAST_OPTION_ACTIONS,
  /** The up and down controls of the Associated Weapon Skills order (the first Skill is the default). */
  async moveAssociatedSkill(event, target) {
    if (!this.isEditable) return;
    await moveInList(this.item, LIST_FIELDS.associatedSkills, Number(target.dataset.index), target.dataset.direction);
  },
  ...listActions('associatedSkill', LIST_FIELDS.associatedSkills, 'skill'),
  ...listActions('optionalEffect', LIST_FIELDS.optionalEffects, 'effect'),
  ...listActions('cleanseDebuff', LIST_FIELDS.cleanseDebuffs, 'debuff'),

  async applyRecommendedSkills() {
    if (!this.isEditable) return;
    // Recommend by tag intersection and store skill identifiers (attacks match skills by identifier).
    const catalog = await getCompendiumSkills();
    const recommended = recommendedWeaponSkillIdentifiers(this.item, catalog);
    if (!recommended.length) {
      globalThis.ui?.notifications?.info('No standard recommended skills found for this weapon type.');
      return;
    }
    await addToList(this.item, LIST_FIELDS.associatedSkills, recommended);
  },

  async applyRecommendedEffects() {
    if (!this.isEditable) return;
    const recommended = recommendedOptionalEffects(this.item, await getCompendiumSkills());
    if (!recommended.length) {
      globalThis.ui?.notifications?.info('No standard recommended techniques found for this weapon type.');
      return;
    }
    await addToList(this.item, LIST_FIELDS.optionalEffects, recommended);
  }
};
