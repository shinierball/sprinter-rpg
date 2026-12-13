/**
 * src/data/workbench/parts/ability-fields.mjs
 * The parts a spell, a Skill or an attack carries that a weapon does not: its own damage, its range, a save against it, armour
 * piercing and a cooldown. Each writes the field the sheet already has and finds it again however it was set. A part that makes no
 * sense on this draft is still added and says so in its `addNote` (Directive 2: nothing is refused).
 */
import { isAuraSwitchedOn } from '../../../utils/area/aura-config.mjs';
import { isTechniqueSystem } from '../../../utils/skill/skill-role.mjs';
import { TOUCH_DELIVERY } from '../../tag-vocabulary.mjs';
import { registerWorkbenchPart } from '../registry.mjs';
import { foundBaseDamage } from './elements.mjs';

const ALL_TYPES = ['spell', 'skill', 'attack'];

/** The dice a spell's or Skill's own damage starts with; the part's blank edits it. */
const DAMAGE_START_DICE = '1d6';
/** The range a new range part starts with, in feet; the part's blank edits it. */
const RANGE_START_FEET = 30;
/** The Stat a new save is made with. */
const SAVE_START_STAT = 'dex';
/** The cooldown a new cooldown part starts with: one use, then the next scene. */
const COOLDOWN_START = Object.freeze({ value: 1, unit: 'scene' });

/** The damage sentence's path (the describer writes it at the damage block). */
const DAMAGE_LINE = 'system.baseDamage';
/** The contest block's path: the save's sentence, and the zone a debuff is dropped on. */
const CONTEST_PATH = 'system.contest';

/** A Skill has the `hasDamage` switch a spell lacks, so the part reads it off the draft rather than the create type. */
const hasDamageSwitch = (system) => typeof system?.hasDamage === 'boolean';

registerWorkbenchPart({
  id: 'damage',
  group: 'elements',
  createTypes: ['spell', 'skill'],
  labelKey: 'COG.Workbench.Ability.Part.Damage.Label',
  hintKey: 'COG.Workbench.Ability.Part.Damage.Hint',
  slot: 'strike',
  blanks: ['dice', 'damageType'],
  lineBlanks: [{ line: DAMAGE_LINE, key: 'dice' }, { line: DAMAGE_LINE, key: 'damageType' }],
  // The Skill's `hasDamage` switch is what makes its Base Damage roll; a spell rolls its dice as soon as they are set.
  add: (system, ctx) => ({
    'system.baseDamage.dice': DAMAGE_START_DICE,
    ...(ctx?.createType === 'skill' || hasDamageSwitch(system) ? { 'system.hasDamage': true } : {})
  }),
  addNote: (system) => (isTechniqueSystem(system) ? 'COG.Workbench.Ability.Note.TechniqueDamage' : ''),
  find: foundBaseDamage,
  remove: (system) => ({ 'system.baseDamage.dice': '', ...(hasDamageSwitch(system) ? { 'system.hasDamage': false } : {}) })
});

registerWorkbenchPart({
  id: 'range',
  group: 'shape',
  createTypes: ALL_TYPES,
  labelKey: 'COG.Workbench.Ability.Part.Range.Label',
  hintKey: 'COG.Workbench.Ability.Part.Range.Hint',
  slot: 'tip',
  mark: { kind: 'dots', colour: 'neutral' },
  blanks: ['rangeFeet'],
  // A range and touch are two meanings of reach: a touch draft goes back to `target` (Question 5200 a).
  add: (system) => ({ 'system.rangeFeet': RANGE_START_FEET, ...(system?.delivery === TOUCH_DELIVERY ? { 'system.delivery': 'target' } : {}) }),
  // An aura reaches around its caster, and the sheet shows the range as Self (`castRangeText`).
  addNote: (system) => (isAuraSwitchedOn({ system }) && system?.area?.hasArea !== true ? 'COG.Workbench.Ability.Note.AuraRange' : ''),
  find: (system) => (Number(system?.rangeFeet) > 0 ? [{ path: 'system.rangeFeet' }] : []),
  remove: () => ({ 'system.rangeFeet': 0 })
});

/** The drop on the save's lines: a debuff becomes what a failed check leaves, a second one replaces the first. */
function dropOnSave(system, part) {
  const debuff = part?.offers?.debuff;
  if (!debuff?.id) return null;
  const before = String(system?.contest?.onFailDebuff ?? '');
  return {
    update: { 'system.contest.onFailDebuff': debuff.id },
    key: before && before !== debuff.id ? 'COG.Workbench.Ability.Save.Replaced' : 'COG.Workbench.Ability.Save.Fails',
    data: { name: debuff.name ?? debuff.id }
  };
}

registerWorkbenchPart({
  id: 'save',
  group: 'onHit',
  createTypes: ALL_TYPES,
  labelKey: 'COG.Workbench.Ability.Part.Save.Label',
  hintKey: 'COG.Workbench.Ability.Part.Save.Hint',
  slot: 'tip',
  mark: { kind: 'shield', colour: 'neutral' },
  nameWordKey: 'COG.Workbench.Ability.NameWord.Nagging',
  blanks: ['stat'],
  // The Stat is the contest's `targetStat`, not a `<place>.stat` field.
  blankValue: (system, place, key) => (key === 'stat' ? system?.contest?.targetStat ?? SAVE_START_STAT : undefined),
  setBlank: (system, place, key, to) => (key === 'stat' ? { [`${CONTEST_PATH}.targetStat`]: String(to ?? '').trim() || SAVE_START_STAT } : undefined),
  dropZone: CONTEST_PATH,
  drop: dropOnSave,
  add: () => ({
    [`${CONTEST_PATH}.hasContest`]: true,
    [`${CONTEST_PATH}.contestType`]: 'dc',
    [`${CONTEST_PATH}.targetStat`]: SAVE_START_STAT
  }),
  find: (system) => (system?.contest?.hasContest === true ? [{ path: CONTEST_PATH }] : []),
  remove: () => ({ [`${CONTEST_PATH}.hasContest`]: false, [`${CONTEST_PATH}.onFailDebuff`]: '' })
});

registerWorkbenchPart({
  id: 'ignore-dr',
  group: 'onHit',
  createTypes: ['spell', 'attack'],
  labelKey: 'COG.Workbench.Ability.Part.IgnoreDr.Label',
  hintKey: 'COG.Workbench.Ability.Part.IgnoreDr.Hint',
  slot: 'strike',
  mark: { kind: 'spike', colour: 'neutral' },
  nameWordKey: 'COG.Workbench.NameWord.Piercing',
  add: () => ({ 'system.ignoreDR': true }),
  find: (system) => (system?.ignoreDR === true ? [{ path: 'system.ignoreDR' }] : []),
  remove: () => ({ 'system.ignoreDR': false })
});

registerWorkbenchPart({
  id: 'cooldown',
  group: 'fields',
  createTypes: ALL_TYPES,
  labelKey: 'COG.Workbench.Ability.Part.Cooldown.Label',
  hintKey: 'COG.Workbench.Ability.Part.Cooldown.Hint',
  slot: 'grip',
  mark: { kind: 'hourglass', colour: 'neutral' },
  blanks: ['value', 'unit'],
  add: () => ({ 'system.cooldown.value': COOLDOWN_START.value, 'system.cooldown.unit': COOLDOWN_START.unit }),
  find: (system) => (Number(system?.cooldown?.value) > 0 || String(system?.cooldown?.unit ?? '').trim() ? [{ path: 'system.cooldown' }] : []),
  remove: () => ({ 'system.cooldown.value': 0, 'system.cooldown.unit': '' })
});
