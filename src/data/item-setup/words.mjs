/**
 * src/data/item-setup/words.mjs
 * The item setup picker's words: the one place a kind's name, a kind's hint and a group's heading are read from the
 * catalogue. Every window that prints one calls these; none builds the lang key itself. Pure but for `game.i18n`.
 */
import { localiseKey, itemTypeLabel } from '../../utils/lang-text.mjs';

const has = (key) => Boolean(globalThis.game?.i18n?.has?.(key));

/** A kind's name: `COG.ItemSetup.Kind.<id>.Label` when the catalogue has it, else the Item type's name (`itemTypeLabel`). */
export function setupKindLabel(id) {
  const key = `COG.ItemSetup.Kind.${id}.Label`;
  return has(key) ? localiseKey(key) : itemTypeLabel(id);
}

/** A kind's hint: `COG.ItemSetup.Kind.<id>.Hint` when the catalogue has it, else `COG.ItemSetup.OtherKind.Hint`. */
export function setupKindHint(id) {
  const key = `COG.ItemSetup.Kind.${id}.Hint`;
  return localiseKey(has(key) ? key : 'COG.ItemSetup.OtherKind.Hint');
}

/** A group's heading: `COG.ItemSetup.Group.<id>`. */
export function setupGroupLabel(id) {
  return localiseKey(`COG.ItemSetup.Group.${id}`);
}
