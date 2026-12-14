import { SYSTEM_ID } from '../constants.mjs';
import { COG_TAGS } from './tag-catalog.mjs';
import { DEITY_TAG_FAMILIES, FACTION_TAG_PREFIX, MARK_EXTINCTION_PREFIX, TAG_NAMESPACES, parseGearSetTag, parseHubTag, splitRoleTag } from './tag-vocabulary.mjs';
import { firstScalar } from '../utils/first-scalar.mjs';
import { hubLabelOf } from '../utils/hub/labels.mjs';

/** World setting: the tags the GM added. */
export const CUSTOM_TAGS_SETTING = 'customTags';

/**
 * Tag definitions: the lookup from a stable tag id to its definition, over the built-in catalog (`tag-catalog.mjs`),
 * the world's custom tags, and the identity, condition and role-prefixed tags the engine derives at runtime.
 * All mechanics, grants, proficiencies, and choices query against exact tag IDs. No regex or substring guessing is
 * permitted (CONTRIBUTING §2). Imports only the catalog and the vocabulary, so it loads with no Foundry harness;
 * the tags a live document carries are collected in `documents/active-tags.mjs`.
 */

let identityNameResolver = null;

/**
 * Register how an identity or condition tag finds the name of the document it points at. This module cannot import
 * the content layer (the registry imports it), so the system init registers `resolveIdentityName`. A resolver that
 * returns nothing leaves the humanised slug as the label.
 * @param {((type: string, ref: string) => string|null|undefined)|null} fn `type` is an item type, or 'condition' for a condition tag
 */
export function setIdentityNameResolver(fn) {
  identityNameResolver = typeof fn === 'function' ? fn : null;
}

