/**
 * src/sourcery/field-maps.mjs
 * Per-kind field maps: which block part fills which human-text field of a redacted spec.
 *
 * Entry: `{ path, from, as }` or `{ path, join: { sep, parts: [{ label, from }] }, as }`.
 *   path   dotted path into the spec document; the hydrator only fills paths that already exist and are empty.
 *   from   a source key: `name`, `quote`, `body`, or `fields.<name>`.
 *   as     `text` (plain string, `<` and `>` neutralised) or `html` (escaped `<p>` paragraphs built by the system).
 *   join   several labelled parts in one field, for a skill's combined `upgrades` text; the labels are system text.
 *          A part is `{ label?, from }` (book text), `{ label?, from, ifNoPath }` (skipped when the spec has that path:
 *          a structural test) or `{ gen }` (a generator id of generators.mjs: mechanics written from the spec's own
 *          numbers, never read from the book, rules 3 and 6). A join fills only when a non-generator part has text.
 *
 * Other text that is mechanics in disguise is generated the same way; hydrators also accept a `generators` option
 * (`{ [path]: (spec) => string }`) for that.
 * Anything the compiler decides per entity goes in the anchors entry's `map` override, which may only re-source
 * paths listed here.
 */

import { isSourceKey, readTargetPath } from './anchors.mjs';

const rank = n => `rank${n}`;
const RANK_NOTES = [5, 10, 15].map(n => ({ path: `system.rankBreaks.${rank(n)}.notes`, from: `fields.${rank(n)}`, as: 'text' }));
const NAME = { path: 'name', from: 'name', as: 'text' };
// A kit entry's weapon name: a field path on the creation-loadouts entry (`weapon: { loadout, name, baseDamage }`), not a
// `weapon.*` tag. Joined from its segments so the engine tag-literal rail, which reads any quoted `weapon.<word>`, does not
// count it as a tag.
const KIT_WEAPON_NAME_PATH = ['weapon', 'name'].join('.');

/** A mob's creature words: filled from the printed type line. */
const CREATURE_TYPE_PATH = 'system.details.creatureType';

/**
 * A canon character's name (10.96, B6): the name cell joined with the generated level, so the level-1 and level-8 documents of one
 * character are named apart. Fills only when the name cell has text, so an unresolved sheet keeps its placeholder.
 */
const NAME_WITH_LEVEL = { sep: ' ', parts: [{ from: 'name' }, { gen: 'level' }] };

