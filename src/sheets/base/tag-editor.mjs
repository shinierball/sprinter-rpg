/**
 * The tag pill editor shared by item and actor sheets: the read model for `templates/shared/tag-pills.hbs` and the
 * add / remove writes behind its `addTag` and `removeTag` actions. The document is whatever owns `system.tags`; an
 * actor sheet passes a `verdict` (see `actor-tag-permissions.mjs`) that refuses an edit the user may not make.
 */
import { getCustomTags, getTagDefinition, isDescriptiveTag, TAG_MAP } from '../../data/tag-definitions.mjs';

/**
 * A typed tag id in the case its registry entry has (`skillgroup.combat` is `skillGroup.combat`); an id nobody registered
 * stays as typed. The entry lower-cases what it is given, but several registered ids are camel-cased and a lower-cased copy is
 * a different, unregistered tag.
 */
function registeredTagCase(lowered) {
  if (!lowered) return lowered;
  for (const id of TAG_MAP.keys()) if (id.toLowerCase() === lowered) return id;
  return getCustomTags().find((t) => typeof t?.id === 'string' && t.id.toLowerCase() === lowered)?.id ?? lowered;
}

/** @typedef {(tagId: string) => { ok: boolean, reason?: string }} TagVerdict */

/** One pill: id, label, namespace and the descriptive flag, as the partial renders it. */
function describeTag(id, fallbackNamespace = 'custom') {
  const def = getTagDefinition(id);
  return { id, label: def?.label || id, namespace: def?.namespace || fallbackNamespace, descriptive: isDescriptiveTag(id) };
}

/**
 * The partial's context: removable explicit pills, a read-only derived list and the add row.
 * @param {{ explicit: string[], derived: string[], removable?: (id: string) => boolean, canAdd?: boolean, addPlaceholder?: string }} spec addPlaceholder is an i18n key
 */
export function buildTagPills({ explicit, derived, removable = () => true, canAdd = true, addPlaceholder = '' }) {
  return {
    explicitTags: explicit.map((id) => ({ ...describeTag(id, 'custom'), removable: removable(id) })),
    derivedTags: derived.map((id) => describeTag(id, 'derived')),
    canAdd,
    addPlaceholder
  };
}

/** Warn the user that an edit was refused (a permission, never a rule break). */
function refuse(tagId, reason) {
  const key = reason === 'derived' ? 'COG.Tags.ActorEditDerived' : 'COG.Tags.ActorEditRefused';
  globalThis.ui?.notifications?.warn(globalThis.game?.i18n?.format?.(key, { tag: tagId }) ?? key);
}

/**
 * Add a tag (lower-cased) to the document's explicit tags.
 * @param {object} doc owns `system.tags`
 * @param {string} text the tag id as typed or picked
 * @param {{ verdict?: TagVerdict }} [opts]
 * @returns {Promise<boolean>} true when the document changed
 */
export async function addTagToDocument(doc, text, { verdict } = {}) {
  const value = registeredTagCase(String(text ?? '').trim().toLowerCase());
  if (!value) return false;
  const check = verdict?.(value);
  if (check && !check.ok) { refuse(value, check.reason); return false; }
  const tags = Array.isArray(doc.system?.tags) ? [...doc.system.tags] : [];
  if (tags.includes(value)) return false;
  tags.push(value);
  await doc.update({ 'system.tags': tags });
  return true;
}

/**
 * Add the text of a tag input to the document's explicit tags (lower-cased) and clear the input.
 * @param {object} doc owns `system.tags`
 * @param {HTMLInputElement|null} input
 * @param {{ verdict?: TagVerdict }} [opts]
 * @returns {Promise<boolean>} true when the document changed
 */
export async function addTagFromInput(doc, input, { verdict } = {}) {
  const added = await addTagToDocument(doc, input?.value, { verdict });
  if (added) input.value = '';
  return added;
}

/**
 * Remove one explicit tag from the document.
 * @returns {Promise<boolean>} true when the document changed
 */
export async function removeTagFromDocument(doc, tagId, { verdict } = {}) {
  const check = verdict?.(tagId);
  if (check && !check.ok) { refuse(tagId, check.reason); return false; }
  const tags = Array.isArray(doc.system?.tags) ? doc.system.tags : [];
  if (!tags.includes(tagId)) return false;
  await doc.update({ 'system.tags': tags.filter((t) => t !== tagId) });
  return true;
}
