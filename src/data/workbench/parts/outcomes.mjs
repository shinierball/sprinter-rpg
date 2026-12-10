/**
 * src/data/workbench/parts/outcomes.mjs
 * The "When used" parts (10.60 section 6.2, group `uses`): each appends one `system.outcomes` row and finds the rows of its type,
 * aliases included (`heal_bars` with `heal`, `hot` with `heal_over_time`, `restore_mana` and `mana` with `restore_resource`; the
 * executor reads them the same, `normalizeOutcome`). They are the shared outcome set of 10.57 section 6.11: the usable loot create
 * types and gear. On loot an added row spreads the weights again (the sheet's "add outcome"); while the item runs one outcome at
 * random each found row also carries the `weight` blank. On gear an added row also switches the activated ability on.
 */
import { getPath } from '../../../utils/set-path.mjs';
import { firstScalar } from '../../../utils/first-scalar.mjs';
import { slugifyIdentifier } from '../../../utils/identifier.mjs';
import { appendOutcome, buffUseRow, debuffUseRow } from '../../../utils/loot/outcome-rows.mjs';
import { COAT_WEAPON_OUTCOME, DEFAULT_RESTORE_AMOUNT, POISONED_IDENTIFIER, RESTORE_TYPES, outcomeCoatBonus, outcomeCoatDebuff, outcomeRounds } from '../../../utils/loot/outcome-defaults.mjs';
import { isScratchLootType } from '../../../models/items/loot-model.mjs';
import { COG_DAMAGE_TYPES } from '../../damage-types.mjs';
import { registerWorkbenchFamily, registerWorkbenchPart } from '../registry.mjs';
import { damageMark } from './elements.mjs';
import { USE_CREATE_TYPES, activateGear, activatedNote, isGearDraft } from './use-gear.mjs';

/** What a new row starts with where the sheet's own placeholder or rule gives one. */
const HEAL_START_BARS = 1;
const DAMAGE_START_DICE = '1d6';
const STAT_START_VALUE = 1;
const RANK_START_BONUS = 1;
const MEND_START_SEVERITY = 'minor';
const CURE_ALL = 'all';

/** Who a new row acts on. */
const SELF = 'self';
const TARGET = 'target';

/** Whether using the item runs one outcome picked by weight: a random mode, or a lottery ticket. */
const runsOneOutcome = (system) => isScratchLootType(system?.lootType) || String(system?.executionMode ?? '').toLowerCase().trim() === 'random';

/** A new outcome row of one type: no name, a weight the table fills in, who it acts on. */
const row = (type, targetType, rest = {}) => ({ name: '', weight: 0, type, targetType, ...rest });

/**
 * The blanks of a use part that are one field of the row each: `{ blankKey: 'field' }`. The blank reads `<place>.<field>` and writes it.
 * @param {Object<string, string>} fields
 */
const fieldBlanks = (fields) => ({
  blankValue: (system, place, key) => (fields[key] ? (getPath({ system }, `${place}.${fields[key]}`) ?? '') : undefined),
  setBlank: (system, place, key, value) => (fields[key] ? { [`${place}.${fields[key]}`]: value } : undefined)
});

/**
 * One use part.
 * @param {object} spec
 * @param {string} spec.id
 * @param {string} spec.lang the lang name under `COG.Workbench.Uses.Part`
 * @param {(type: string) => boolean} spec.is whether a stored row's `type` is this part's
 * @param {(ctx: object) => object} spec.row the row a new one starts as
 * @param {string[]} spec.blanks
 * @param {Object<string, string>} spec.fields the blank keys that are one field of the row
 * @param {(row: object) => boolean} [spec.only] a further test of a stored row (a damage row's type)
 * @param {(ctx: object) => string} [spec.missing] the note when the row had to be written with nothing to name
 */
