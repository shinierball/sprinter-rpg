/**
 * src/data/workbench/registry.mjs
 * The Workbench's two registries (the weapon Workbench). A part is what the bin offers and the bench draws, a
 * shape is how one kind of weapon is drawn. Both are data: each registers itself from its own file, as setup kinds and row
 * kinds do, and a module adds its own through `game.cog.registerWorkbenchPart` / `registerWorkbenchShape` (public API).
 * Pure, below the layering line.
 *
 * A part is an object with the keys of `WORKBENCH_PART_KEYS` (the guide, `docs/module-and-macro-api.md`, lists each; a key outside
 * the set is refused so a typo is not silently ignored). `add` returns an update for the draft (`{ 'system.damageModifiers': [...] }`),
 * `find` returns the places in the draft the part recognises (`[{ path }]`); both are pure and `find` must recognise what `add`
 * wrote. The blanks a part carries come from the vocabulary in `blanks.mjs`; what may be dropped on a part's zone is read through
 * `dropZone` / `drop` and the dropped part's `offers`.
 *
 * A shape `{ id, tags, draw(options), createTypes?, matches?(system), labelKey? }`: `tags` are the type tags it draws (empty when `matches` is given),
 * `createTypes` the drafts it draws (the weapon by default), `matches(system)` picks it by a field of the draft, `labelKey` names it in a list; `draw` is pure geometry in the fixed box
 * (`geometry.mjs`) and returns `{ body, strike, strikeCls?, over, edge, drip, socket, grip, tip, lanes? }` (`lanes`: ready-made point lists a `drip` mark takes whole, picked by the mark's `lane`), where `body` and `over`
 * are lists of drawing primitives `{ el: 'rect' | 'circle' | 'line' | 'path', cls, ...attributes }` (no HTML) and the rest
 * are the slots marks attach to. `options` are `{ twoHanded, reach, heavy }` read from the draft.
 *
 * A shape's `id` is permanent: a custom tag's `workbenchShape` stores it in the world's `customTags` setting, so renaming or
 * removing a registered shape needs a migration of `customTags[*].workbenchShape` (`shapeFor` falls back to the kind's drawing for
 * an id it does not know, so nothing breaks in the meantime).
 */
import { PLAIN_SHAPE } from './shapes/plain.mjs';
import { WORKBENCH_BLANKS } from './blanks.mjs';

/**
 * Where in the bin a part is listed: the one closed list of every group of every item type (a kind lists its own subset in the
 * order its bin shows them).
 */
export const WORKBENCH_GROUPS = Object.freeze([
  'elements', 'shape', 'sockets', 'onHit', 'conditions', 'fields',
  'defense', 'stats', 'rolls', 'perRound', 'timing', 'stacking', 'uses', 'rewards', 'springs', 'struck', 'ranks', 'support',
  'gifts', 'offering', 'access', 'facilities', 'comforts',
  'attacks', 'billing', 'body', 'abilities'
]);

/** Where on the drawing a part lands. */
const SLOTS = Object.freeze(['strike', 'grip', 'socket', 'tip', 'tag', 'ring']);

const REQUIRED_PART_TEXT = Object.freeze(['id', 'labelKey']);

/** Every key a part definition may carry: the promise of the guide, and the set `registerWorkbenchPart` accepts. */
const WORKBENCH_PART_KEYS = Object.freeze([
  'id', 'group', 'createTypes', 'slot', 'labelKey', 'labelData', 'hintKey', 'mark', 'nameWordKey', 'nameWordText',
  'takesConditions', 'add', 'find', 'remove', 'addNote', 'sentenceText',
  'blanks', 'lineBlanks', 'blankValue', 'setBlank',
  'conditionTag', 'offers', 'dropZone', 'drop'
]);

/** The keys a mark carries: its drawing, its colour, and how its copies are placed along the slot (`each`: one copy per instance). */
const WORKBENCH_MARK_KEYS = Object.freeze(['kind', 'colour', 'offset', 'along', 'spacing', 'each', 'lane']);

