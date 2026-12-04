/**
 * Loot box kinds: what a box is beside its tier. A kind is a tag `lootbox.<slug>` whose label is the kind word, so a world
 * adds one in the Tag Manager (namespace "Loot Box Kind") and a module with `registerTag`; the rows and boxes store the tag
 * id. Nothing here reads a kind's text: the label only names the box, and the id keeps kinds from stacking.
 */
import { firstScalar } from '../utils/first-scalar.mjs';
import { COG_TAGS } from './tag-catalog.mjs';
import { getCustomTags, getTagDefinition } from './tag-definitions.mjs';

/** The tag namespace of box kinds. */
export const LOOT_BOX_KIND_NAMESPACE = 'lootbox';

const KIND_PREFIX = `${LOOT_BOX_KIND_NAMESPACE}.`;

/**
 * A stored kind: the first scalar, trimmed, when it is `lootbox.<slug>`; anything else reads as no kind. An id no tag
 * registers is kept (never lose content).
 * @param {*} raw
 * @returns {string}
 */
export function cleanLootBoxKind(raw) {
  const id = String(firstScalar(raw, '') ?? '').trim();
  return id.startsWith(KIND_PREFIX) && id.length > KIND_PREFIX.length ? id : '';
}

/** The registered label of a kind, '' when the kind is empty or its tag is not registered (an opaque id is never printed). */
export function lootBoxKindLabel(kind) {
  const id = cleanLootBoxKind(kind);
  if (!id) return '';
  return String(getTagDefinition(id)?.label ?? '').trim();
}

/**
 * The Kind select: "None", then every registered kind by label; a selected id no tag registers stays as an extra option.
 * @param {*} selected the stored kind
 * @param {string} noneLabel the text of the blank option
 * @returns {Array<{ value: string, label: string, selected: boolean }>}
 */
export function lootBoxKindOptions(selected, noneLabel = 'None') {
  const current = cleanLootBoxKind(selected);
  const seen = new Set();
  const kinds = [];
  for (const tag of [...COG_TAGS, ...getCustomTags()]) {
    const id = typeof tag?.id === 'string' ? tag.id : '';
    if (!id.startsWith(KIND_PREFIX) || id.length === KIND_PREFIX.length || seen.has(id)) continue;
    seen.add(id);
    kinds.push({ value: id, label: String(getTagDefinition(id)?.label || id) });
  }
  kinds.sort((a, b) => a.label.localeCompare(b.label));
  if (current && !seen.has(current)) kinds.push({ value: current, label: current });
  return [{ value: '', label: noneLabel }, ...kinds].map((o) => ({ ...o, selected: o.value === current }));
}
