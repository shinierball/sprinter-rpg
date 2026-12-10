/**
 * src/data/workbench/parts/gear/struck.mjs
 * The gear kind's `struck` group (10.58 section 6): what happens to the wearer when they are struck, the opposite of a weapon's
 * "On a hit". Each part is an ordinary `defenseModifiers` row the damage pipeline already reads: Retaliation (`retaliate`, a hit back
 * on every landed hit), Reflection (`reflect`, the attacker loses a Health Bar slot when one blow costs the wearer enough) and Hard to
 * hit (`attackerAdvantage` at Disadvantage, one more reason in the attacker's net).
 */
import { registerWorkbenchPart } from '../../registry.mjs';
import { colourKey } from '../elements.mjs';
import { amountIn, appendRow, removeRowAt, rowsWhere } from '../stat-rows.mjs';

/** The dice a new Retaliation hits back with; the `dice` blank edits it. */
const RETALIATE_START_DICE = '1d4';

/** The damage type a new Retaliation starts as (the spikes); the `damageType` blank edits it. */
const RETALIATE_START_TYPE = 'Piercing';

/** The Health Bar slots one blow must cost the wearer before a new Reflection is offered (the row's `value`); the `amount` blank edits it. */
const REFLECT_START_MIN_SLOTS = 1;

/** Every part of this file is gear's. */
const struckPart = (def) => registerWorkbenchPart({ group: 'struck', createTypes: ['gear'], takesConditions: true, remove: removeRowAt, ...def });

struckPart({
  id: 'retaliate',
  labelKey: 'COG.Workbench.Gear.Part.Retaliate.Label',
  hintKey: 'COG.Workbench.Gear.Part.Retaliate.Hint',
  slot: 'strike',
  mark: { kind: 'spike', colour: colourKey(RETALIATE_START_TYPE) },
  nameWordKey: 'COG.Workbench.Gear.NameWord.Retaliate',
  blanks: ['dice', 'damageType'],
  add: (system) => appendRow(system, 'defenseModifiers', { kind: 'retaliate', dice: RETALIATE_START_DICE, damageType: RETALIATE_START_TYPE }),
  // The spikes take the colour of the damage they hit back with.
  find: (system) => rowsWhere(system, 'defenseModifiers', (row) => row?.kind === 'retaliate').map((place) => ({
    ...place,
    colour: colourKey(system.defenseModifiers[Number(place.path.split('.').at(-1))]?.damageType)
  }))
});

struckPart({
  id: 'reflect',
  labelKey: 'COG.Workbench.Gear.Part.Reflect.Label',
  hintKey: 'COG.Workbench.Gear.Part.Reflect.Hint',
  slot: 'tip',
  mark: { kind: 'mirror', colour: 'neutral' },
  nameWordKey: 'COG.Workbench.Gear.NameWord.Reflect',
  blanks: ['amount'],
  // `value` is written so the blank shows a number; the slots reflected stay the kind's own default.
  ...amountIn('value'),
  add: (system) => appendRow(system, 'defenseModifiers', { kind: 'reflect', value: REFLECT_START_MIN_SLOTS }),
  find: (system) => rowsWhere(system, 'defenseModifiers', (row) => row?.kind === 'reflect')
});

struckPart({
  id: 'hard-to-hit',
  labelKey: 'COG.Workbench.Gear.Part.HardToHit.Label',
  hintKey: 'COG.Workbench.Gear.Part.HardToHit.Hint',
  slot: 'tip',
  mark: { kind: 'swirl', colour: 'psychic' },
  nameWordKey: 'COG.Workbench.Gear.NameWord.HardToHit',
  add: (system) => appendRow(system, 'defenseModifiers', { kind: 'attackerAdvantage', option: 'disadvantage' }),
  // An `advantage` row is a drawback, not this part: it stays a row sentence.
  find: (system) => rowsWhere(system, 'defenseModifiers', (row) => row?.kind === 'attackerAdvantage' && row.option === 'disadvantage')
});
