/**
 * src/sheets/journal/hub/actions.mjs
 * The hub edit sheet's writes (10.78b1). Every function takes the sheet and, for a button, its `data-*` attributes; each
 * writes one top-level array (or one list) of the page through `src/utils/hub/rows.mjs`, so the other rows keep their ids.
 * Row inputs are unnamed (`data-hub-field`, `data-list`, `data-row`): `setRowField` is their change handler. Only the
 * sheet's plain scalar inputs carry a `name`, so a form submit never touches a list or the pair the kind does not use.
 */
import { COGBuffDebuffManager } from '../../../apps/buff-manager.mjs';
import { COGTagManager } from '../../../apps/tag-manager.mjs';
import { unlinkScene } from '../../../documents/hub/scenes.mjs';
import { addListRow, moveListRow, removeListRow, setListRowField } from '../../../utils/hub/rows.mjs';
import { finiteOrNull } from '../../../utils/first-scalar.mjs';
import { runKeyed } from '../../../utils/keyed-queue.mjs';

const QUERY_BUCKETS = Object.freeze(['all', 'any', 'none']);

/** The page's stored `system` as plain data. */
const systemOf = (page) => page?.system?.toObject?.() ?? page?.system ?? {};

/** Run one page write at a time: each rewrites a whole list, so it must start from what the one before it stored. */
export const queued = (page, job) => runKeyed(`hub-page:${page?.uuid ?? page?.id}`, job);

/** Write the edit `{ key, value }` of `rows.mjs` that `makeEdit(system)` returns; false when it is null. */
const write = (page, makeEdit) => queued(page, async () => {
  const edit = makeEdit(systemOf(page));
  if (!edit) return false;
  await page.update({ [`system.${edit.key}`]: edit.value });
  return true;
});

export const addRow = (page, list) => write(page, (system) => addListRow(system, list));
export const removeRow = (page, list, rowId) => write(page, (system) => removeListRow(system, list, rowId));
export const moveRow = (page, list, rowId, direction) => write(page, (system) => moveListRow(system, list, rowId, direction));
/** Blank a row's document link (the row stays; a dropped document links it again). */
export const clearLink = (page, list, rowId) => write(page, (system) => setListRowField(system, list, rowId, 'uuid', ''));
export const unlinkRow = (page, rowId) => queued(page, () => unlinkScene(page, rowId));

/**
 * A row input's change: a checkbox writes its state, `data-type="number"` a number or null, anything else its text.
 * @param {object} page
 * A rich-text field (`data-hub-html`) is a wrapper around a `<prose-mirror>`: its text is the editor's value.
 * @param {HTMLElement} el an element with `data-hub-field`, `data-list` and `data-row`
 */
export function setRowField(page, el) {
  const { hubField: field, list, row, type } = el.dataset;
  let value;
  if (el.dataset.hubHtml !== undefined) value = el.querySelector('prose-mirror')?.value ?? '';
  else if (el.type === 'checkbox') value = el.checked;
  else if (type === 'number') value = finiteOrNull(el.value);
  else value = el.value;
  return write(page, (system) => setListRowField(system, list, row, field, value));
}

/** Open the buff library in pick mode; the picked buff's identifier becomes this NPC row's `boon.buff`. */
export function chooseBoon(page, list, rowId) {
  return COGBuffDebuffManager.open({
    onPick: async (data) => {
      const identifier = String(data?.system?.identifier ?? '').trim();
      if (identifier) await write(page, (system) => setListRowField(system, list, rowId, 'boon.buff', identifier));
    }
  });
}

export const clearBoon = (page, list, rowId) => write(page, (system) => setListRowField(system, list, rowId, 'boon.buff', ''));

/** Add a tag id to one bucket of the mob query. */
export function addQueryTag(page, bucket, tagId) {
  return queued(page, async () => {
    const id = String(tagId ?? '').trim();
    const current = systemOf(page).mobs?.query?.[bucket];
    if (!id || !QUERY_BUCKETS.includes(bucket) || (Array.isArray(current) && current.includes(id))) return false;
    await page.update({ [`system.mobs.query.${bucket}`]: [...(Array.isArray(current) ? current : []), id] });
    return true;
  });
}

export function removeQueryTag(page, bucket, tagId) {
  return queued(page, async () => {
    const current = systemOf(page).mobs?.query?.[bucket];
    if (!QUERY_BUCKETS.includes(bucket) || !Array.isArray(current) || !current.includes(tagId)) return false;
    await page.update({ [`system.mobs.query.${bucket}`]: current.filter((id) => id !== tagId) });
    return true;
  });
}

/** Add a tag id to the hub's `vocabulary` (lower-cased, once). */
export function addVocabulary(page, text) {
  return queued(page, async () => {
    const id = String(text ?? '').trim().toLowerCase();
    const current = Array.isArray(systemOf(page).vocabulary) ? systemOf(page).vocabulary : [];
    if (!id || current.includes(id)) return false;
    await page.update({ 'system.vocabulary': [...current, id] });
    return true;
  });
}

export function removeVocabulary(page, tagId) {
  return queued(page, async () => {
    const current = Array.isArray(systemOf(page).vocabulary) ? systemOf(page).vocabulary : [];
    if (!current.includes(tagId)) return false;
    await page.update({ 'system.vocabulary': current.filter((id) => id !== tagId) });
    return true;
  });
}

/** Open the Tag Manager on a tag the hub names but this world does not define. */
export const defineTag = (tagId) => COGTagManager.open({ selectedTagId: tagId });
