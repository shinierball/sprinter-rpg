/**
 * Printing `describeVocabulary()` entries as text, for the copy-paste prompt and the Prize Writer's reference files alike.
 * Pure. English on purpose: the text is read by a model, not shown in the Foundry UI.
 */

/** What a draft field means in words, by its path (the type-level fields; a row field has no entry). Appended to the field's notes. */
const FIELD_NOTES = Object.freeze({
  quantity: 'how many',
  value: 'the price',
  drBonus: 'flat damage reduction, the "3 DR" of the rules',
  'area.hasArea': 'true when every attack covers an area',
  'area.radius': 'feet',
  'area.radiusPlus.stat': 'the holder\'s stat added to the radius, "15 + Int"',
  'area.radiusPlus.form': '"mod" adds the Mod ("Int"), "score" the whole stat ("Intelligence")',
  critMultiplier: 'damage multiplier on a Critical Hit',
  executionMode: '"all" runs every effect; "random" picks one effect by weight',
  'healingCadence.every': 'the heal fires once every this many rounds; 1 is every round',
  'healingCadence.fastAtStat': 'a stat key; while the buff\'s Rank is at least the holder\'s Mod in it, the heal fires every round',
  'manaCadence.every': 'the Mana restore fires once every this many rounds (60 is every 10 minutes); 1 is every round'
});

/** Words that replace the bare type of a text field that holds a formula. */
const FIELD_TYPE_WORDS = Object.freeze({
  healingPerRound: 'a dice formula or number, Health per round',
  manaPerRound: 'a dice formula or number, Mana per round',
  damagePerRound: 'a dice formula or number, Health per round'
});

/** Whether two lists hold the same values in the same order. */
export const sameList = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

/**
 * `name (number, integer, min 0; one of: a, b; an id from skills)`. A list printed once elsewhere (damage types, stats,
 * slots, weapon tags) is named instead of repeated: `shared` is `[[list, 'its name'], ...]`.
 * @param {{ path?: string, name?: string, type: string, integer?: boolean, min?: number, max?: number, choices?: string[], ref?: string }} field
 * @param {Array<[string[], string]>} shared
 * @returns {string}
 */
export function fieldText(field, shared) {
  const notes = [(field.path && FIELD_TYPE_WORDS[field.path]) || field.type];
  if (field.integer) notes.push('integer');
  if (field.min !== undefined) notes.push(`min ${field.min}`);
  if (field.max !== undefined) notes.push(`max ${field.max}`);
  if (field.choices?.length) {
    const choices = field.choices.filter((c) => c !== '');
    const named = shared.find(([list]) => list.length && sameList(list, choices));
    notes.push(named ? `one of ${named[1]}` : `one of: ${choices.join(', ')}`);
  }
  if (field.ref) notes.push(`an id from the ${field.ref} list`);
  if (field.path && FIELD_NOTES[field.path]) notes.push(FIELD_NOTES[field.path]);
  return `${field.path ?? field.name} (${notes.join(', ')})`;
}