export const FIELD_MAPS = Object.freeze({
  skill: [
    NAME,
    // `as: 'text'` is the book's text; the hydrator renders it by the field's schema kind (an `HTMLField` gets paragraphs).
    { path: 'system.description', from: 'body', as: 'text' },
    { path: 'system.limitations', from: 'fields.limitations', as: 'text' },
    ...RANK_NOTES,
    {
      path: 'system.upgrades',
      join: { sep: '\n', parts: [5, 10, 15].map(n => ({ label: `Rank ${n}: `, from: `fields.${rank(n)}` })) },
      as: 'text'
    },
    // The notes join. The body goes to `description` where the spec has that path (11 skills).
    {
      path: 'system.notes',
      join: {
        sep: ' ',
        parts: [
          { from: 'body', ifNoPath: 'system.description' },
          { gen: 'range' }, { gen: 'cooldown' }, { gen: 'aiFavor' }, { gen: 'baseDamage' }
        ]
      },
      as: 'text'
    }
  ],
  spell: [
    NAME,
    { path: 'system.quote', from: 'quote', as: 'text' },
    { path: 'system.description', from: 'body', as: 'text' },
    { path: 'system.limitations', from: 'fields.limitations', as: 'text' },
    ...[5, 10, 15].map(n => ({ path: `system.upgrades.${rank(n)}`, from: `fields.${rank(n)}`, as: 'text' })),
    ...RANK_NOTES
  ],
  race: [
    NAME,
    { path: 'system.description', from: 'body', as: 'text' },
    { path: 'system.prerequisites', from: 'fields.prerequisites', as: 'text' }
  ],
  class: [
    NAME,
    { path: 'system.description', from: 'body', as: 'text' },
    { path: 'system.prerequisites', from: 'fields.prerequisites', as: 'text' }
  ],
  mob: [
    NAME,
    { path: 'prototypeToken.name', from: 'name', as: 'text' },
    { path: 'system.details.description', from: 'body', as: 'text' },
    { path: 'system.details.aiDescription', from: 'fields.sidebar', as: 'text' },
    { path: 'system.details.notes', from: 'fields.notes', as: 'text' },
    // 10.82e (D12): the printed creature words, filled from the type line.
    { path: CREATURE_TYPE_PATH, from: 'fields.creature', as: 'text' }
  ],
  gear: [
    NAME,
    { path: 'system.description', from: 'body', as: 'text' }
  ],
  buff: [
    NAME,
    { path: 'system.description', from: 'body', as: 'text' }
  ],
  debuff: [
    NAME,
    // The compiled debuff document carries its description twice (top level and under system).
    { path: 'description', from: 'fields.description', as: 'text' },
    { path: 'system.description', from: 'fields.description', as: 'text' },
    { path: 'system.duration', from: 'fields.duration', as: 'text' }
  ],
  achievement: [
    NAME,
    { path: 'system.quote', from: 'body', as: 'text' },
    // The default has no source; the compiler picks one per entity through the anchors entry's `map`.
    { path: 'system.description', from: 'fields.description', as: 'text' },
    { path: 'system.reward', from: 'fields.reward', as: 'text' },
    { path: 'system.rewardContents', from: 'fields.contents', as: 'text' }
  ],
  space: [
    NAME,
    { path: 'system.description', from: 'body', as: 'text' }
  ],
  // The title is the entry's whole heading line (the name and its epithet), picked into `fields.title`. Each tier benefit's
  // name is its bullet, picked into `fields.tier<n>` (n = its index in `tierEffects`): a deity holds at most nine.
  deity: [
    NAME,
    { path: 'system.title', from: 'fields.title', as: 'heading' },
    { path: 'system.temple', from: 'fields.temple', as: 'text' },
    { path: 'system.highCleric', from: 'fields.highCleric', as: 'text' },
    { path: 'system.offering.text', from: 'fields.offering', as: 'text' },
    { path: 'system.sponsor', from: 'fields.sponsor', as: 'text' },
    { path: 'system.symbol', from: 'fields.symbol', as: 'text' },
    { path: 'system.description', from: 'body', as: 'html' },
    ...Array.from({ length: 9 }, (_, n) => ({ path: `system.tierEffects.${n}.name`, from: `fields.tier${n}`, as: 'text' }))
  ],
  // A sample kit: the weapon's name and the three gear lines in the order the kit lists them (clothing, item, weird stuff).
  kit: [
    NAME,
    { path: KIT_WEAPON_NAME_PATH, from: 'fields.weapon', as: 'text' },
    { path: 'gear.0.name', from: 'fields.clothing', as: 'text' },
    { path: 'gear.1.name', from: 'fields.item', as: 'text' },
    { path: 'gear.2.name', from: 'fields.weird', as: 'text' }
  ],
  // A loot-box kind (the word a quest achievement's box carries): the name alone.
  boxKind: [NAME],
  // A canon character (10.96): the printed sheet's words, read from its cells. The embedded names and riders are restored by item
  // `_id` (`block.items`), not mapped here.
  character: [
    { path: 'name', join: NAME_WITH_LEVEL, as: 'text' },
    { path: 'prototypeToken.name', join: NAME_WITH_LEVEL, as: 'text' },
    { path: 'system.details.crawlerNumber', from: 'fields.crawlerNumber', as: 'text' },
    { path: 'system.details.gender', from: 'fields.gender', as: 'text' },
    { path: 'system.details.pastTrauma', from: 'fields.pastTrauma', as: 'text' },
    { path: 'system.details.looseEnds', from: 'fields.looseEnds', as: 'text' },
    { path: 'system.details.regrets', from: 'fields.regrets', as: 'text' },
    { path: 'system.details.notes', from: 'fields.notes', as: 'text' }
  ],
  // The specialty is the whole Performance Skills line (the printed specialty and its examples). The book prints no role
  // line, so `system.title` is not asked.
  patron: [
    NAME,
    { path: 'system.availability', from: 'fields.availability', as: 'text' },
    { path: 'system.specialty', from: 'fields.performance', as: 'text' },
    { path: 'system.venues', from: 'fields.venues', as: 'text' },
    { path: 'system.quests', from: 'fields.quests', as: 'text' },
    { path: 'system.favours', from: 'fields.favours', as: 'text' },
    { path: 'system.rewards', from: 'fields.rewards', as: 'text' },
    { path: 'system.description', from: 'body', as: 'html' }
  ]
});

