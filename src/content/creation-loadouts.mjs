/**
 * src/content/creation-loadouts.mjs
 * Reader for the Level 1 starter loadout options.
 *
 * - weapon: the 18 system weapons, with registered `weapon` entries merged in (a registered id replaces, a new id is appended).
 * - spell / unarmed / potion / kit: the registered entries of that slot (a kit fills the Step 10 gear lines; its `weapon` may carry a
 *   `baseDamage` dice string, `1d4`, that the starter weapon item rolls in place of its listed weapon's, core p. 115); when no provider registered anything for the slot,
 *   the system example for that slot (each copy marked `baseline: true`).
 *
 * References resolve by id (never by name): a spell, unarmed skill or potion is a copy of the catalog document with that
 * identifier or `_id`, else the entry's embedded `fallback` spec built with `buildPayload`.
 */
import { catalogEntries, findCatalogEntry } from './catalog-lookup.mjs';
import { STARTER_WEAPON_LOADOUTS, STARTER_RANK, STARTER_POTION_COUNT, DEFAULT_STARTER_WEAPON } from '../data/creation-loadouts.mjs';
import { EXAMPLE_CREATION_LOADOUTS } from './specs/examples/creation-loadouts.mjs';
import { buildPayload } from '../data/builders/item-payload.mjs';
import { isHiddenDoc } from './visibility.mjs';
import { isRedacted, isUnresolved } from '../sourcery/redacted.mjs';

export { STARTER_RANK, STARTER_POTION_COUNT };

const clone = (value) => (globalThis.foundry?.utils?.deepClone ? globalThis.foundry.utils.deepClone(value) : structuredClone(value));

/** Registered entries of one slot, in registration order. */
function registeredEntries(slot) {
  return catalogEntries('creationLoadouts').filter(entry => entry?.slot === slot && typeof entry.id === 'string' && entry.id);
}

/**
 * Whether a registered entry can be given. A kit can when it is not redacted or unresolved. A spell, unarmed or potion entry can
 * when it has an embedded `fallback`, or every document it references is in the catalog (a book entry resolves only after an import).
 */
function loadoutResolves(slot, entry) {
  // A book kit is offered once an import filled its words: a redacted or unresolved entry has none.
  if (slot === 'kit' && (isRedacted(entry) || isUnresolved(entry))) return false;
  if (entry.fallback && typeof entry.fallback === 'object') return true;
  if (slot === 'spell') return Boolean(findCatalogEntry('spells', entry.spellIdentifier ?? entry.id));
  if (slot === 'unarmed') return [entry.skillIdentifier, entry.effectIdentifier].every(ref => typeof ref === 'string' && ref && findCatalogEntry('skills', ref));
  if (slot === 'potion') return Boolean(entry.itemRef) && Boolean(findCatalogEntry('items', entry.itemRef));
  return true;
}

/**
 * @param {'weapon'|'spell'|'unarmed'|'potion'|'kit'} slot
 * @returns {object[]} Options for the slot; examples carry `baseline: true`
 */
export function loadoutOptions(slot) {
  const registered = registeredEntries(slot);
  if (slot === 'weapon') {
    const merged = STARTER_WEAPON_LOADOUTS.map(base => registered.find(entry => entry.id === base.id) ?? base);
    const known = new Set(STARTER_WEAPON_LOADOUTS.map(base => base.id));
    return [...merged, ...registered.filter(entry => !known.has(entry.id))];
  }
  const offered = registered.filter(entry => loadoutResolves(slot, entry));
  if (offered.length) return offered;
  return EXAMPLE_CREATION_LOADOUTS.filter(entry => entry.slot === slot).map(entry => ({ ...entry, baseline: true }));
}

/**
 * Exact id within the slot; for `weapon` the ref is lower-cased first (weapon ids are lower-case).
 * @returns {object|null} null when unknown
 */
export function findLoadout(slot, ref) {
  if (typeof ref !== 'string') return null;
  const key = slot === 'weapon' ? ref.trim().toLowerCase() : ref;
  if (!key) return null;
  return loadoutOptions(slot).find(entry => entry.id === key) ?? null;
}

export function defaultLoadout(slot) {
  return loadoutOptions(slot)[0] ?? null;
}

/** Id of the entry `ref` names in the slot, else the creator's default (Longsword for weapons, else the first option), else ''. */
export function resolveLoadoutId(slot, ref) {
  const preferred = slot === 'weapon' ? findLoadout('weapon', DEFAULT_STARTER_WEAPON) : null;
  return findLoadout(slot, ref)?.id ?? preferred?.id ?? defaultLoadout(slot)?.id ?? '';
}

/**
 * The weapon entry for `ref`, else the generic definition (name = ref or "Weapon", 1d6 Str Slashing).
 * @param {string} ref
 * @returns {object}
 */
export function getStarterWeaponDefinition(ref) {
  const found = findLoadout('weapon', ref);
  if (found) {
    const imported = importedWeaponName(found);
    return imported ? { ...found, name: imported } : found;
  }
  return {
    name: ref || 'Weapon',
    toHitStat: 'str',
    damageDice: '1d6',
    damageStat: 'str',
    damageType: 'Slashing',
    effects: 'Standard weapon',
    img: 'icons/svg/sword.svg'
  };
}

/**
 * A weapon's type tags (`weapon.*`, `weaponClass.*`) for the Skill it uses: the starter weapon loadout's own `tags` (system
 * data, so a pack build with no catalog has them too), else the tags of the catalog Skill with that identifier.
 * @param {string} identifier
 * @returns {string[]} empty when neither knows the Skill
 */
