/**
 * src/data/workbench/parts/signed-rows.mjs
 * The signed pairs a buff or a debuff carries (10.60 section 6.1, Question 4030 (a): both signs are listed on both benches, so a
 * buff with a cost and a debuff with a boost are found, drawn and editable): a stat, DR, Evade, attack and check pair and the
 * three limb pairs. Each pair is one stored shape with two parts, a boost (a number of zero or more) and a penalty (below zero),
 * each finding only its own sign. Their rows are the ones the item sheet's editors write. The amount blank is a
 * magnitude: it writes the part's own sign, so a row never jumps to the other part while it is edited.
 */
import { registerWorkbenchPart } from '../registry.mjs';
import { SIGNS, addFixedStatRow, appendRow, findFixedStatRows, findSignedRows, removeRowAt, signedAmountIn } from './stat-rows.mjs';

/** How much a new row starts with (its sign is its part's). */
const START_AMOUNT = 1;

/** The three limbs of `system.limbModifiers`. */
const LIMBS = Object.freeze(['arms', 'legs', 'hands']);

/**
 * Register the two parts of one pair.
 * @param {object} pair `ids` / `langs` as `[boost, penalty]` (the lang key part under `COG.Workbench.Part` and `NameWord`), `marks`
 *   as `[boost, penalty]`, `createTypes` as `[boost, penalty]` lists (both buff and debuff by default), `find(system, sign)` and `add(system, value)` over the stored shape
 */
function registerPair({ ids, langs, group, slot, blanks, marks, find, add, takesConditions = false, createTypes = [['buff', 'debuff'], ['buff', 'debuff']] }) {
  [SIGNS.boost, SIGNS.penalty].forEach((sign, at) => {
    registerWorkbenchPart({
      id: ids[at],
      group,
      createTypes: createTypes[at],
      labelKey: `COG.Workbench.Part.${langs[at]}.Label`,
      hintKey: `COG.Workbench.Part.${langs[at]}.Hint`,
      slot,
      mark: marks[at],
      nameWordKey: `COG.Workbench.NameWord.${langs[at]}`,
      blanks,
      ...signedAmountIn(sign),
      ...(takesConditions ? { takesConditions: true } : {}),
      add: (system) => add(system, sign * START_AMOUNT),
      find: (system) => find(system, sign),
      remove: removeRowAt
    });
  });
}

/** The pair over the rows of `table` with `kind`, found by sign. */
const rowsOf = (table, kind) => ({
  find: (system, sign) => findSignedRows(system, table, kind, sign),
  add: (system, value) => appendRow(system, table, { kind, value })
});

registerPair({
  ids: ['stat-boost', 'stat-penalty'], langs: ['StatBoost', 'StatPenalty'], group: 'stats', slot: 'socket', blanks: ['stat', 'amount'],
  marks: [{ kind: 'medal', colour: 'gold' }, { kind: 'medalCracked', colour: 'neutral' }],
  find: (system, sign) => findFixedStatRows(system, sign),
  // The stat starts at Strength, as the stat gem does.
  add: (system, value) => addFixedStatRow(system, { stat: 'str', value })
});

registerPair({
  ids: ['dr-boost', 'dr-penalty'], langs: ['DrBoost', 'DrPenalty'], group: 'defense', slot: 'socket', blanks: ['amount'], takesConditions: true,
  marks: [{ kind: 'rivets', colour: 'neutral' }, { kind: 'rivets', colour: 'neutral' }],
  ...rowsOf('defenseModifiers', 'dr')
});

registerPair({
  ids: ['evade-boost', 'evade-penalty'], langs: ['EvadeBoost', 'EvadePenalty'], group: 'defense', slot: 'socket', blanks: ['amount'],
  // Gear gets the boost only: a negative Evade row on gear is a drawback, shown as a row sentence with no part.
  createTypes: [['buff', 'debuff', 'gear'], ['buff', 'debuff']],
  marks: [{ kind: 'feather', colour: 'neutral' }, { kind: 'feather', colour: 'neutral' }],
  ...rowsOf('defenseModifiers', 'evade')
});

registerPair({
  ids: ['attack-bonus', 'attack-penalty'], langs: ['AttackBonus', 'AttackPenalty'], group: 'rolls', slot: 'tip', blanks: ['amount'], takesConditions: true,
  marks: [{ kind: 'arrowUp', colour: 'gold' }, { kind: 'arrowDown', colour: 'neutral' }],
  ...rowsOf('attackModifiers', 'bonus')
});

registerPair({
  ids: ['check-bonus', 'check-penalty'], langs: ['CheckBonus', 'CheckPenalty'], group: 'rolls', slot: 'tip', blanks: ['amount'],
  marks: [{ kind: 'arrowUp', colour: 'neutral' }, { kind: 'arrowDown', colour: 'neutral' }],
  ...rowsOf('checkModifiers', 'bonus')
});

/** The limb pairs: one number per limb in `system.limbModifiers`, found where it is above 0 (a boost) or below 0 (a penalty). */
for (const limb of LIMBS) {
  const path = `system.limbModifiers.${limb}`;
  const current = (system) => Number(system?.limbModifiers?.[limb]) || 0;
  const name = `Limb${limb[0].toUpperCase()}${limb.slice(1)}`;
  [SIGNS.boost, SIGNS.penalty].forEach((sign, at) => {
    const word = at ? 'Penalty' : 'Boost';
    registerWorkbenchPart({
      id: `limb-${limb}-${at ? 'penalty' : 'boost'}`,
      group: 'fields',
      createTypes: ['buff', 'debuff'],
      labelKey: `COG.Workbench.Part.${name}${word}.Label`,
      hintKey: `COG.Workbench.Part.${name}${word}.Hint`,
      slot: 'grip',
      nameWordKey: `COG.Workbench.NameWord.Limb${word}`,
      blanks: ['amount'],
      // The place is the limb's own number: the blank edits it, never `<place>.amount`.
      ...signedAmountIn(sign, ''),
      // Another boost on the limb adds one more (a penalty on it, one step toward none).
      add: (system) => ({ [path]: current(system) + sign * START_AMOUNT }),
      find: (system) => (current(system) * sign > 0 ? [{ path }] : []),
      remove: () => ({ [path]: 0 })
    });
  });
}