/** The field map for a kind, or null for an unknown kind. */
export function fieldMapFor(kind) {
  const k = typeof kind === 'string' ? kind : '';
  return Object.hasOwn(FIELD_MAPS, k) ? FIELD_MAPS[k] : null;
}

/* ------------------------------------------------------------------------------------------------------------ */
/* The field-class table (option C)                                                                   */
/* ------------------------------------------------------------------------------------------------------------ */

/**
 * What kind of field a leaf is. `structured` fields ship as they are. `rules` text ships when it passes the scans and is
 * empty when it fails. `story` text is empty where the import asks the book for it. `name` follows the kind table of step N.
 */
export const FIELD_CLASS = Object.freeze({ STRUCTURED: 'structured', RULES: 'rules', STORY: 'story', NAME: 'name' });
const R = FIELD_CLASS.RULES;
const S = FIELD_CLASS.STORY;
const N = FIELD_CLASS.NAME;
const RANKS = [5, 10, 15];
/** A tier's cast option label (12.19): the option's own name for its choice, empty in the public tree. */
const CAST_OPTION_LABELS = Object.fromEntries(RANKS.map(n => [`system.rankBreaks.rank${n}.castOptions.*.label`, N]));
const LABELS = ['grants', 'startingItems', 'attackModifiers', 'checkModifiers', 'damageModifiers', 'defenseModifiers',
  'manaCostModifiers', 'recoveryModifiers', 'popularityTriggers', 'eventTriggers'].map(k => [`system.${k}.*.label`, N]);

/** The human text of a race or class's requirement rows: a row's display label and a note row's text. */
const REQUIREMENT_TEXT = { 'system.requirements.*.label': N, 'system.requirements.*.text': R };

/** The embedded items of a pet or a mercenary (skills, spells, gear): hand-written and public, listed so the short-line gate reads them. */
const EMBEDDED_ROWS = {
  'items.skill.name': N, 'items.skill.system.notes': R, 'items.skill.system.limitations': R, 'items.skill.system.checkNote': R, 'items.skill.system.upgrades': R, 'items.skill.system.range': R,
  ...Object.fromEntries(RANKS.map(n => [`items.skill.system.rankBreaks.rank${n}.notes`, R])),
  'items.spell.name': N, 'items.spell.system.description': R, 'items.spell.system.notes': R, 'items.spell.system.effects': R,
  'items.spell.system.duration': R, 'items.spell.system.range': R, 'items.spell.system.limitations': R,
  'items.gear.name': N, 'items.gear.system.description': R, 'items.gear.system.notes': R
};

/**
 * Per Sourcery kind (`KIND_OF_TYPE`), the class of each human-text path. A dotted pattern; `*` matches exactly one segment.
 * A document's own `description` is story, but not every `description` is: a skill's `techniqueConfig.description`, a gear outcome's `outcomes.*.description` and an embedded spell's `system.description` are rules. An embedded item is addressed as `items.<itemType>.<subpath>`. A path that is not listed is `structured`
 * (a coverage test makes every human-text leaf be listed).
 */
