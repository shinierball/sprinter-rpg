/**
 * src/sheets/journal/hub/drops.mjs
 * What a dropped document does on the hub edit sheet (10.78 6.10): an Actor on Mobs, People or Boss adds `{ uuid }` to that
 * list, an Item on Items adds a row with role `found`, an Item on Traps adds `{ uuid }` (a non-trap is warned and still added), a Scene on Scenes goes through `linkScene`. Nothing is refused
 * (Directive 2): an actor that carries no boss tier tag is added to Boss with a warning line.
 */
import { bossTierFromTags } from '../../../data/mob-creation-rules.mjs';
import { linkScene } from '../../../documents/hub/scenes.mjs';
import { hubKind } from '../../../data/hub/kinds.mjs';
import { isTrapItem } from '../../../documents/obstacle/obstacle-place.mjs';
import { addListRow } from '../../../utils/hub/rows.mjs';

/** The list an Actor dropped on a tab joins. */
const ACTOR_LISTS = Object.freeze({ mobs: 'mobs.rows', people: 'npcs', boss: 'bosses' });

const t = (key, data) => (data ? globalThis.game.i18n.format(key, data) : globalThis.game.i18n.localize(key));

/**
 * @param {object} page the hub page
 * @param {string} tab the tab the drop landed on
 * @param {object} doc the dropped document (`documentName` Actor, Item or Scene)
 * @param {{ quarter?: string, stage?: string }} [where] the division the caller picked, if any
 * @returns {Promise<boolean>} true when the page or the scene changed
 */
export async function dropOnHub(page, tab, doc, where = {}) {
  if (!page || !doc) return false;
  const kind = hubKind(page.system?.kind);
  if (doc.documentName === 'Actor' && Object.hasOwn(ACTOR_LISTS, tab)) {
    if (tab === 'boss' && bossTierFromTags(doc.system?.tags) === 'none') {
      globalThis.ui?.notifications?.warn(t('COG.Hub.Edit.NotABoss', { name: doc.name }));
    }
    const edit = addListRow(page.system, ACTOR_LISTS[tab], { uuid: String(doc.uuid ?? '') });
    if (!edit) return false;
    await page.update({ [`system.${edit.key}`]: edit.value });
    return true;
  }
  if (doc.documentName === 'Item' && tab === 'items') {
    const edit = addListRow(page.system, 'items', { uuid: String(doc.uuid ?? ''), role: 'found' });
    if (!edit) return false;
    await page.update({ [`system.${edit.key}`]: edit.value });
    return true;
  }
  if (doc.documentName === 'Item' && tab === 'traps') {
    if (!isTrapItem(doc)) globalThis.ui?.notifications?.warn(t('COG.Hub.Edit.NotATrap', { name: doc.name }));
    const edit = addListRow(page.system, 'traps', { uuid: String(doc.uuid ?? '') });
    if (!edit) return false;
    await page.update({ [`system.${edit.key}`]: edit.value });
    return true;
  }
  if (doc.documentName === 'Scene' && tab === 'scenes') return linkScene(page, doc, { [kind.ref]: where[kind.ref] ?? '' });
  return false;
}
