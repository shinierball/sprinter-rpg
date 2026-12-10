/**
 * src/data/workbench/parts/space-upgrade/comforts.mjs
 * The space upgrade's comfort parts (group `comforts`): one per number of `system.bonuses` (read from `BONUS_NUMBERS`, so the sheet, the
 * describer and the bin cannot drift), the rule that rest heals injuries, and a buff on everyone who rests. Each number is furniture on the
 * floor (a piece along the floor line, `each`), Defense a plate on the door, a rest buff a poster on the wall. A part is found where its
 * field is not zero; adding one that is already there writes nothing and says so.
 */
import { BONUS_NUMBERS } from '../../../../utils/item-describer/space-upgrade-fields.mjs';
import { MAX_REST_FLOOR_DROP } from '../../../rules/rest-rules.mjs';
import { registerWorkbenchPart } from '../../registry.mjs';
import { FURNITURE_SPACING, POSTER_SPACING } from '../../shapes/room.mjs';
import { stringListPart } from '../string-list.mjs';

const ONE_FIELD = 'COG.Workbench.Note.OneField';
const BONUSES = 'system.bonuses';

/** What a new bonus starts as: 1, except the three whose natural step is larger (a stash is counted in tens, a discount in percent, a bar's HP in tens) and the rest minimum, which starts at the instant rest (the whole short rest). */
const START_DEFAULT = 1;
const BONUS_START = Object.freeze({ stashCapacityBonus: 10, mercenaryDiscountPct: 10, tempBarsHpPerSlot: 10, restFloorDrop: MAX_REST_FLOOR_DROP });
/** The highest a number takes where the field has a limit of its own (a percentage, the rest minimum's drop). */
const BONUS_MAX = Object.freeze({ restFloorDrop: MAX_REST_FLOOR_DROP });
/** The highest a percentage takes (the field's own limit). */
const PERCENT_MAX = 100;

/** Each bonus's furniture mark, its lang name (`COG.Workbench.Space.Part.<name>`) and the adjective it gives a suggested name (`COG.Workbench.Space.NameWord.<word>`; none for most). */
const BONUS_PARTS = Object.freeze({
  defenseBonus: { mark: 'door', name: 'Defense', word: 'Fortified' },
  stashCapacityBonus: { mark: 'crate', name: 'Stash', word: 'Roomy' },
  restRecoveryBonus: { mark: 'bed', name: 'RestHours', word: 'Cozy' },
  restFloorDrop: { mark: 'bed', name: 'RestFloor', word: 'Cozy' },
  wellRestedBonus: { mark: 'bed', name: 'WellRested', word: 'Cozy' },
  mercenaryCapacityBonus: { mark: 'bunk', name: 'MercenaryCapacity' },
  mercenaryDiscountPct: { mark: 'coin', name: 'MercenaryDiscount' },
  petCapacityBonus: { mark: 'bunk', name: 'PetCapacity' },
  mountCapacityBonus: { mark: 'bunk', name: 'MountCapacity' },
  bonusGrindHours: { mark: 'dumbbell', name: 'GrindHours' },
  advancementBonus: { mark: 'dumbbell', name: 'Advancement' },
  bonusTempBars: { mark: 'bed', name: 'TempBars' },
  tempBarsHpPerSlot: { mark: 'bed', name: 'TempBarHp' }
});

/**
 * The blank key each bonus is typed into: `value` (a number that may take a fraction) for a field whose schema is not a whole number, else `amount`.
 * Only the percentage is not whole (`SpaceUpgradeDataModel`: `mercenaryDiscountPct` has no `integer`), read from the one fact here so the test can check it against the schema.
 */
const DECIMAL_BONUSES = Object.freeze(['mercenaryDiscountPct']);
const bonusBlankKey = (key) => (DECIMAL_BONUSES.includes(key) ? 'value' : 'amount');