export const FIELD_CLASSES = Object.freeze({
  skill: {
    name: N, 'system.description': S, 'system.notes': R, 'system.limitations': R, 'system.upgrades': R,
    ...Object.fromEntries(RANKS.map(n => [`system.rankBreaks.rank${n}.notes`, R])),
    'system.checkNote': R, 'system.range': R, 'system.techniqueConfig.description': R, 'system.techniqueConfig.notes': R,
    'system.techniqueConfig.summaryBands.*.text': R, 'system.techniqueConfig.variants.*.label': N, ...CAST_OPTION_LABELS, ...Object.fromEntries(LABELS)
  },
  spell: {
    name: N, 'system.quote': S, 'system.description': S, 'system.limitations': R, 'system.duration': R, 'system.range': R,
    ...Object.fromEntries(RANKS.flatMap(n => [[`system.upgrades.rank${n}`, R], [`system.rankBreaks.rank${n}.notes`, R]])),
    ...CAST_OPTION_LABELS, ...Object.fromEntries(LABELS)
  },
  race: { name: N, 'system.description': S, 'system.prerequisites': R, ...REQUIREMENT_TEXT, ...Object.fromEntries(LABELS) },
  class: { name: N, 'system.description': S, 'system.prerequisites': R, ...REQUIREMENT_TEXT, ...Object.fromEntries(LABELS) },
  mob: {
    name: N, 'prototypeToken.name': N, 'system.details.description': S, 'system.details.aiDescription': S,
    'system.details.notes': S, 'system.details.special': R, 'system.details.creatureType': N,
    'items.attack.name': N, 'items.attack.system.effects': R,
    'items.spell.name': N, 'items.spell.system.description': R, 'items.spell.system.notes': R, 'items.spell.system.effects': R,
    'items.spell.system.duration': R, 'items.spell.system.range': R,
    'items.loot.name': N, 'items.loot.system.description': S, 'items.loot.system.notes': R
  },
  gear: {
    name: N, 'system.description': S, 'system.notes': R, 'system.outcomes.*.description': R, 'system.outcomes.*.name': N,
    'system.outcomes.*.spellName': N, 'system.spellName': N, ...Object.fromEntries(LABELS)
  },
  buff: { name: N, 'system.description': S, 'system.duration': R, ...Object.fromEntries(LABELS) },
  debuff: { name: N, description: S, 'system.description': S, 'system.duration': R },
  achievement: { name: N, 'system.quote': S, 'system.description': S, 'system.reward': R, 'system.rewardContents': R },
  space: { name: N, 'system.description': S },
  // Every deity text is the book's own (withheld below); a tier benefit's name takes a placeholder in the public spec.
  deity: {
    name: N, 'system.title': S, 'system.temple': S, 'system.highCleric': S, 'system.offering.text': S, 'system.sponsor': S,
    'system.symbol': S, 'system.description': S, 'system.tierEffects.*.name': N, 'system.signatureEffects.*.name': N
  },
  // Every kit text is the book's own (withheld below).
  kit: { name: N, [KIT_WEAPON_NAME_PATH]: N, 'gear.*.name': N },
  // The kind word is the book's own (withheld below).
  boxKind: { name: N },
  // Every patron text is the book's own (withheld below).
  patron: {
    name: N, 'system.title': S, 'system.availability': S, 'system.specialty': S, 'system.venues': S, 'system.quests': S,
    'system.favours': S, 'system.rewards': S, 'system.description': S
  },
  // Every character word is the sheet's own (withheld below). An embedded row's name takes a placeholder in the public spec; a gear
  // or loot row's rider is its `notes`, emptied and restored by `_id`.
  character: {
    name: N, 'prototypeToken.name': N, 'system.details.crawlerNumber': N, 'system.details.gender': S, 'system.details.pastTrauma': S,
    'system.details.looseEnds': S, 'system.details.regrets': S, 'system.details.notes': S,
    'items.gear.name': N, 'items.gear.system.notes': S, 'items.loot.name': N, 'items.loot.system.notes': S,
    'items.buff.name': N, 'items.skill.name': N,
    // The catalog copies (a skill, a spell, a buff) carry the class of their source kind's table: the imported document's own text.
    'items.skill.system.description': S, 'items.skill.system.notes': R, 'items.skill.system.limitations': R, 'items.skill.system.upgrades': R, 'items.skill.system.checkNote': R, 'items.skill.system.range': R,
    ...Object.fromEntries(RANKS.map(n => [`items.skill.system.rankBreaks.rank${n}.notes`, R])),
    'items.spell.name': N, 'items.spell.system.quote': S, 'items.spell.system.description': S, 'items.spell.system.notes': R, 'items.spell.system.limitations': R,
    'items.spell.system.duration': R, 'items.spell.system.range': R,
    ...Object.fromEntries(RANKS.flatMap(n => [[`items.spell.system.upgrades.rank${n}`, R], [`items.spell.system.rankBreaks.rank${n}.notes`, R]])),
    'items.skill.system.techniqueConfig.description': R, 'items.skill.system.techniqueConfig.notes': R, 'items.skill.system.techniqueConfig.summaryBands.*.text': R,
    'items.buff.system.description': S, 'items.buff.system.duration': R,
    'items.gear.system.description': S, 'items.loot.system.description': S,
    // A block crawler (10.96k) embeds its Race and Class by ref, a copy of the imported document, and its attacks by name (restored from the mob's printed attack lines).
    'items.race.name': N, 'items.race.system.description': S, 'items.race.system.prerequisites': R, 'items.race.system.grantedEffects.*.system.duration': R,
    'items.class.name': N, 'items.class.system.description': S, 'items.class.system.prerequisites': R, 'items.class.system.grantedEffects.*.system.duration': R,
    'items.attack.name': N
  },
  // No grammar and no import path; listed for completeness and for the coverage test. Never redacted (src/data/*.mjs).
  pet: { name: N, 'prototypeToken.name': N, 'system.details.notes': S, ...EMBEDDED_ROWS },
  mercenary: { name: N, 'prototypeToken.name': N, 'system.details.notes': S, 'system.details.special': R, ...EMBEDDED_ROWS }
});

