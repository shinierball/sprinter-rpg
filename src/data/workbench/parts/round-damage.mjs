/**
 * src/data/workbench/parts/round-damage.mjs
 * The debuff's damage every round (10.60 section 6.1, group `perRound`): `damagePerRound` (the dice) and `damageType` (what the
 * damage is), the two fields the debuff sheet's "Damage every round" and "Damage type" inputs edit. One part per damage type in
 * force (`ctx.damageTypes`, so a homebrew type has its own) and `round-damage` for none. It is one pair of fields: a second add
 * changes the type to the one added and says a debuff deals one damage type each round. The dice blank is the field itself.
 */
import { getPath } from '../../../utils/set-path.mjs';
import { slugifyIdentifier } from '../../../utils/identifier.mjs';
import { COG_DAMAGE_TYPES } from '../../damage-types.mjs';
import { registerWorkbenchFamily, registerWorkbenchPart } from '../registry.mjs';
import { damageMark } from './elements.mjs';

/** What a new round-damage part starts with: the sheet's own placeholder example's die. */
const ROUND_DAMAGE_START = '1d6';

const PATH = 'system.damagePerRound';
const TYPE_PATH = 'system.damageType';
const NOTE = 'COG.Workbench.Note.OneRoundDamageType';

const hasDice = (system) => Boolean(String(system?.damagePerRound ?? '').trim());
const typeOf = (system) => String(system?.damageType ?? '').trim();
const sameType = (a, b) => slugifyIdentifier(a) === slugifyIdentifier(b);

/** The shape every round-damage part shares; `type` is '' for the part with no type. */
function roundDamage(type, rest) {
  return {
    group: 'perRound',
    createTypes: ['debuff'],
    slot: 'strike',
    blanks: ['dice'],
    // The blank is the field itself (`<place>.dice` is not a path of the debuff).
    blankValue: (system, place, key) => (key === 'dice' ? (getPath({ system }, place) ?? '') : undefined),
    setBlank: (system, place, key, value) => (key === 'dice' ? { [place]: value } : undefined),
    // A dice the author already set is kept; only the type changes.
    add: (system) => ({ [PATH]: hasDice(system) ? system.damagePerRound : ROUND_DAMAGE_START, [TYPE_PATH]: type }),
    // A second add says so when it changes the type, or when it adds nothing.
    addNote: (system) => (hasDice(system) ? NOTE : ''),
    find: (system) => (hasDice(system) && sameType(typeOf(system), type) ? [{ path: PATH }] : []),
    remove: () => ({ [PATH]: '', [TYPE_PATH]: '' }),
    ...rest
  };
}

/** @returns {object} the part for one damage type */
function typePart(type) {
  const builtIn = COG_DAMAGE_TYPES.includes(type);
  return roundDamage(type, {
    id: `round-damage.${slugifyIdentifier(type)}`,
    labelKey: 'COG.Workbench.Part.RoundDamage.Label',
    labelData: { type },
    hintKey: 'COG.Workbench.Part.RoundDamage.Hint',
    mark: damageMark(type),
    // A built-in type has its own word ("Flaming Curse"); another type puts its own name in the suggested name.
    ...(builtIn ? { nameWordKey: `COG.Workbench.NameWord.${type}` } : { nameWordText: type })
  });
}

registerWorkbenchFamily({
  id: 'round-damage',
  createTypes: ['debuff'],
  parts: (ctx) => (ctx?.damageTypes ?? COG_DAMAGE_TYPES).map(typePart)
});

registerWorkbenchPart(roundDamage('', {
  id: 'round-damage',
  labelKey: 'COG.Workbench.Part.RoundDamageAny.Label',
  hintKey: 'COG.Workbench.Part.RoundDamageAny.Hint',
  mark: { kind: 'motes', colour: 'neutral' }
}));
