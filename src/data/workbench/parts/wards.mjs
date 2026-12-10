/**
 * src/data/workbench/parts/wards.mjs
 * The ward family (10.60 section 6.1, group `defense`): one part per damage type in force (`ctx.damageTypes`) and `ward-all` for a row
 * with no type, each writing a `system.defenseModifiers` row of the item's start kind: `resistance` on a buff, `vulnerability` on a
 * debuff (`ctx.createType`). The `ward` blank turns the row into any of the three kinds in place (Resist, Immune, Weak), and each part
 * finds the rows of all three kinds, so one stored row stays one part through the edit. Each found place is drawn by its kind
 * (`ward`, `wardFull`, `bullseye`) in the type's colour, and carries the suggested-name word of its kind ("Fireproof", "Brittle").
 */
import { getPath } from '../../../utils/set-path.mjs';
import { slugifyIdentifier } from '../../../utils/identifier.mjs';
import { COG_DAMAGE_TYPES } from '../../damage-types.mjs';
import { registerWorkbenchFamily, registerWorkbenchPart } from '../registry.mjs';
import { colourKey } from './elements.mjs';
import { appendRow, removeRowAt } from './stat-rows.mjs';

/** The three kinds of a ward row, in the order the `ward` blank lists them. */
export const WARD_KINDS = Object.freeze(['resistance', 'immunity', 'vulnerability']);

/** The kinds that offer the wards: a buff, a debuff and a piece of gear. */
const WARD_CREATE_TYPES = ['buff', 'debuff', 'gear'];

/** The kind a new ward starts as, by the create type: a debuff's is a weakness, everything else's a resistance. */
const startKind = (ctx) => (ctx?.createType === 'debuff' ? 'vulnerability' : 'resistance');

/** The drawing of each kind: a ward, a whole ward (immune) and a target (weak). */
const MARK_BY_KIND = Object.freeze({ resistance: 'ward', immunity: 'wardFull', vulnerability: 'bullseye' });

/** The start of a ward part's id (`ward.fire`). */
const WARD_PART_PREFIX = 'ward.';

/** The suggested-name word of a weakness (any type) and of a ward with no type. */
const BRITTLE_WORD = 'COG.Workbench.NameWord.Brittle';
const WARDED_WORD = 'COG.Workbench.NameWord.Warded';

/** The `ward` blank is the row's `kind`. */
const wardBlank = {
  blankValue: (system, place, key) => (key === 'ward' ? (getPath({ system }, `${place}.kind`) ?? '') : undefined),
  setBlank: (system, place, key, value) => (key === 'ward' ? { [`${place}.kind`]: WARD_KINDS.includes(value) ? value : WARD_KINDS[0] } : undefined)
};

/** The shape shared by every ward part. */
const ward = (rest) => ({
  group: 'defense',
  createTypes: WARD_CREATE_TYPES,
  slot: 'strike',
  blanks: ['ward'],
  takesConditions: true,
  ...wardBlank,
  remove: removeRowAt,
  ...rest
});

/**
 * The found places of the ward rows `keep` accepts: each drawn by its row's kind in `colour` and carrying the name word of its kind
 * (a weakness is "Brittle" whatever its type; `word` is the other kinds').
 * @param {object} system the draft's `system`
 * @param {(row: object) => boolean} keep
 * @param {string} colour
 * @param {string} word the lang key of the name word of a resistance or immunity, or ''
 */
function wardPlaces(system, keep, colour, word) {
  return (Array.isArray(system?.defenseModifiers) ? system.defenseModifiers : []).flatMap((row, index) => {
    if (!WARD_KINDS.includes(row?.kind) || !keep(row)) return [];
    const nameWordKey = row.kind === 'vulnerability' ? BRITTLE_WORD : word;
    return [{ path: `system.defenseModifiers.${index}`, markKind: MARK_BY_KIND[row.kind], colour, ...(nameWordKey ? { nameWordKey } : {}) }];
  });
}

/** @returns {object} the part for one damage type */
function wardPart(type) {
  const builtIn = COG_DAMAGE_TYPES.includes(type);
  const slug = slugifyIdentifier(type);
  return ward({
    id: `${WARD_PART_PREFIX}${slug}`,
    labelKey: 'COG.Workbench.Part.Ward.Label',
    labelData: { type },
    hintKey: 'COG.Workbench.Part.Ward.Hint',
    mark: { kind: 'ward', colour: colourKey(type) },
    // Dropped on an aura line, it is a resistance the aura grants (`auraDropAt`).
    offers: { resistance: type },
    // A built-in type has its own word ("Fireproof"); another type's reads its own name before "proof".
    ...(builtIn ? {} : { nameWordText: `${type}proof` }),
    add: (system, ctx) => appendRow(system, 'defenseModifiers', { kind: startKind(ctx), damageType: type }),
    find: (system) => wardPlaces(system, (row) => slugifyIdentifier(row.damageType) === slug, colourKey(type), builtIn ? `COG.Workbench.NameWord.Proof.${type}` : '')
  });
}

registerWorkbenchFamily({
  id: 'wards',
  createTypes: WARD_CREATE_TYPES,
  parts: (ctx) => (ctx?.damageTypes ?? COG_DAMAGE_TYPES).map(wardPart)
});

registerWorkbenchPart(ward({
  id: 'ward-all',
  labelKey: 'COG.Workbench.Part.WardAll.Label',
  hintKey: 'COG.Workbench.Part.WardAll.Hint',
  mark: { kind: 'ward', colour: 'neutral' },
  add: (system, ctx) => appendRow(system, 'defenseModifiers', { kind: startKind(ctx), damageType: '' }),
  find: (system) => wardPlaces(system, (row) => !String(row.damageType ?? '').trim(), 'neutral', WARDED_WORD)
}));
