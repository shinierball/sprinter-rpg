/**
 * src/sourcery/grammars.mjs
 * Block grammars per kind. Generic label words only; nothing here names an entity.
 *
 * A grammar is:
 *   labels           label -> block field key, or `null` for a mechanic label (sliced, never hydrated: rule 6).
 *                    Label keys are normalised (`normalizeHeading`).
 *   quote            the first paragraph is the quote when it opens with a quotation mark.
 *   typeLine         the next short paragraph is a type line (mechanics, discarded).
 *   sidebar          block field that receives paragraphs set in a style other than the body style (segment 0).
 *   typeWords        the first paragraph in the stat block that reads as a type line gives its creature words, as printed, to this
 *                    block field (10.82e; still a mechanics line).
 *   mechanicSegment  segments from this index on are stat blocks: unknown `X:` lines are attacks (mechanics).
 *   continues        fields that absorb the unlabelled paragraphs that follow them.
 *   bulletLabels     a label may follow a printed bullet mark set as a piece of its own (core's sample kits)
 *   listLabels       a `continues` field whose label stands alone on its line absorbs the paragraphs after it (a bulleted list
 *                    printed under the label), set in the styles of the first one.
 *   bodyLabels       labels whose paragraph is body text, label word included (`Example:`): never a field, never dropped.
 *   anyLabelIsBody   every label is body text (a hub's prose: a bold lead-in keeps its words in the body)
 *   cells            the anchor is a table row; columns map to these block field keys.
 * Segments: a heading with the anchor's own hash opens the next segment (narrative, sidebar, stat block).
 */

const RANKS = { 'rank 5': 'rank5', 'rank 10': 'rank10', 'rank 15': 'rank15' };
const BODY_LABELS = Object.freeze(['example']);

export const GRAMMARS = Object.freeze({
  skill: { quote: true, typeLine: true, bodyLabels: BODY_LABELS, labels: { limitations: 'limitations', limitation: 'limitations', ...RANKS, 'base damage': null, 'ai favor': null, cooldown: null, effect: 'effect', favored: null } },
  spell: { quote: true, typeLine: true, bodyLabels: BODY_LABELS, labels: { limitations: 'limitations', limitation: 'limitations', ...RANKS, 'mana cost': null, range: null, duration: null, cooldown: null, 'base damage': null, 'ai favor': null, favored: null } },
  race: { bodyLabels: BODY_LABELS, labels: { prerequisites: 'prerequisites', prerequisite: 'prerequisites', 'stat bonuses': null, 'skill bonuses': null, 'race bonuses': null, size: null, movement: null, perks: 'perks', limitations: 'limitations', limitation: 'limitations' } },
  class: { bodyLabels: BODY_LABELS, labels: { prerequisites: 'prerequisites', prerequisite: 'prerequisites', 'class type': null, 'stat bonuses': null, 'skill bonuses': null, 'class bonuses': null, perks: 'perks', limitations: 'limitations', limitation: 'limitations', 'class spells': null, 'starting gear': null } },
  mob: { sidebar: 'sidebar', mechanicSegment: 1, typeWords: 'creature', continues: ['notes'], bodyLabels: BODY_LABELS, labels: { level: null, surprise: null, evade: null, move: null, dr: null, notes: 'notes' } },
  gear: { bodyLabels: BODY_LABELS, labels: { 'gear slot': null, warning: 'warning' } },
  buff: { bodyLabels: BODY_LABELS, labels: {} },
  debuff: { cells: ['description', 'duration'], labels: {} },
  achievement: { bodyLabels: BODY_LABELS, labels: { reward: 'reward', contents: 'contents' } },
  // A deity entry: labelled lines, then three benefit lists whose bullets follow their label (`continues`), so no bullet reads
  // as the story. Rivals, signature Skills and Stat are mechanics (identifiers in the spec).
  deity: {
    continues: ['acolyte', 'devotee', 'zealot'],
    listLabels: true,
    labels: {
      temple: 'temple', 'high supreme cleric': 'highCleric', 'daily offering': 'offering', rival: null, 'opposed to': null,
      'likely sponsor': 'sponsor', 'signature skills': null, 'signature stat': null, symbol: 'symbol',
      'additional acolyte benefits': 'acolyte', 'additional devotee benefits': 'devotee', 'additional zealot benefits': 'zealot'
    }
  },
  // A patron entry (core rulebook pp. 317-319): the story, then one labelled line each. The Additional Skills and the
  // Messaging Method are mechanics (identifiers and a choice in the spec).
  patron: {
    labels: {
      availability: 'availability', 'performance skills': 'performance', 'venue connections': 'venues',
      'additional skills': null, 'messaging method': null, quests: 'quests', favors: 'favours', rewards: 'rewards'
    }
  },
  // A sample kit (core p. 115): a heading, then four bullets that each open with a label. Every label is a field.
  kit: { bulletLabels: true, labels: { clothing: 'clothing', weapon: 'weapon', item: 'item', 'weird stuff': 'weird' } },
  // A loot-box kind has no entry of its own: its word is picked from another entry's block (a `tail` pick), so no label is read.
  boxKind: { labels: {} },
  // No space document is asked of a book (the books have no personal-space headings, 5.1). The empty grammar keeps the kind slicing into a body.
  space: { labels: {} }
});

/** Block fields a grammar's `typeWords` rule fills: a type line's words are a mechanics line, never the block's prefix text. */
export const TYPE_WORD_FIELDS = new Set(Object.values(GRAMMARS).map(g => g.typeWords).filter(Boolean));

export const KINDS = Object.freeze(Object.keys(GRAMMARS));

/** Grammars of text that is no document's: a hub's prose (10.80). Body only, `Example:` stays text, a stat block still ends it; no label is a field. Not a kind: no field map, no anchors `as`. */
const PROSE_GRAMMARS = Object.freeze({ section: { bodyLabels: BODY_LABELS, anyLabelIsBody: true, labels: {} } });

/** The grammar for a kind, or null for an unknown kind. */
export function grammarFor(kind) {
  const k = typeof kind === 'string' ? kind : '';
  if (Object.hasOwn(PROSE_GRAMMARS, k)) return PROSE_GRAMMARS[k];
  return Object.hasOwn(GRAMMARS, k) ? GRAMMARS[k] : null;
}