/** The drawings a mark can be (`motes` is the shared one for a type the system does not ship; `tagNone` is a struck-through tag). */
const WORKBENCH_MARK_KINDS = Object.freeze([
  'flame', 'shard', 'drip', 'bolt', 'bubble', 'impact', 'ring', 'rays', 'wisp', 'spike', 'eye', 'slash', 'wave', 'ember',
  'motes', 'gem', 'fan', 'blast', 'bar', 'burst', 'tag', 'tagNone',
  'medal', 'medalCracked', 'arrowUp', 'arrowDown', 'heart', 'sparkle', 'bulb', 'moon', 'key', 'tally', 'ward', 'wardFull',
  'bullseye', 'feather', 'rivets',
  'gift', 'coin', 'bell', 'hourglass', 'pips', 'balloon', 'sign',
  'stitch', 'lens', 'mirror', 'swirl', 'button', 'sticker',
  'star', 'dots', 'shield',
  'crate', 'bed', 'bunk', 'dumbbell', 'anvil', 'easel', 'till', 'door', 'poster',
  'crown'
]);

/** The colour tokens a mark is drawn in (each a theme token). */
const WORKBENCH_MARK_COLOURS = Object.freeze([
  'acid', 'bludgeoning', 'electric', 'fire', 'force', 'holy', 'ice', 'necrotic', 'piercing', 'poison', 'psychic', 'slashing',
  'sonic', 'brimstone', 'gold', 'neutral', 'jewel', 'heal', 'mana', 'signal'
]);

/** The values `mark.along` takes. */
const MARK_ALONG = Object.freeze(['drip']);

/** The keys of `offers`: what a part gives to a zone another part declares (`dropZone`) when it is dropped on it. */
const WORKBENCH_OFFER_KEYS = Object.freeze(['damageType', 'debuff', 'attackBonus', 'resistance']);

/** @type {Map<string, object>} */
const PARTS = new Map();
/** @type {Map<string, object>} */
const FAMILIES = new Map();
/** @type {Map<string, object>} */
const SHAPES = new Map();

/**
 * Add or replace a part.
 * @param {object} def see the module comment
 * @returns {object} the frozen definition
 * @throws {Error} when a required key is missing or of the wrong kind
 */
export function registerWorkbenchPart(def) {
  const part = checkedPart(def);
  PARTS.set(part.id, part);
  return part;
}

/** A part definition checked and frozen; the message names what is wrong. */
function checkedPart(def) {
  const name = (message) => `registerWorkbenchPart: part "${def?.id}" ${message}`;
  for (const key of REQUIRED_PART_TEXT) {
    if (typeof def?.[key] !== 'string' || !def[key].trim()) throw new Error(`registerWorkbenchPart: a part needs a text "${key}"`);
  }
  const unknown = Object.keys(def).filter((key) => !WORKBENCH_PART_KEYS.includes(key));
  if (unknown.length) throw new Error(name(`has the unknown key "${unknown[0]}"; the keys are ${WORKBENCH_PART_KEYS.join(', ')}`));
  if (!WORKBENCH_GROUPS.includes(def.group)) throw new Error(`registerWorkbenchPart: part "${def.id}" has group "${def.group}"; use one of ${WORKBENCH_GROUPS.join(', ')}`);
  if (!SLOTS.includes(def.slot)) throw new Error(`registerWorkbenchPart: part "${def.id}" has slot "${def.slot}"; use one of ${SLOTS.join(', ')}`);
  if (!Array.isArray(def.createTypes) || !def.createTypes.length) throw new Error(`registerWorkbenchPart: part "${def.id}" needs createTypes, a list such as ['weapon']`);
  for (const key of ['add', 'find']) {
    if (typeof def[key] !== 'function') throw new Error(`registerWorkbenchPart: part "${def.id}" needs a function "${key}"`);
  }
  for (const key of ['remove', 'addNote', 'sentenceText', 'blankValue', 'setBlank', 'drop']) {
    if (def[key] !== undefined && typeof def[key] !== 'function') throw new Error(name(`has "${key}" that is not a function`));
  }
  checkedMark(def, name);
  checkedBlanks(def, name);
  if (def.conditionTag !== undefined && (typeof def.conditionTag !== 'string' || !def.conditionTag)) throw new Error(name('needs a text "conditionTag"'));
  if (def.offers !== undefined) {
    const bad = Object.keys(def.offers ?? {}).find((key) => !WORKBENCH_OFFER_KEYS.includes(key));
    if (!def.offers || typeof def.offers !== 'object' || bad) throw new Error(name(`has "offers" with ${bad ? `the unknown key "${bad}"` : 'no object'}; use ${WORKBENCH_OFFER_KEYS.join(', ')}`));
  }
  if ((def.dropZone === undefined) !== (def.drop === undefined)) throw new Error(name('needs both "dropZone" and "drop", or neither'));
  if (def.dropZone !== undefined && (typeof def.dropZone !== 'string' || !def.dropZone)) throw new Error(name('needs a text "dropZone"'));
  return Object.freeze({ ...def, createTypes: Object.freeze([...def.createTypes]) });
}