function usePart({ id, lang, is, row: start, blanks, fields, only = () => true, missing = () => '', ...rest }) {
  return {
    id,
    group: 'uses',
    createTypes: USE_CREATE_TYPES,
    labelKey: `COG.Workbench.Uses.Part.${lang}.Label`,
    hintKey: `COG.Workbench.Uses.Part.${lang}.Hint`,
    blanks,
    ...fieldBlanks(fields),
    add: (system, ctx) => ({ ...appendOutcome(system, start(ctx), { rebalance: !isGearDraft(ctx) }), ...activateGear(system, ctx) }),
    addNote: (system, ctx) => missing(ctx) || activatedNote(system, ctx),
    find: (system) => (Array.isArray(system?.outcomes) ? system.outcomes : []).flatMap((out, index) => (
      is(String(out?.type ?? '')) && only(out)
        ? [{ path: `system.outcomes.${index}`, ...(runsOneOutcome(system) ? { blanks: [...blanks, 'weight'] } : {}) }]
        : []
    )),
    remove: (system, path) => {
      const at = Number(String(path).split('.').at(-1));
      const rows = (Array.isArray(system?.outcomes) ? system.outcomes : []).filter((out, index) => index !== at).map((out) => ({ ...out }));
      return { 'system.outcomes': rows };
    },
    ...rest
  };
}

const typeIs = (...types) => (type) => types.includes(type);
const firstOf = (list) => String(list?.[0]?.value ?? '');

/** The note of a pick part written with nothing to name (the world has no buff, debuff or Skill yet). */
const nothingTo = (list, noteKey) => (ctx) => (firstOf(ctx?.[list]) ? '' : noteKey);

registerWorkbenchPart(usePart({
  id: 'use-heal', lang: 'Heal', slot: 'strike', mark: { kind: 'heart', colour: 'heal' }, nameWordKey: 'COG.Workbench.Uses.NameWord.Heal',
  is: typeIs('heal', 'heal_bars'),
  row: () => row('heal', SELF, { healBars: HEAL_START_BARS }),
  blanks: ['amount', 'outcomeTarget'], fields: { amount: 'healBars', outcomeTarget: 'targetType' }
}));

registerWorkbenchPart(usePart({
  id: 'use-heal-over-time', lang: 'HealOverTime', slot: 'strike', mark: { kind: 'heart', colour: 'heal' }, nameWordKey: 'COG.Workbench.Uses.NameWord.HealOverTime',
  is: typeIs('heal_over_time', 'hot'),
  row: () => row('heal_over_time', SELF, { healBars: HEAL_START_BARS, rounds: outcomeRounds({}) }),
  blanks: ['amount', 'outcomeTarget'], fields: { amount: 'healBars', outcomeTarget: 'targetType' }
}));

registerWorkbenchPart(usePart({
  id: 'use-mana', lang: 'Mana', slot: 'strike', mark: { kind: 'sparkle', colour: 'mana' }, nameWordKey: 'COG.Workbench.Uses.NameWord.Mana',
  is: (type) => RESTORE_TYPES.has(type),
  row: () => row('restore_resource', SELF, { resource: 'mana', amount: DEFAULT_RESTORE_AMOUNT }),
  blanks: ['amount'], fields: { amount: 'amount' }
}));

registerWorkbenchPart(usePart({
  id: 'use-mend', lang: 'Mend', slot: 'strike', mark: { kind: 'heart', colour: 'neutral' }, nameWordKey: 'COG.Workbench.Uses.NameWord.Mend',
  is: typeIs('mend_injury'),
  row: () => row('mend_injury', SELF, { injurySeverity: MEND_START_SEVERITY }),
  blanks: [], fields: {}
}));

/** The cure's blank reads the row's first `debuffTarget` (it may arrive as a list) in lower case, as the executor does. */
const cureBlanks = {
  blankValue: (system, place, key) => (key === 'cureTarget' ? (String(firstScalar(getPath({ system }, `${place}.debuffTarget`), '')).trim().toLowerCase() || CURE_ALL) : undefined),
  setBlank: (system, place, key, value) => (key === 'cureTarget' ? { [`${place}.debuffTarget`]: String(value ?? '').trim().toLowerCase() || CURE_ALL } : undefined)
};
registerWorkbenchPart(usePart({
  id: 'use-cure', lang: 'Cure', slot: 'tip', mark: { kind: 'key', colour: 'heal' }, nameWordKey: 'COG.Workbench.Uses.NameWord.Cure',
  is: typeIs('cure_debuff'),
  row: () => row('cure_debuff', SELF, { debuffTarget: CURE_ALL }),
  blanks: ['cureTarget'], fields: {}, ...cureBlanks
}));