/** Story paths emptied on every canon document of the kind (a mob's prose and a spell's quote). */
export const WITHHELD_PATHS = Object.freeze({
  mob: Object.freeze(['system.details.description', 'system.details.aiDescription', 'system.details.notes']),
  spell: Object.freeze(['system.quote']),
  deity: Object.freeze(['system.title', 'system.temple', 'system.highCleric', 'system.offering.text', 'system.sponsor', 'system.symbol', 'system.description']),
  patron: Object.freeze([
    'system.availability', 'system.specialty', 'system.venues', 'system.quests', 'system.favours', 'system.rewards',
    'system.description'
  ]),
  // A character's story paths. Its number and name are name-class and emptied by the redaction all the same.
  character: Object.freeze(['system.details.gender', 'system.details.pastTrauma', 'system.details.looseEnds', 'system.details.regrets', 'system.details.notes'])
});

const COMPILED = new Map();
function compiledClasses(kind) {
  if (!COMPILED.has(kind)) {
    COMPILED.set(kind, Object.entries(FIELD_CLASSES[kind] ?? {}).map(([pattern, cls]) => ({ segs: pattern.split('.'), cls })));
  }
  return COMPILED.get(kind);
}

/**
 * The class of a path of a kind: an exact or `*`-segment match of the table, else `structured`.
 * @param {string} kind Sourcery kind (`KIND_OF_TYPE`)
 * @param {string} classPath see {@link classPathOf}
 * @returns {'structured'|'rules'|'story'|'name'}
 */
export function fieldClass(kind, classPath) {
  if (typeof kind !== 'string' || !Object.hasOwn(FIELD_CLASSES, kind) || typeof classPath !== 'string') return FIELD_CLASS.STRUCTURED;
  const segs = classPath.split('.');
  for (const row of compiledClasses(kind)) {
    if (row.segs.length === segs.length && row.segs.every((s, i) => s === '*' || s === segs[i])) return row.cls;
  }
  return FIELD_CLASS.STRUCTURED;
}

/** True when the path is emptied on every canon document of the kind, whatever the anchors say. */
export const isWithheldPath = (kind, path) => Object.hasOwn(WITHHELD_PATHS, kind) && WITHHELD_PATHS[kind].includes(path);

/**
 * The table address of a leaf: `items.3.system.effects` or `items.<_id>.system.effects` on a doc becomes
 * `items.attack.system.effects` (the embedded item's type); other paths are unchanged.
 */