/** A part's `mark` checked: a known drawing and colour, and no key the drawing does not read. */
function checkedMark(def, name) {
  if (def.mark === undefined) return;
  const mark = def.mark;
  if (!mark || typeof mark !== 'object') throw new Error(name('has a "mark" that is not an object'));
  const bad = Object.keys(mark).find((key) => !WORKBENCH_MARK_KEYS.includes(key));
  if (bad) throw new Error(name(`has a mark with the unknown key "${bad}"; use ${WORKBENCH_MARK_KEYS.join(', ')}`));
  if (!WORKBENCH_MARK_KINDS.includes(mark.kind)) throw new Error(name(`has mark kind "${mark.kind}"; use one of ${WORKBENCH_MARK_KINDS.join(', ')}`));
  if (!WORKBENCH_MARK_COLOURS.includes(mark.colour)) throw new Error(name(`has mark colour "${mark.colour}"; use one of ${WORKBENCH_MARK_COLOURS.join(', ')}`));
  if (mark.along !== undefined && !MARK_ALONG.includes(mark.along)) throw new Error(name(`has mark "along" "${mark.along}"; use ${MARK_ALONG.join(', ')}`));
  if (mark.lane !== undefined && !Number.isInteger(mark.lane)) throw new Error(name('has a mark "lane" that is not a whole number'));
  if (mark.each !== undefined && typeof mark.each !== 'boolean') throw new Error(name('has a mark "each" that is not true or false'));
}

/** A part's `blanks` and `lineBlanks` checked against the vocabulary of `blanks.mjs`. */
function checkedBlanks(def, name) {
  if (def.blanks !== undefined && !Array.isArray(def.blanks)) throw new Error(name('needs "blanks" as a list of blank keys'));
  for (const key of def.blanks ?? []) {
    if (!WORKBENCH_BLANKS[key]) throw new Error(name(`has the unknown blank "${key}"; use one of ${Object.keys(WORKBENCH_BLANKS).join(', ')}`));
  }
  if (def.lineBlanks !== undefined && !Array.isArray(def.lineBlanks)) throw new Error(name('needs "lineBlanks" as a list of { line, key, field? }'));
  for (const entry of def.lineBlanks ?? []) {
    if (typeof entry?.line !== 'string' || !entry.line || !WORKBENCH_BLANKS[entry?.key] || (entry.field !== undefined && typeof entry.field !== 'string')) {
      throw new Error(name(`has a "lineBlanks" entry that is not { line: path, key: one of ${Object.keys(WORKBENCH_BLANKS).join(', ')}, field?: path }`));
    }
  }
}

/**
 * Add or replace a shape. A shape listed earlier wins when two draw the same type tag.
 * @param {object} def see the module comment
 * @returns {object} the frozen definition
 * @throws {Error} when the id, the tag list or `draw` is missing
 */
export function registerWorkbenchShape(def) {
  if (typeof def?.id !== 'string' || !def.id.trim()) throw new Error('registerWorkbenchShape: a shape needs a text "id"');
  const name = (message) => `registerWorkbenchShape: shape "${def.id}" ${message}`;
  const hasTags = Array.isArray(def.tags) && def.tags.length > 0;
  if (def.tags !== undefined && (!Array.isArray(def.tags) || def.tags.some((tag) => typeof tag !== 'string'))) throw new Error(name('needs "tags" as a list of tag ids'));
  if (def.matches !== undefined && typeof def.matches !== 'function') throw new Error(name('has "matches" that is not a function'));
  if (!hasTags && typeof def.matches !== 'function') throw new Error(name('needs tags (the type tags it draws) or a function "matches(system)"'));
  if (def.createTypes !== undefined && (!Array.isArray(def.createTypes) || !def.createTypes.length || def.createTypes.some((type) => typeof type !== 'string'))) {
    throw new Error(name('needs "createTypes" as a list such as [\'weapon\']'));
  }
  if (def.labelKey !== undefined && (typeof def.labelKey !== 'string' || !def.labelKey)) throw new Error(name('needs a text "labelKey"'));
  if (typeof def.draw !== 'function') throw new Error(name('needs a function "draw"'));
  const shape = Object.freeze({ ...def, tags: Object.freeze([...(def.tags ?? [])]), createTypes: Object.freeze([...(def.createTypes ?? ['weapon'])]) });
  SHAPES.set(shape.id, shape);
  return shape;
}