/** The catalog name of the document a tag slug refers to, else the humanised slug (a homebrew `id.skill.my-thing` reads "My Thing"). */
function slugLabel(type, slug) {
  let name = '';
  try { name = identityNameResolver?.(type, slug) ?? ''; } catch { /* a failing resolver falls back to the slug */ }
  return typeof name === 'string' && name.trim() ? name.trim() : slug.replace(/[-_]/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

const ROLE_LABELS = Object.freeze({ self: 'Self', attacker: 'Attacker', subject: 'Other party' });

/** Fast lookup map of registered tags */
export const TAG_MAP = new Map(COG_TAGS.map(t => [t.id, t]));

const definitionListeners = new Set();

/** Subscribe to tag definition changes (a registered, custom or removed tag). `tag-behaviour.mjs` rebuilds its index. */
export function onTagDefinitionsChanged(fn) {
  if (typeof fn === 'function') definitionListeners.add(fn);
}

/** Tell subscribers a definition changed. */
export function notifyTagDefinitionsChanged() {
  for (const fn of definitionListeners) {
    try { fn(); } catch (e) { console.warn('Sprinter RPG | tag definition listener failed', e); }
  }
}

/** True when a definition carries behaviour (a non-empty `rows` array or a flag): such a tag is never descriptive (E4.0 §3.3). */
export function definitionHasBehaviour(def) {
  if (!def || typeof def !== 'object') return false;
  const rows = def.rows;
  const hasRows = rows && typeof rows === 'object' && !Array.isArray(rows)
    && Object.values(rows).some((list) => Array.isArray(list) && list.length > 0);
  return Boolean(hasRows) || (Array.isArray(def.flags) && def.flags.length > 0);
}

/**
 * Retrieve custom tags configured in Foundry world setting or global memory.
 * @returns {Array<object>}
 */
export function getCustomTags() {
  if (typeof game !== 'undefined' && game?.settings?.get) {
    try {
      const saved = game.settings.get(SYSTEM_ID, CUSTOM_TAGS_SETTING);
      if (Array.isArray(saved)) return saved;
    } catch {
      // Setting not registered yet, proceed to in-memory fallback
    }
  }
  return globalThis._sprinterRpgCustomTags || [];
}

/**
 * Register a custom tag in the world setting and in-memory cache. A definition may carry `workbenchShape`, the id of the
 * Workbench drawing its items are drawn with (an optional key: a stored definition without it is drawn by the kind's fallback).
 * A registered shape's `id` is stored here, so renaming one needs a migration of `customTags` (see `registry.mjs`).
 * @param {object} tagDef
 */
export async function registerCustomTag(tagDef) {
  if (!tagDef || !tagDef.id) throw new Error('Tag definition must have an id');
  const id = tagDef.id.trim();
  const label = tagDef.label?.trim() || id;
  const namespace = tagDef.namespace?.trim() || (id.includes('.') ? id.split('.')[0] : 'custom');

  const customTags = getCustomTags().filter(t => t.id !== id);
  const newTag = {
    id, label, namespace,
    description: tagDef.description || '',
    references: tagDef.references || null,
    descriptive: tagDef.descriptive === true,
    ...(tagDef.qualifiesName === true ? { qualifiesName: true } : {}),
    ...(typeof tagDef.workbenchShape === 'string' && tagDef.workbenchShape.trim() ? { workbenchShape: tagDef.workbenchShape.trim() } : {}),
    ...(tagDef.rows ? { rows: tagDef.rows } : {}),
    ...(Array.isArray(tagDef.flags) ? { flags: tagDef.flags } : {})
  };
  customTags.push(newTag);

  globalThis._sprinterRpgCustomTags = customTags;
  notifyTagDefinitionsChanged();

  if (typeof game !== 'undefined' && game?.settings?.set) {
    if (globalThis.game?.user && globalThis.game.user.isGM === false) return newTag;
    try {
      await game.settings.set(SYSTEM_ID, CUSTOM_TAGS_SETTING, customTags);
    } catch (e) {
      console.warn('Sprinter RPG | Could not save custom tag to settings', e);
    }
  }
  return newTag;
}

/** True when the tag is descriptive. A descriptive tag carries no rows or flags and the system applies nothing for it; a requirement or query may still match it like any tag. */
export function isDescriptiveTag(tagId) {
  return getTagDefinition(tagId)?.descriptive === true;
}

/**
 * Retrieve a tag definition by its stable ID.
 * Checks core tags, custom tags, and auto-generated identity tags.
 * @param {string} tagId
 * @returns {object|null}
 */
export function getTagDefinition(tagId) {
  if (!tagId || typeof tagId !== 'string') return null;
  const normalizedId = tagId.trim();

  // 1. Core tag lookup
  if (TAG_MAP.has(normalizedId)) {
    const core = TAG_MAP.get(normalizedId);
    return {
      category: core.category || core.namespace,
      ...core,
      descriptive: core.descriptive === true && !definitionHasBehaviour(core),
      engine: core.engine === true
    };
  }

  // 2. Custom tag lookup
  const custom = getCustomTags().find(t => t.id === normalizedId);
  if (custom) {
    return {
      category: custom.category || custom.namespace,
      ...custom,
      descriptive: custom.descriptive === true && !definitionHasBehaviour(custom)
    };
  }

  // 3. Identity tag auto-descriptor (e.g. id.skill.aiming)
  if (normalizedId.startsWith('id.')) {
    const parts = normalizedId.split('.');
    const slug = parts.slice(2).join('.');
    return {
      id: normalizedId,
      label: slugLabel(parts[1], slug),
      namespace: 'id',
      descriptive: false,
      category: parts[1] || 'identity',
      description: `Identity tag for ${slug}`
    };
  }

  // 4. Condition tag auto-descriptor for dynamic user-created debuffs/conditions (e.g. condition.queasy, condition.hex)
  if (normalizedId.startsWith('condition.')) {
    const slug = normalizedId.slice('condition.'.length);
    return {
      id: normalizedId,
      label: slugLabel('condition', slug),
      namespace: 'condition',
      descriptive: false,
      category: 'condition',
      description: `Condition tag for ${slug}`
    };
  }

  // 4b. Per-god tag (worships.<id>, blessed.<id>, access.temple.<id>): one per deity, so never registered ahead of the deity.
  const family = DEITY_TAG_FAMILIES.find((f) => normalizedId.startsWith(f.prefix) && normalizedId.length > f.prefix.length);
  if (family) {
    const slug = normalizedId.slice(family.prefix.length);
    return {
      id: normalizedId,
      label: `${family.label} ${slugLabel('deity', slug)}`,
      namespace: family.namespace,
      descriptive: false,
      category: family.namespace,
      description: `${family.label} the deity with identifier ${slug}`
    };
  }

  // 4c. A group mark (`mark.extinction.<group>`, its suffix a `creature.*` suffix) and a faction (`faction.<id>`): open families, so never registered one by one.
  if (normalizedId.startsWith(MARK_EXTINCTION_PREFIX) && normalizedId.length > MARK_EXTINCTION_PREFIX.length) {
    const slug = normalizedId.slice(MARK_EXTINCTION_PREFIX.length);
    const group = getTagDefinition(`creature.${slug}`);
    return {
      id: normalizedId,
      label: `Extinction: ${group?.label ?? slugLabel('mark', slug)}`,
      namespace: 'mark',
      descriptive: true,
      category: 'mark',
      description: 'A sigil recording a group\'s extinction. The book gives it no effect.'
    };
  }
  if (normalizedId.startsWith(FACTION_TAG_PREFIX) && normalizedId.length > FACTION_TAG_PREFIX.length) {
    const slug = normalizedId.slice(FACTION_TAG_PREFIX.length);
    return {
      id: normalizedId,
      label: slugLabel('faction', slug),
      namespace: 'faction',
      descriptive: true,
      category: 'faction',
      description: 'A group that is not a Race, such as an empire. Descriptive.'
    };
  }

  // 4c2. A neighborhood or quest membership tag (`neighborhood.<key>`, `quest.<key>`): an open family (10.78 D3).
  const hubTag = parseHubTag(normalizedId);
  if (hubTag) {
    return {
      id: normalizedId,
      label: hubLabelOf(normalizedId) || slugLabel(hubTag.kind, hubTag.key),
      namespace: hubTag.kind,
      descriptive: true,
      category: hubTag.kind,
      description: TAG_NAMESPACES[hubTag.kind].description
    };
  }

  // 4d. A gear set (`set.<id>`, written on a piece) and its derived tier (`set.<id>.pieces_<n>`): open families.
  const gearSet = parseGearSetTag(normalizedId);
  if (gearSet && !splitRoleTag(normalizedId)) {
    const setLabel = slugLabel('gearSet', gearSet.id);
    return {
      id: normalizedId,
      label: gearSet.pieces === null ? setLabel : `With ${gearSet.pieces} pieces of ${setLabel}`,
      namespace: 'set',
      descriptive: false,
      category: 'set',
      description: gearSet.pieces === null
        ? `A piece of the gear set ${gearSet.id}`
        : `The wearer has ${gearSet.pieces} or more pieces of the gear set ${gearSet.id} equipped (derived)`
    };
  }

  // 5. Role-prefixed tag (attacker.creature.dog, subject.creature.troll): valid when the wrapped tag is. Never
  //    registered one by one; the engine builds these from each party's own tags at runtime.
  const wrapped = splitRoleTag(normalizedId);
  if (wrapped && !splitRoleTag(wrapped.tag)) {
    const inner = getTagDefinition(wrapped.tag);
    if (inner) {
      return {
        id: normalizedId,
        label: `${ROLE_LABELS[wrapped.role] ?? wrapped.role}: ${inner.label}`,
        namespace: wrapped.role,
        descriptive: false,
        category: wrapped.role,
        description: `${inner.label}, on the ${wrapped.role}`
      };
    }
  }

  return null;
}

/**
 * Check whether a given tag ID is valid.
 * @param {string} tagId
 * @returns {boolean}
 */
export function isValidTag(tagId) {
  return getTagDefinition(tagId) !== null;
}

const warnedAreaShapes = new Set();

/**
 * Bare shape id and geometry block for raw `system.area.shape` data. The shape list is the `shape.<id>` tag definitions
 * that carry an `area` block, so a module adds a shape with one registerTag call. Sanitised per CONTRIBUTING §4
 * (array, comma list, `shape.` prefix, case); an unknown or geometry-less id falls back to `burst` with one warning per id.
 * @param {*} raw
 * @returns {{ id: string, def: { anchor: string, size: string, region: string, defaults: object } }}
 */
export function resolveAreaShape(raw) {
  let val = firstScalar(raw);
  let id = String(val).trim().toLowerCase();
  if (id.startsWith('shape.')) id = id.slice('shape.'.length);
  if (!id) id = 'burst';
  let def = getTagDefinition(`shape.${id}`)?.area;
  if (!def) {
    if (!warnedAreaShapes.has(id)) {
      warnedAreaShapes.add(id);
      console.warn(`Sprinter RPG | Area shape "${id}" has no geometry; using burst.`);
    }
    id = 'burst';
    def = getTagDefinition('shape.burst').area;
  }
  return { id, def };
}

/** The core shape that covers everyone within its radius of the caster (core p. 84: a Burst is centred on the caster's own space). */
const AROUND_CASTER_BURST = 'burst';

/**
 * True for the core Burst shape while it is anchored on the caster: it reads "around you", as against a Cone or Line that points
 * away from the caster or a Blast placed at a point. A module's own shape keeps its own label.
 * @param {string} id the shape id (`resolveAreaShape(...).id`)
 * @param {{ anchor?: string, size?: string }} def the shape's `area` block (`resolveAreaShape(...).def`)
 */
export function isAroundCasterBurst(id, def) {
  return id === AROUND_CASTER_BURST && def?.anchor !== 'point' && def?.size !== 'length';
}
