/**
 * src/utils/item-check/rules/container.mjs
 * Containers (12.36, D2): a loot box or a trap never holds items, so a `container.*` tag on one is ignored; and an item
 * whose `containedIn` is its own id is held by nothing. Both are warnings; nothing blocks (Directive 2). The finding
 * group is `containerItem`, not `container`: a group never reads as a tag namespace (registry.mjs).
 */
import { registerItemRule, finding } from '../registry.mjs';
import { CONTAINER_TAG_PREFIX, TRAP_LOOT_TYPE } from '../../../data/tag-vocabulary.mjs';
import { isLootBoxType } from '../../../models/items/loot-model.mjs';

registerItemRule('*', (item) => {
  const out = [];
  const tags = Array.isArray(item?.system?.tags) ? item.system.tags.map(String) : [];
  const lootType = item?.system?.lootType;
  const boxOrTrap = item?.type === 'loot' && (isLootBoxType(lootType) || String(lootType ?? '').trim() === TRAP_LOOT_TYPE);
  if (boxOrTrap && tags.some((tag) => tag.startsWith(CONTAINER_TAG_PREFIX))) out.push(finding('containerItem.not-a-box', 'warning', 'system.tags'));
  const heldBy = String(item?.system?.containedIn ?? '');
  if (heldBy && heldBy === item?.id) out.push(finding('containerItem.self', 'warning', 'system.containedIn'));
  return out;
});
