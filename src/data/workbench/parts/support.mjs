/**
 * src/data/workbench/parts/support.mjs
 * The parts of a spell or Skill that act on the caster's side (group `support`): a heal, a heal over time, and a buff granted. The heal
 * parts write the item's own `system.healing` block, the buff part appends a row to `system.appliedBuffs`; each finds that data again
 * however it was set (the sheet, a copied item). A part that makes no sense on this draft is still added and says so in its `addNote`
 * (Directive 2: nothing is refused).
 */
import { SELF_TARGET_TAG } from '../../tag-vocabulary.mjs';
import { getPath } from '../../../utils/set-path.mjs';
import { registerWorkbenchPart } from '../registry.mjs';
import { appendRow, removeRowAt, rowsWhere } from './stat-rows.mjs';

const SUPPORT_TYPES = ['spell', 'skill'];

/** Health Bars a new heal restores; the part's blank edits the formula. */
const HEAL_START_BARS = '1';
/** Rounds a new heal over time runs. */
const HOT_START_ROUNDS = 3;
/** Whom a new buff granted reaches: the caster, until the Target blank says otherwise. */
const BUFF_START_TARGET = SELF_TARGET_TAG;

/** The healing block's path: the heal's sentence, and the zone a debuff is dropped on. */
const HEALING_PATH = 'system.healing';
const HOT_ROUNDS_PATH = `${HEALING_PATH}.hotRounds`;

const firstOf = (list) => String(list?.[0]?.value ?? '');

/** The heal's `formula` blank is the block's `barsFormula`, and the heal over time's `rounds` blank its `hotRounds`. */
const healBlanks = {
  blankValue: (system, place, key) => {
    if (key === 'formula') return system?.healing?.barsFormula ?? '';
    if (key === 'rounds') return system?.healing?.hotRounds ?? '';
    return undefined;
  },
  setBlank: (system, place, key, to) => {
    if (key === 'formula') return { [`${HEALING_PATH}.barsFormula`]: String(to ?? '').trim() || HEAL_START_BARS };
    if (key === 'rounds') return { [`${HEALING_PATH}.hotRounds`]: Math.max(1, Math.floor(Number(to)) || HOT_START_ROUNDS) };
    return undefined;
  }
};

/** The drop on the heal's lines: a debuff joins the list the heal cleanses (once). */
function dropOnHeal(system, part) {
  const debuff = part?.offers?.debuff;
  if (!debuff?.id) return null;
  const list = Array.isArray(system?.healing?.cleanseDebuffs) ? system.healing.cleanseDebuffs : [];
  return {
    update: { [`${HEALING_PATH}.cleanseDebuffs`]: list.includes(debuff.id) ? list : [...list, debuff.id] },
    key: 'COG.Workbench.Ability.Heal.Cleanses',
    data: { name: debuff.name ?? debuff.id }
  };
}

registerWorkbenchPart({
  id: 'heal',
  group: 'support',
  createTypes: SUPPORT_TYPES,
  labelKey: 'COG.Workbench.Ability.Part.Heal.Label',
  hintKey: 'COG.Workbench.Ability.Part.Heal.Hint',
  slot: 'strike',
  mark: { kind: 'heart', colour: 'heal' },
  nameWordKey: 'COG.Workbench.Ability.NameWord.Soothing',
  blanks: ['formula', 'targetFilter'],
  ...healBlanks,
  dropZone: HEALING_PATH,
  drop: dropOnHeal,
  add: () => ({ [`${HEALING_PATH}.hasHealing`]: true, [`${HEALING_PATH}.barsFormula`]: HEAL_START_BARS, [`${HEALING_PATH}.targetFilter`]: 'allies' }),
  find: (system) => (system?.healing?.hasHealing === true ? [{ path: HEALING_PATH }] : []),
  remove: () => ({ [`${HEALING_PATH}.hasHealing`]: false, [`${HEALING_PATH}.isHoT`]: false, [`${HEALING_PATH}.cleanseDebuffs`]: [] })
});

registerWorkbenchPart({
  id: 'heal-over-time',
  group: 'support',
  createTypes: SUPPORT_TYPES,
  labelKey: 'COG.Workbench.Ability.Part.HealOverTime.Label',
  hintKey: 'COG.Workbench.Ability.Part.HealOverTime.Hint',
  slot: 'strike',
  mark: { kind: 'heart', colour: 'heal', offset: [0, 34] },
  blanks: ['rounds'],
  ...healBlanks,
  // A heal over time on a draft with no heal makes the heal too: there is nothing else for it to repeat.
  add: (system) => ({
    [`${HEALING_PATH}.isHoT`]: true,
    [HOT_ROUNDS_PATH]: HOT_START_ROUNDS,
    ...(system?.healing?.hasHealing === true ? {} : { [`${HEALING_PATH}.hasHealing`]: true })
  }),
  addNote: (system) => (system?.healing?.hasHealing === true ? '' : 'COG.Workbench.Ability.Note.HealAdded'),
  find: (system) => (system?.healing?.hasHealing === true && system.healing.isHoT === true ? [{ path: HOT_ROUNDS_PATH }] : []),
  remove: () => ({ [`${HEALING_PATH}.isHoT`]: false })
});

registerWorkbenchPart({
  id: 'grant-buff',
  group: 'support',
  createTypes: SUPPORT_TYPES,
  labelKey: 'COG.Workbench.Ability.Part.GrantBuff.Label',
  hintKey: 'COG.Workbench.Ability.Part.GrantBuff.Hint',
  slot: 'tip',
  mark: { kind: 'gift', colour: 'gold' },
  blanks: ['buff', 'buffTarget'],
  // The Target blank is the row's `target`; the buff is the row's `buff`, the default.
  blankValue: (system, place, key) => (key === 'buffTarget' ? (getPath({ system }, `${place}.target`) || BUFF_START_TARGET) : undefined),
  setBlank: (system, place, key, to) => (key === 'buffTarget' ? { [`${place}.target`]: String(to ?? '').trim() || BUFF_START_TARGET } : undefined),
  // The first buff of this world in name order (`ctx.buffs`); a world with none writes an empty row and says so.
  add: (system, ctx) => appendRow(system, 'appliedBuffs', { buff: firstOf(ctx?.buffs), target: BUFF_START_TARGET }),
  addNote: (system, ctx) => (firstOf(ctx?.buffs) ? '' : 'COG.Workbench.Uses.Note.NoBuffToPick'),
  find: (system) => rowsWhere(system, 'appliedBuffs', () => true),
  remove: removeRowAt
});