export function classPathOf(doc, leafPath) {
  const m = /^items\.([^.]+)\.(.+)$/.exec(String(leafPath));
  const items = doc?.items && typeof doc.items === 'object' ? Array.from(doc.items) : null;
  if (!m || !items) return String(leafPath);
  const item = items.find(i => i && typeof i === 'object' && i._id === m[1]) ?? (/^\d+$/.test(m[1]) ? items[Number(m[1])] : null);
  return item && typeof item.type === 'string' && item.type ? `items.${item.type}.${m[2]}` : String(leafPath);
}

/**
 * The embedded text the importer fills from the rest of a stat-block paragraph its entry's `items` selector finds (an attack's
 * `effects`), by kind, as the class path of the leaf. Not in the field map: its path holds the embedded item's own id.
 */
export const STAT_LINE_TEXT_PATHS = Object.freeze({ mob: Object.freeze(['items.attack.system.effects']) });

/**
 * The embedded text the importer fills from an embedded item's own rider cell (`block.items[id].text`), by kind, as the class path of the leaf:
 * a character's gear and loot `notes`. The same rule as {@link STAT_LINE_TEXT_PATHS}: the leaf must be one the redaction emptied.
 */
export const EMBEDDED_TEXT_PATHS = Object.freeze({ character: Object.freeze(['items.gear.system.notes', 'items.loot.system.notes']) });

/** The leaf path of an embedded item's `notes`, `items.<id>.system.notes`: what the redaction lists when it empties a rider. */
export const itemNotesPath = id => `items.${id}.system.notes`;

/** The leaf path of an embedded item's `effects`, `items.<id>.system.effects`: what the redaction lists when it empties it. */
export const itemEffectsPath = id => `items.${id}.system.effects`;

/**
 * The embedded item a leaf path names when the importer can fill it from a stat line: the item's `_id`, else null. True only for a
 * leaf in {@link STAT_LINE_TEXT_PATHS} of an item the entry's `items` selects (not a `none` one).
 * @param {string} kind
 * @param {object} doc the document holding the item
 * @param {string} leafPath `items.<_id>.system.effects`
 * @param {{ items?: { id: string, none?: boolean }[] }|null|undefined} entry the anchors entry
 * @returns {string|null}
 */
export function statLineItemOf(kind, doc, leafPath, entry) {
  if (!(STAT_LINE_TEXT_PATHS[kind] ?? []).includes(classPathOf(doc, leafPath))) return null;
  const id = /^items\.([^.]+)\./.exec(String(leafPath))?.[1];
  return id && (entry?.items ?? []).some(it => it.id === id && !it.none) ? id : null;
}

/** The source keys an entry lends: its `fields` plus the keys of its `more[]` extras; null when it lends them all. */
export function providedKeys(entry) {
  if (!entry?.fields) return null;
  return [...new Set([...entry.fields, ...(entry.more ?? []).flatMap(m => m.fields ?? [])])];
}

/**
 * The mapped paths an anchors entry asks the book for: the same rule as the hydrator. The entry lends source keys; a path is
 * asked when its source key (the entry's `map` override applied) is lent, or, for a join, when a book part is lent.
 * @param {string} kind
 * @param {object|null|undefined} entry a sanitised anchors entry; none means the document is not anchored and nothing is asked
 * @param {object} [doc] the document, to resolve a join part that is skipped when the document has another path
 * @returns {Set<string>}
 */
export function askedPaths(kind, entry, doc = null) {
  const out = new Set();
  const map = fieldMapFor(kind);
  if (!map || !entry) return out;
  const provided = providedKeys(entry);
  const lends = key => !provided || provided.includes(key);
  const override = {};
  for (const [target, from] of Object.entries(entry.map ?? {})) {
    const p = readTargetPath(target);
    if (p && map.some(m => m.path === p) && isSourceKey(from)) override[p] = from;
  }
  const has = path => path.split('.').reduce((o, k) => (o && typeof o === 'object' && Object.hasOwn(o, k) ? o[k] : undefined), doc) !== undefined;
  for (const m of map) {
    if (m.join && !Object.hasOwn(override, m.path)) {
      if (m.join.parts.some(p => !p.gen && !(p.ifNoPath && doc && has(p.ifNoPath)) && lends(p.from))) out.add(m.path);
    } else if (lends(override[m.path] ?? m.from)) out.add(m.path);
  }
  return out;
}