registerWorkbenchPart(usePart({
  id: 'use-buff', lang: 'Buff', slot: 'tip', mark: { kind: 'gift', colour: 'gold' }, nameWordKey: 'COG.Workbench.Uses.NameWord.Buff',
  is: typeIs('buff'),
  row: (ctx) => ({ ...buffUseRow(firstOf(ctx?.buffs)) }),
  blanks: ['buff', 'outcomeTarget'], fields: { buff: 'buffIdentifier', outcomeTarget: 'targetType' },
  missing: nothingTo('buffs', 'COG.Workbench.Uses.Note.NoBuffToPick')
}));

registerWorkbenchPart(usePart({
  id: 'use-debuff', lang: 'Debuff', slot: 'tip', mark: { kind: 'burst', colour: 'neutral' }, nameWordKey: 'COG.Workbench.Uses.NameWord.Debuff',
  is: typeIs('debuff'),
  row: (ctx) => ({ ...debuffUseRow(firstOf(ctx?.debuffs)) }),
  blanks: ['debuff', 'outcomeTarget'], fields: { debuff: 'debuffIdentifier', outcomeTarget: 'targetType' },
  missing: nothingTo('debuffs', 'COG.Workbench.Uses.Note.NoDebuffToPick')
}));

/** @returns {object} the damage part of one damage type: a thrown bottle of that element */
function damagePart(type) {
  const builtIn = COG_DAMAGE_TYPES.includes(type);
  const slug = slugifyIdentifier(type);
  return usePart({
    id: `use-damage.${slug}`, lang: 'Damage', slot: 'strike', mark: damageMark(type),
    labelData: { type },
    ...(builtIn ? { nameWordKey: `COG.Workbench.NameWord.${type}` } : { nameWordText: type }),
    is: typeIs('damage'),
    only: (out) => slugifyIdentifier(out?.damageType) === slug,
    row: () => row('damage', TARGET, { damage: DAMAGE_START_DICE, damageStat: '', damageType: type }),
    blanks: ['dice', 'outcomeTarget'], fields: { dice: 'damage', outcomeTarget: 'targetType' }
  });
}

registerWorkbenchFamily({
  id: 'use-damage',
  createTypes: USE_CREATE_TYPES,
  parts: (ctx) => (ctx?.damageTypes ?? COG_DAMAGE_TYPES).map(damagePart)
});

registerWorkbenchPart(usePart({
  id: 'use-stat', lang: 'Stat', slot: 'socket', mark: { kind: 'medal', colour: 'gold' }, nameWordKey: 'COG.Workbench.Uses.NameWord.Stat',
  is: typeIs('stat_permanent'),
  row: () => row('stat_permanent', SELF, { stat: 'str', value: STAT_START_VALUE }),
  blanks: ['stat', 'amount'], fields: { stat: 'stat', amount: 'value' }
}));

registerWorkbenchPart(usePart({
  id: 'use-skill-rank', lang: 'SkillRank', slot: 'socket', mark: { kind: 'medal', colour: 'neutral' }, nameWordKey: 'COG.Workbench.Uses.NameWord.SkillRank',
  is: typeIs('skill_rank'),
  row: (ctx) => row('skill_rank', SELF, { skillIdentifier: firstOf(ctx?.skills), rankBonus: RANK_START_BONUS }),
  blanks: ['skill', 'amount'], fields: { skill: 'skillIdentifier', amount: 'rankBonus' },
  missing: nothingTo('skills', 'COG.Workbench.Uses.Note.NoSkillToRaise')
}));

/** The coat's debuff blank is the row's `debuffIdentifier`, read as the executor does: blank means Poisoned. */
registerWorkbenchPart(usePart({
  id: 'use-coat', lang: 'Coat', slot: 'strike', mark: { kind: 'drip', colour: 'poison', along: 'drip' }, nameWordKey: 'COG.Workbench.Uses.NameWord.Coat',
  is: typeIs(COAT_WEAPON_OUTCOME),
  row: () => row(COAT_WEAPON_OUTCOME, SELF, { debuffIdentifier: POISONED_IDENTIFIER, bonusLevel: outcomeCoatBonus({}) }),
  blanks: ['debuff'], fields: {},
  blankValue: (system, place, key) => (key === 'debuff' ? outcomeCoatDebuff(getPath({ system }, place)) : undefined),
  setBlank: (system, place, key, value) => (key === 'debuff' ? { [`${place}.debuffIdentifier`]: value } : undefined)
}));