const numberOf = (system, key) => Number(system?.bonuses?.[key]) || 0;

for (const [key, , min, flags] of BONUS_NUMBERS) {
  const { mark, name, word } = BONUS_PARTS[key];
  const path = `${BONUSES}.${key}`;
  const blank = bonusBlankKey(key);
  const clamp = (number) => Math.min(flags?.pct ? PERCENT_MAX : (BONUS_MAX[key] ?? Infinity), min === null ? number : Math.max(min, number));
  registerWorkbenchPart({
    id: `bonus.${key}`,
    group: 'comforts',
    createTypes: ['space_upgrade'],
    // The door takes a plate per piece of Defense; every other number is a piece of furniture along the floor.
    slot: key === 'defenseBonus' ? 'socket' : 'strike',
    labelKey: `COG.Workbench.Space.Part.${name}.Label`,
    hintKey: `COG.Workbench.Space.Part.${name}.Hint`,
    mark: key === 'defenseBonus' ? { kind: mark, colour: 'neutral' } : { kind: mark, colour: key === 'mercenaryDiscountPct' ? 'gold' : 'neutral', along: 'drip', each: true, spacing: FURNITURE_SPACING },
    ...(word ? { nameWordKey: `COG.Workbench.Space.NameWord.${word}` } : {}),
    blanks: [blank],
    // The place is the field itself, so the blank edits it directly (never `<place>.amount`).
    blankValue: (system, place, blankKey) => (blankKey === blank ? numberOf(system, key) : undefined),
    setBlank: (system, place, blankKey, to) => (blankKey === blank ? { [path]: clamp(blank === 'amount' ? Math.trunc(Number(to) || 0) : Number(to) || 0) } : undefined),
    add: (system) => (numberOf(system, key) !== 0 ? {} : { [path]: BONUS_START[key] ?? START_DEFAULT }),
    addNote: (system) => (numberOf(system, key) !== 0 ? ONE_FIELD : ''),
    find: (system) => (numberOf(system, key) !== 0 ? [{ path }] : []),
    remove: () => ({ [path]: 0 })
  });
}

const INJURIES = `${BONUSES}.removesInjuriesOnRest`;
registerWorkbenchPart({
  id: 'bonus.injuries',
  group: 'comforts',
  createTypes: ['space_upgrade'],
  slot: 'strike',
  labelKey: 'COG.Workbench.Space.Part.Injuries.Label',
  hintKey: 'COG.Workbench.Space.Part.Injuries.Hint',
  mark: { kind: 'bed', colour: 'heal', along: 'drip', each: true, spacing: FURNITURE_SPACING },
  nameWordKey: 'COG.Workbench.Space.NameWord.Cozy',
  add: (system) => (system?.bonuses?.removesInjuriesOnRest === true ? {} : { [INJURIES]: true }),
  addNote: (system) => (system?.bonuses?.removesInjuriesOnRest === true ? ONE_FIELD : ''),
  find: (system) => (system?.bonuses?.removesInjuriesOnRest === true ? [{ path: INJURIES }] : []),
  remove: () => ({ [INJURIES]: false })
});

// "A buff on everyone who rests": one buff identifier per element of `bonuses.buffs`, a poster on the wall each. The first buff in name
// order is the new one; a world with no buff writes nothing and says so.
registerWorkbenchPart({
  id: 'rest-buff',
  group: 'comforts',
  createTypes: ['space_upgrade'],
  slot: 'strike',
  labelKey: 'COG.Workbench.Space.Part.RestBuff.Label',
  hintKey: 'COG.Workbench.Space.Part.RestBuff.Hint',
  mark: { kind: 'poster', colour: 'holy', each: true, spacing: POSTER_SPACING },
  ...stringListPart(`${BONUSES}.buffs`, 'buff', (ctx) => String(ctx?.buffs?.[0]?.value ?? ''), 'COG.Workbench.Space.Note.NoBuffInWorld')
});