export function weaponTagsForSkill(identifier) {
  if (!identifier) return [];
  const loadout = loadoutOptions('weapon').find(entry => entry.skillIdentifier === identifier && Array.isArray(entry.tags));
  const tags = loadout?.tags ?? findCatalogEntry('skills', identifier)?.system?.tags;
  return Array.isArray(tags) ? tags.filter(tag => tag.startsWith('weapon.') || tag.startsWith('weaponClass.')) : [];
}

/**
 * The name an import gave a weapon entry's Skill. A book Skill (a hidden id: no system pack or bundled catalog holds one)
 * is in the catalog only once an import wrote it, found by its `skillIdentifier`, or by the book id a registered `weaponSkill` entry maps it to (an id or an
 * identifier, never a name). The bundled example Skill ("<Weapon> Training") is not a book document, so it never answers;
 * a book Skill still redacted or unresolved has no name of its own.
 * @param {object} entry a `weapon` loadout entry
 * @returns {string} '' when no import supplies a name
 */
export function importedWeaponName(entry) {
  const mapped = registeredEntries('weaponSkill').filter(link => link.skillIdentifier === entry?.skillIdentifier).map(link => link.bookSkillId);
  const refs = [...mapped, entry?.skillIdentifier].filter(ref => typeof ref === 'string' && ref);
  if (!refs.length) return '';
  const book = catalogEntries('skills').find(def => isHiddenDoc(def) && !isRedacted(def) && !isUnresolved(def)
    && refs.some(ref => def._id === ref || def.id === ref || def.system?.identifier === ref));
  return typeof book?.name === 'string' ? book.name.trim() : '';
}

/**
 * The text a loadout option shows. An entry's own `label` wins; a spell entry shows the name of the catalog spell it references;
 * a weapon entry shows the name of the imported book Skill it stands for, else its own name;
 * an unarmed package with an empty label shows the names of the catalog skill and Damage Effect it references (found by
 * identifier or `_id`, never by name; the bundled placeholder names before a Sourcery import, the imported names after);
 * else the entry's `name`.
 * @param {object} entry
 * @returns {string}
 */
export function loadoutLabel(entry) {
  const own = typeof entry?.label === 'string' ? entry.label.trim() : '';
  if (own) return own;
  if (entry?.slot === 'weapon') return importedWeaponName(entry) || entry.name || '';
  if (entry?.slot === 'spell') {
    const spellName = findCatalogEntry('spells', entry.spellIdentifier ?? entry.id)?.name;
    if (spellName) return spellName;
  }
  if (entry?.slot === 'potion') {
    const itemName = findCatalogEntry('items', entry.itemRef)?.name;
    if (itemName) return itemName;
  }
  const names = [entry?.skillIdentifier, entry?.effectIdentifier]
    .map(ref => (typeof ref === 'string' && ref ? findCatalogEntry('skills', ref)?.name : ''))
    .filter(Boolean);
  return names.join(' + ') || entry?.name || '';
}

/** A copy of the catalog document with this identifier or `_id`, ids stripped; null when the catalog lacks it. */
function catalogCopy(kind, ref) {
  const entry = findCatalogEntry(kind, ref);
  if (!entry) return null;
  const copy = clone(entry);
  delete copy._id;
  delete copy.id;
  return copy;
}

/** The entry's embedded fallback built; the system example (`baseline`) is a defined fallback and warns about nothing. */
function builtFallback(type, entry, spec, label, warnings) {
  if (!spec || typeof spec !== 'object') {
    warnings.push(`The catalog has no ${label} and the loadout has no fallback.`);
    return null;
  }
  const built = buildPayload(type, clone(spec), { warnings: [] });
  if (!entry.baseline) warnings.push(`The catalog has no ${label}; its embedded fallback was built.`);
  return built;
}

/**
 * Payload of a starter spell entry (rank left to the caller): the catalog spell, else the entry's fallback.
 * @param {object} entry a `spell` loadout entry
 * @param {string[]} [warnings] receives a message when a catalog document was missing
 * @returns {object|null} null when neither the catalog nor a fallback has it
 */
export function starterSpellPayload(entry, warnings = []) {
  if (!entry) return null;
  const copy = catalogCopy('spells', entry.spellIdentifier ?? entry.id);
  if (copy) return copy;
  return builtFallback('spell', entry, entry.fallback, `spell ${entry.spellIdentifier ?? entry.id}`, warnings);
}

/**
 * Payloads of a starter unarmed package: the skill and its Damage Effect.
 * @param {object} entry an `unarmed` loadout entry
 * @param {string[]} [warnings]
 * @returns {{ skill: object|null, effect: object|null }}
 */
export function starterUnarmedPayloads(entry, warnings = []) {
  const out = { skill: null, effect: null };
  if (!entry) return out;
  for (const [part, ref] of [['skill', entry.skillIdentifier], ['effect', entry.effectIdentifier]]) {
    const copy = catalogCopy('skills', ref);
    if (copy) { out[part] = copy; continue; }
    out[part] = builtFallback('skill', entry, entry.fallback?.[part], `skill ${ref}`, warnings);
  }
  return out;
}

/**
 * Payload of `quantity` starter mana potions: a catalog copy by the entry's `itemRef`, else the entry's fallback. The
 * system example is a defined fallback, so it builds without a warning; a warning means a registered entry could not resolve.
 * @param {number} quantity
 * @param {string[]} [warnings]
 * @returns {object|null} null when no entry resolves
 */
export function starterPotionPayload(quantity, warnings = []) {
  const entry = defaultLoadout('potion');
  if (!entry) { warnings.push('No starter potion is defined.'); return null; }
  const copy = catalogCopy('items', entry.itemRef);
  const payload = copy ? buildPayload('loot', copy, { warnings: [] }) : builtFallback('loot', entry, entry.fallback, entry.name, warnings);
  if (!payload) return null;
  payload.system = { ...(payload.system ?? {}), quantity };
  return payload;
}