/**
 * Add or replace a family: a function that makes one part per entry of a catalog (a bonus-damage part per damage type), so a
 * homebrew entry appears in the bin with no code. `parts(ctx)` returns part definitions as `registerWorkbenchPart` takes them.
 * @param {{ id: string, createTypes: string[], parts: (ctx: object) => object[] }} def
 * @returns {object} the frozen definition
 * @throws {Error} when the id, the create types or `parts` is missing
 */
export function registerWorkbenchFamily(def) {
  if (typeof def?.id !== 'string' || !def.id.trim()) throw new Error('registerWorkbenchFamily: a family needs a text "id"');
  if (!Array.isArray(def.createTypes) || !def.createTypes.length) throw new Error(`registerWorkbenchFamily: family "${def.id}" needs createTypes, a list such as ['weapon']`);
  if (typeof def.parts !== 'function') throw new Error(`registerWorkbenchFamily: family "${def.id}" needs a function "parts"`);
  const family = Object.freeze({ ...def, createTypes: Object.freeze([...def.createTypes]) });
  FAMILIES.set(family.id, family);
  return family;
}

/**
 * The parts a draft of this create type is offered: the registered parts, then each family's parts for `ctx` (the catalogs
 * the window read: `{ damageTypes, debuffs }`). Each family part is checked as a registered one is. An id is listed once: a
 * registered part replaces a family part of the same id (so a module can override one), and of two family parts with one id
 * the first stays.
 * @param {string} createType `weapon`
 * @param {object} [ctx]
 * @returns {object[]} in registration order
 */
export function workbenchParts(createType, ctx = {}) {
  const parts = [...PARTS.values()].filter((part) => part.createTypes.includes(createType));
  const listed = new Set(parts.map((part) => part.id));
  for (const family of FAMILIES.values()) {
    if (!family.createTypes.includes(createType)) continue;
    for (const def of family.parts(ctx)) {
      const part = checkedPart({ createTypes: family.createTypes, ...def });
      if (listed.has(part.id)) continue;
      listed.add(part.id);
      parts.push(part);
    }
  }
  return parts;
}

/**
 * @param {string} id a shape id
 * @returns {object|null} the registered shape, or null
 */
export function workbenchShape(id) {
  return SHAPES.get(id) ?? null;
}

/**
 * The shapes registered for a create type, in registration order (the "Draw it like" list).
 * @param {string} createType
 * @returns {object[]}
 */
export function workbenchShapes(createType) {
  return [...SHAPES.values()].filter((shape) => shape.createTypes.includes(createType));
}

/**
 * The shape to draw for a draft, among the shapes registered for its create type: the first whose `tags` meet the draft's tags,
 * then the first whose `matches(system)` is true (registration order), then the shape a custom tag of the draft names (the first
 * draft tag whose definition names a registered `workbenchShape` that is registered for this create type), else the kind's
 * fallback drawing. An id that is not registered, or is registered for other create types only, falls through.
 * @param {string[]} tags the draft's `system.tags`
 * @param {{ createType?: string, system?: object, fallback?: object, tagShape?: (tagId: string) => string|undefined }} [options] `fallback` is the kind's
 *   `fallbackShape` (the plain staff by default; it is passed in so this file does not import the kinds); `tagShape` reads a
 *   tag's `workbenchShape` (passed in so this file does not read the world's tags)
 * @returns {object}
 */
export function shapeFor(tags, { createType = 'weapon', system = {}, fallback = PLAIN_SHAPE, tagShape } = {}) {
  const list = Array.isArray(tags) ? tags : [];
  const have = new Set(list);
  const shapes = workbenchShapes(createType);
  const named = () => (typeof tagShape === 'function' ? list.map((tag) => shapes.find((shape) => shape.id === tagShape(tag))).find(Boolean) : undefined);
  return shapes.find((shape) => shape.tags.some((tag) => have.has(tag)))
    ?? shapes.find((shape) => shape.matches?.(system))
    ?? named()
    ?? fallback;
}
