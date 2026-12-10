/**
 * src/data/workbench/parts/gems.mjs
 * The gems: four parts for the weapon's socket, each writing one of the magic item generator's property shapes
 * (`src/utils/row-kinds/magic.mjs`), so a gem is priced (the appraisal reads grants and defense rows), described and applied by
 * equipped gear as the generator's own properties are. The stat gem is a fixed stat grant, the Skill gem a gear Skill grant, the
 * guard gem a flat `reduction` defense row and the ward gem a `resistance` row. The accuracy gem (an attack bonus) is its own file.
 * A resistance row copied onto a weapon is a ward gem here; gear's resistances are the defense parts' (one stored shape, one part
 * per create type).
 */
import { getPath } from '../../../utils/set-path.mjs';
import { toStringList } from '../../../utils/first-scalar.mjs';
import { skillRefSlug } from '../../../utils/skill/weapon-skill-options.mjs';
import { isGearBonusGrant } from '../../../models/items/grant-validation.mjs';
import { COG_DAMAGE_TYPES } from '../../damage-types.mjs';
import { registerWorkbenchPart } from '../registry.mjs';
import { colourKey } from './elements.mjs';
import { addFixedStatRow, amountIn, findFixedStatRows, removeRowAt, rowsWhere } from './stat-rows.mjs';

/** What a new gem starts with; the part's blanks edit it. */
const GEM_START = Object.freeze({ stat: 'str', value: 1, flat: 1 });

/** The shape of every gem part but its own writes, finds, blanks and mark (`createTypes`: the stat, Skill and guard gems also go on gear). */
const gem = (id, labelKey, hintKey, rest) => ({
  id,
  group: 'sockets',
  createTypes: ['weapon'],
  labelKey,
  hintKey,
  slot: 'socket',
  nameWordKey: 'COG.Workbench.NameWord.Gem',
  ...rest
});

/** A gem the gear Workbench offers too (the ward gem stays a weapon's: on gear the wards own resistance rows). */
const gearGem = (...args) => ({ ...gem(...args), createTypes: ['weapon', 'gear'] });

/** The identifier a Skill gem starts with: the draft's first listed Skill, else the first of the world's Skills in name order, else none. */
function startingSkill(system, ctx) {
  const listed = skillRefSlug(toStringList(system?.associatedSkills)[0]);
  return listed || String(ctx?.skills?.[0]?.value ?? '');
}

registerWorkbenchPart(gearGem('stat-gem', 'COG.Workbench.Part.StatGem.Label', 'COG.Workbench.Part.StatGem.Hint', {
  mark: { kind: 'gem', colour: 'jewel' },
  blanks: ['stat', 'amount'],
  ...amountIn('value'),
  add: (system) => addFixedStatRow(system, { stat: GEM_START.stat, value: GEM_START.value }),
  find: (system) => findFixedStatRows(system),
  remove: removeRowAt
}));

const skillAmount = amountIn('value');

registerWorkbenchPart(gearGem('skill-gem', 'COG.Workbench.Part.SkillGem.Label', 'COG.Workbench.Part.SkillGem.Hint', {
  mark: { kind: 'gem', colour: 'gold' },
  blanks: ['skill', 'amount'],
  // The Skill blank is the row's `identifier`.
  blankValue: (system, place, key) => (key === 'skill' ? getPath({ system }, `${place}.identifier`) : skillAmount.blankValue(system, place, key)),
  setBlank: (system, place, key, value) => (key === 'skill' ? { [`${place}.identifier`]: value } : skillAmount.setBlank(system, place, key, value)),
  add: (system, ctx) => ({
    'system.grants': [...(Array.isArray(system?.grants) ? system.grants : []), { kind: 'skill', identifier: startingSkill(system, ctx), value: GEM_START.value }]
  }),
  addNote: (system, ctx) => (startingSkill(system, ctx) ? '' : 'COG.Workbench.Note.GemNoSkill'),
  find: (system) => rowsWhere(system, 'grants', (row) => row?.kind === 'skill' && isGearBonusGrant(row)),
  remove: removeRowAt
}));

registerWorkbenchPart(gearGem('guard-gem', 'COG.Workbench.Part.GuardGem.Label', 'COG.Workbench.Part.GuardGem.Hint', {
  mark: { kind: 'gem', colour: 'neutral' },
  blanks: ['amount'],
  ...amountIn('flat'),
  // A flat reduction would read "-1 All" like a penalty: the gem is a guard (what it takes off each hit).
  sentenceText: (row, text) => text('COG.Workbench.Sentences.Guard', { amount: Number(row?.flat) || 0 }),
  add: (system) => ({ 'system.defenseModifiers': [...(Array.isArray(system?.defenseModifiers) ? system.defenseModifiers : []), { kind: 'reduction', flat: GEM_START.flat }] }),
  find: (system) => rowsWhere(system, 'defenseModifiers', (row) => row?.kind === 'reduction' && !row.damageType && !Number(row.percent)),
  remove: removeRowAt
}));

registerWorkbenchPart(gem('ward-gem', 'COG.Workbench.Part.WardGem.Label', 'COG.Workbench.Part.WardGem.Hint', {
  mark: { kind: 'gem', colour: 'neutral' },
  blanks: ['damageType'],
  add: (system, ctx) => ({
    'system.defenseModifiers': [...(Array.isArray(system?.defenseModifiers) ? system.defenseModifiers : []), { kind: 'resistance', damageType: ctx?.damageTypes?.[0] ?? COG_DAMAGE_TYPES[0] }]
  }),
  // Each resistance is drawn in its damage type's colour.
  find: (system) => (Array.isArray(system?.defenseModifiers) ? system.defenseModifiers : []).flatMap((row, index) => (
    row?.kind === 'resistance' ? [{ path: `system.defenseModifiers.${index}`, colour: colourKey(row.damageType) }] : []
  )),
  remove: removeRowAt
}));
