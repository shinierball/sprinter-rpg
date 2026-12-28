/**
 * src/documents/hub/scenes.mjs
 * Joining a scene to a hub (10.78 D18, 6.5): the hub's `scenes[]` row and the hub's membership tag on the scene, written
 * together and removed together. GM only. A scene carries at most one `neighborhood.*` tag (linking one that is in another
 * neighborhood asks first, Directive 2) and any number of `quest.*` tags. A compendium scene gets the row only.
 */
import { hubKind } from '../../data/hub/kinds.mjs';
import { NEIGHBORHOOD_TAG_PREFIX } from '../../data/tag-vocabulary.mjs';
import { hubTag } from '../../utils/hub/key.mjs';
import { hubLabelOf } from '../../utils/hub/labels.mjs';
import { addListRow, listAt, removeListRow } from '../../utils/hub/rows.mjs';
import { sceneTags, sceneTagsUpdate } from '../../utils/floor/scene-tags.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';

const isGM = () => globalThis.game?.user?.isGM === true;
const t = (key, data) => (data ? globalThis.game.i18n.format(key, data) : globalThis.game.i18n.localize(key));

/** The hub's own tag, from its page. */
const tagOf = (page) => hubTag(hubKind(page?.system?.kind).id, page?.system?.key ?? '');

/** Every document of a Foundry collection, array or Map. */
const listOf = (collection) => (collection ? Array.from(typeof collection.values === 'function' ? collection.values() : collection) : []);

/**
 * The hub's scenes (D18): its `scenes[]` rows in the GM's order, each with the scene its uuid names, then the world's scenes
 * that carry the hub's tag and have no row (`listed: false`, offered with "Add to the list"). A row whose scene lost its tag
 * still counts; a row with a blank uuid is a map to build (no scene, not missing); a dead uuid is `missing`.
 * @param {object} hub a hub page, or its `system`
 * @returns {Promise<Array<{ row: object|null, scene: object|null, listed: boolean, missing: boolean }>>}
 */
export async function hubScenes(hub) {
  const system = hub?.system ?? hub ?? {};
  const tag = hubTag(hubKind(system.kind).id, system.key ?? '');
  const out = [];
  const seen = new Set();
  for (const row of listAt(system, 'scenes')) {
    const uuid = String(row.uuid ?? '').trim();
    let scene = null;
    if (uuid) {
      seen.add(uuid);
      try { scene = (await globalThis.fromUuid(uuid)) ?? null; } catch { scene = null; }
    }
    out.push({ row, scene, listed: true, missing: Boolean(uuid) && !scene });
  }
  for (const scene of listOf(globalThis.game?.scenes)) {
    const uuid = String(scene.uuid ?? `Scene.${scene.id}`);
    if (seen.has(uuid) || !sceneTags(scene).includes(tag)) continue;
    out.push({ row: null, scene, listed: false, missing: false });
  }
  return out;
}

/**
 * Add a scene to the hub: one `scenes[]` row (not twice for one uuid) and, for a world scene, the hub's tag.
 * @param {object} page the hub page
 * @param {object} scene a Scene document
 * @param {{ quarter?: string, stage?: string }} [where] the caller passes the one its kind uses
 * @returns {Promise<boolean>} false when nothing was written (not a GM, or the GM cancelled)
 */
export async function linkScene(page, scene, { quarter = '', stage = '' } = {}) {
  if (!isGM() || !page || !scene) return false;
  const kind = hubKind(page.system?.kind);
  const tag = tagOf(page);
  const own = !scene.pack;
  let tags = own ? sceneTags(scene) : [];
  if (own && kind.place) {
    const elsewhere = tags.filter((id) => id.startsWith(NEIGHBORHOOD_TAG_PREFIX) && id !== tag);
    if (elsewhere.length) {
      const name = elsewhere.map((id) => hubLabelOf(id) || id).join(', ');
      const yes = await globalThis.foundry.applications.api.DialogV2.confirm({
        window: { title: t('COG.Hub.Edit.MoveSceneTitle') },
        content: `<p>${escapeAttr(t('COG.Hub.Edit.MoveScene', { name }))}</p>`,
        rejectClose: false
      });
      if (!yes) return false;
      tags = tags.filter((id) => !elsewhere.includes(id));
    }
  }
  const uuid = String(scene.uuid ?? '');
  const listed = listAt(page.system, 'scenes').some((r) => r.uuid && r.uuid === uuid);
  if (!listed) {
    const edit = addListRow(page.system, 'scenes', { uuid, name: String(scene.name ?? ''), [kind.ref]: kind.ref === 'quarter' ? quarter : stage });
    if (edit) await page.update({ [`system.${edit.key}`]: edit.value });
  }
  const before = own ? sceneTags(scene) : [];
  const after = tags.includes(tag) ? tags : [...tags, tag];
  if (own && (after.length !== before.length || after.some((id) => !before.includes(id)))) await scene.update(sceneTagsUpdate(after));
  return true;
}

/**
 * Remove a scene row and, from the scene, this hub's tag only (`scene.safe_room` and other hubs' tags stay).
 * @param {object} page the hub page
 * @param {string} rowId a `scenes[]` row id
 * @returns {Promise<boolean>} true when a row was removed
 */
export async function unlinkScene(page, rowId) {
  if (!isGM() || !page) return false;
  const row = listAt(page.system, 'scenes').find((r) => r.id === rowId);
  const edit = row && removeListRow(page.system, 'scenes', rowId);
  if (!edit) return false;
  await page.update({ [`system.${edit.key}`]: edit.value });
  if (row.uuid) {
    let scene;
    try { scene = await globalThis.fromUuid(row.uuid); } catch { scene = null; }
    const tag = tagOf(page);
    if (scene && !scene.pack && sceneTags(scene).includes(tag)) await scene.update(sceneTagsUpdate(sceneTags(scene).filter((id) => id !== tag)));
  }
  return true;
}
