/**
 * src/data/workbench/parts/mob/defense.mjs
 * A mob's defenses (10.62 section 6, group `defense`): `mob-dr`, `mob-evade`, `mob-surprise` and the ward family `mob-ward.<type>`.
 * DR is the number the creator stores (the Floor is added where it is read: `mobTotalDr`); Evade and Surprise start one above the
 * base the rules derive and are removed back to `null` (derived again). A ward is a quick trait row the creator's own trait card shows
 * (`newTraitRow('resistance')`), turned into an immunity in place by the `ward` blank.
 */
import { slugifyIdentifier } from '../../../../utils/identifier.mjs';
import { COG_DAMAGE_TYPES } from '../../../damage-types.mjs';
import { newTraitRow } from '../../../mob-creator/draft.mjs';
import { registerWorkbenchFamily, registerWorkbenchPart } from '../../registry.mjs';
import { MOB_BENCH_KEY } from '../../kinds/mob.mjs';
import { colourKey } from '../elements.mjs';
import { removeRowAt } from '../stat-rows.mjs';
import { amountAtPlace, derivedEvade, derivedSurprise, wholeAt } from './shared.mjs';

const DR = 'system.dr';

/** The trait types a ward row is, in the order the `ward` blank lists them: a resistance halves a type's damage, an immunity ends it. */
export const MOB_WARD_TYPES = Object.freeze(['resistance', 'immunity']);

const MARK_BY_WARD = Object.freeze({ resistance: 'ward', immunity: 'wardFull' });
const PROOF_WORD = 'COG.Workbench.NameWord.Proof.';
/** The type a mob's ward can name that the item benches' damage types lack: a mob is Physical-resistant (Question 5158 (a)). */
const PHYSICAL = 'Physical';

registerWorkbenchPart({
  id: 'mob-dr',
  group: 'defense',
  createTypes: [MOB_BENCH_KEY],
  slot: 'socket',
  labelKey: 'COG.Workbench.Part.MobDr.Label',
  hintKey: 'COG.Workbench.Part.MobDr.Hint',
  mark: { kind: 'rivets', colour: 'neutral' },
  blanks: ['amount'],
  ...amountAtPlace,
  add: (system) => ({ [DR]: wholeAt(system, DR) + 1 }),
  find: (system) => (wholeAt(system, DR) > 0 ? [{ path: DR }] : []),
  remove: () => ({ [DR]: 0 })
});

/** Evade and Surprise differ in their path, their derived base and their drawing only. */
function ratingPart({ id, word, key, derived, slot, mark }) {
  const path = `system.${key}`;
  registerWorkbenchPart({
    id,
    group: 'defense',
    createTypes: [MOB_BENCH_KEY],
    slot,
    labelKey: `COG.Workbench.Part.${word}.Label`,
    hintKey: `COG.Workbench.Part.${word}.Hint`,
    mark,
    blanks: ['amount'],
    ...amountAtPlace,
    add: (system) => ({ [path]: (system?.[key] ?? derived(system)) + 1 }),
    find: (system) => (system?.[key] !== null && system?.[key] !== undefined ? [{ path }] : []),
    // `null`: the rules' base again.
    remove: () => ({ [path]: null })
  });
}

ratingPart({ id: 'mob-evade', word: 'MobEvade', key: 'evadeBase', derived: derivedEvade, slot: 'socket', mark: { kind: 'feather', colour: 'neutral' } });
ratingPart({ id: 'mob-surprise', word: 'MobSurprise', key: 'surpriseBase', derived: derivedSurprise, slot: 'tip', mark: { kind: 'bulb', colour: 'gold' } });

/** The `ward` blank is the trait row's `type`; a name the creator gave the old type follows the new one. */
const wardBlank = {
  blankValue: (system, place, key) => (key === 'ward' ? (system.traits?.[Number(String(place).split('.').at(-1))]?.type ?? '') : undefined),
  setBlank: (system, place, key, value) => {
    if (key !== 'ward') return undefined;
    const at = Number(String(place).split('.').at(-1));
    const type = MOB_WARD_TYPES.includes(value) ? value : MOB_WARD_TYPES[0];
    return {
      'system.traits': (system.traits ?? []).map((row, index) => {
        if (index !== at) return row;
        const kept = row.name === newTraitRow(row.type).name ? newTraitRow(type).name : row.name;
        return { ...row, type, name: kept };
      })
    };
  }
};

/** The part of one damage type. */
function wardPart(type) {
  const slug = slugifyIdentifier(type);
  // A built-in type, and Physical, have a word of their own in the lang file.
  const builtIn = COG_DAMAGE_TYPES.includes(type) || type === PHYSICAL;
  return {
    id: `mob-ward.${slug}`,
    group: 'defense',
    slot: 'ring',
    labelKey: 'COG.Workbench.Part.MobWard.Label',
    labelData: { type },
    hintKey: 'COG.Workbench.Part.MobWard.Hint',
    // A type with its own word ("Fireproof", "Ironhide") uses it; another type's reads its own name before "proof".
    ...(builtIn ? {} : { nameWordText: `${type}proof` }),
    mark: { kind: 'ward', colour: colourKey(type) },
    blanks: ['ward'],
    ...wardBlank,
    add: (system) => ({ 'system.traits': [...(system.traits ?? []), { ...newTraitRow(MOB_WARD_TYPES[0]), damageType: type }] }),
    find: (system) => (system.traits ?? []).flatMap((row, index) => (
      MOB_WARD_TYPES.includes(row?.type) && slugifyIdentifier(row.damageType) === slug
        ? [{ path: `system.traits.${index}`, markKind: MARK_BY_WARD[row.type], colour: colourKey(type), ...(builtIn ? { nameWordKey: `${PROOF_WORD}${type}` } : {}) }]
        : [])),
    remove: removeRowAt
  };
}

/** The ward types the mob kind lists: Physical first, then the world's damage types (as the creator's own list is). */
const wardTypes = (ctx) => [PHYSICAL, ...(ctx?.damageTypes ?? []).filter((type) => slugifyIdentifier(type) !== slugifyIdentifier(PHYSICAL))];

registerWorkbenchFamily({ id: 'mob-wards', createTypes: [MOB_BENCH_KEY], parts: (ctx) => wardTypes(ctx).map(wardPart) });
