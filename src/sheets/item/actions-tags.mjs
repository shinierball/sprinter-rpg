/**
 * Tag actions: explicit tags, rank-gated tags and the tag-query editors (a technique's `appliesToQuery`,
 * the `condition` of a modifier row). Every handler runs with `this` = the item sheet.
 */
import { COGTagManager } from '../../apps/tag-manager.mjs';
import { openGearSetsWindow } from '../../utils/ui/gear-sets-opener.mjs';
import { roleTag } from '../../data/tag-vocabulary.mjs';
import { getTagDefinition, registerCustomTag } from '../../data/tag-definitions.mjs';
import { tagIdFromLabel } from '../../utils/tag/tag-id.mjs';
import { isNonEmptyTagQuery, normalizeTagList } from '../../utils/tag/tag-query.mjs';
import { composeQueryTag } from './context-query.mjs';
import { queryBucketsAt } from './util.mjs';
import { addTagFromInput, addTagToDocument, removeTagFromDocument } from '../base/tag-editor.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { langText } from '../../utils/lang-text.mjs';

/**
 * Pressing Enter in the new-tag input adds its text as a tag instead of submitting the form.
 * @param {HTMLElement} root The tags part's element.
 * @param {() => Document} getHost The document the tag is added to.
 * @param {() => boolean} isEditable
 */
export function bindTagEntry(root, getHost, isEditable) {
  root.querySelector('[data-tag-entry] input')?.addEventListener('keydown', async (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (!isEditable()) return;
    await addTagFromInput(getHost(), event.currentTarget ?? event.target);
  });
}

/** The stored bucket (a copy) at a query path, or null when the path or bucket is not an editable query. */
function readBucket(item, path, bucket) {
  if (!queryBucketsAt(item, path)?.includes(bucket)) return null;
  const query = foundry.utils.getProperty(item, path);
  return Array.isArray(query?.[bucket]) ? [...query[bucket]] : [];
}

/**
 * Write buckets of one query (`{ all: ids, none: ids }`). A query inside a row array is written by cloning the top-level
 * array the path passes through, setting the buckets in the clone and writing the whole array back (a null query becomes
 * `{}` first); any other query writes its own path.
 */
async function writeBuckets(item, path, buckets) {
  const segments = path.split('.');
  let field = { fields: item.system.constructor.schema.fields };
  let arrayDepth = -1;
  for (let i = 1; i < segments.length && arrayDepth < 0; i++) {
    field = field?.fields?.[segments[i]];
    if (field?.element) arrayDepth = i;
  }
  if (arrayDepth < 0) {
    // An optional query (an activation window's) is null until first edited: write it whole
    if (foundry.utils.getProperty(item, path) == null) return item.update({ [path]: buckets });
    return item.update(Object.fromEntries(Object.entries(buckets).map(([bucket, ids]) => [`${path}.${bucket}`, ids])));
  }
  const arrayPath = segments.slice(0, arrayDepth + 1).join('.');
  const rest = segments.slice(arrayDepth + 1).join('.');
  const rows = foundry.utils.deepClone(foundry.utils.getProperty(item, arrayPath) ?? []);
  if (foundry.utils.getProperty(rows, segments[arrayDepth + 1]) === undefined) return null;
  // An optional query (a grant row's) is null until first edited: start it as an empty object.
  if (foundry.utils.getProperty(rows, rest) == null) foundry.utils.setProperty(rows, rest, {});
  for (const [bucket, ids] of Object.entries(buckets)) foundry.utils.setProperty(rows, `${rest}.${bucket}`, ids);
  // A nullable query whose last tag went is written back as null (it names nothing), never as an empty object.
  let target = field?.element;
  for (const key of segments.slice(arrayDepth + 2)) target = target?.fields?.[key];
  if (target?.nullable && !isNonEmptyTagQuery(foundry.utils.getProperty(rows, rest))) foundry.utils.setProperty(rows, rest, null);
  return item.update({ [arrayPath]: rows });
}

const writeBucket = (item, path, bucket, ids) => writeBuckets(item, path, { [bucket]: ids });

/**
 * Replace the `all` and `none` buckets of the query at `path` in one update (the tier select writes both at once).
 * @param {COGItem} item
 * @param {string} path e.g. `system.grants.2.condition`
 * @param {{ all?: string[], none?: string[] }} buckets
 * @returns {Promise<boolean>} true when the item was updated
 */
export async function setQueryBuckets(item, path, buckets) {
  const editable = queryBucketsAt(item, path);
  const wanted = Object.fromEntries(Object.entries(buckets).filter(([bucket]) => editable?.includes(bucket)).map(([bucket, ids]) => [bucket, [...ids]]));
  return Object.keys(wanted).length > 0 && Boolean(await writeBuckets(item, path, wanted));
}

/**
 * Add a tag ID to a bucket of a tag query (a technique's `appliesToQuery`, or a modifier row's `condition`).
 * Any non-empty ID is accepted, custom and `id.<type>.<identifier>` tags included; the editor flags unregistered ones.
 * @param {COGItem} item
 * @param {string} path e.g. `system.appliesToQuery` or `system.damageModifiers.2.condition`
 * @param {'all'|'any'|'none'} bucket
 * @param {string} tagId
 * @param {string} [role] 'action' (default, unprefixed), 'self', 'subject' or 'attacker': prefixes the tag with the
 *   role (a tag that already carries a role prefix is added as typed and the role is ignored)
 * @returns {Promise<boolean>} true when the item changed
 */
export async function addQueryTag(item, path, bucket, tagId, role = 'action') {
  const id = composeQueryTag(tagId, role, roleTag).id;
  const current = id ? readBucket(item, path, bucket) : null;
  if (!current || current.includes(id)) return false;
  current.push(id);
  return Boolean(await writeBucket(item, path, bucket, current));
}

/**
 * Remove a tag ID from a bucket of a tag query.
 * @returns {Promise<boolean>} true when the item was updated
 */
export async function removeQueryTag(item, path, bucket, tagId) {
  const current = readBucket(item, path, bucket);
  if (!current) return false;
  return Boolean(await writeBucket(item, path, bucket, current.filter((t) => t !== tagId)));
}

/** The id of a new situation tag from its label: `situation.` plus the label as lower-case words joined by `_`. */
export function situationTagId(label) {
  return tagIdFromLabel('situation', label);
}

const TEXT = Object.freeze({
  'COG.Rows.Badge.DoubleRole': 'That tag already names whose it is; the chosen role was ignored'
});

/** A tag-editor string by its full lang key (English fallback without a catalogue). */
const tagEditorText = langText(TEXT);

/** Warn that a role chosen on a role-prefixed tag was ignored (spec 8.2 `DoubleRole`). */
function warnDoubleRole() {
  ui.notifications?.warn(tagEditorText('COG.Rows.Badge.DoubleRole'));
}

/** Ask for a situation label with a DialogV2 prompt; null when cancelled or empty. */
async function promptSituationLabel() {
  const DialogV2 = foundry.applications.api.DialogV2;
  const result = await DialogV2.prompt({
    window: { title: game.i18n.localize('COG.Rows.Query.NewSituation') },
    content: `<label>${escapeAttr(game.i18n.localize('COG.Rows.Query.SituationLabel'))} <input type="text" name="label" autofocus></label>`,
    ok: {
      label: game.i18n.localize('COG.Rows.Query.Add'),
      callback: (_event, button) => String(button?.form?.elements?.label?.value ?? '').trim()
    },
    rejectClose: false,
    modal: true
  });
  return typeof result === 'string' && result ? result : null;
}

export const TAG_ACTIONS = {
  openTagManager() {
    new COGTagManager({ item: this.item }).render({ force: true });
  },

  async removeTag(event, target) {
    if (!this.isEditable) return;
    await removeTagFromDocument(this.item, target.dataset.tagId);
  },

  async addTag(event, target) {
    if (!this.isEditable) return;
    await addTagFromInput(this.item, target.closest('[data-tag-entry]')?.querySelector('input, select'));
  },

  /** Change action on a gear sheet's "+ Set" select : its value is the `set.<id>` tag to add. */
  async addGearSet(event, target) {
    if (!this.isEditable) return;
    await addTagToDocument(this.item, target.value);
  },

  /** The "Manage sets" button of a gear sheet's Set row: the world's Gear Sets window. */
  openGearSets() {
    return openGearSetsWindow();
  },

  /** Change action on an unnamed rank-break tag input (`data-rank-break="rank5"`). */
  async setRankBreakTags(event, target) {
    if (!this.isEditable) return;
    const key = target.dataset.rankBreak;
    if (!Object.hasOwn(this.item.system?.rankBreaks ?? {}, key)) return;
    await this.item.update({ [`system.rankBreaks.${key}.tags`]: normalizeTagList(target.value) });
  },

  /** Add the custom ID typed in the editor row, or else the selected registered tag. */
  async addQueryTag(event, target) {
    if (!this.isEditable) return;
    const row = target.closest('.cog-applies-query-row');
    const custom = row?.querySelector('input.cog-query-custom');
    const choice = String(custom?.value ?? '').trim() || row?.querySelector('select.cog-query-tag')?.value;
    const role = row?.querySelector('select.cog-query-role')?.value ?? 'action';
    if (composeQueryTag(choice, role, roleTag).doubleRole) warnDoubleRole();
    if (await addQueryTag(this.item, target.dataset.path, target.dataset.bucket, choice, role) && custom) custom.value = '';
  },

  /**
   * GM only: register a new `situation.*` custom tag from a label and add it to the bucket. A situation tag that is
   * already registered is added without re-registering. Players have no button; a typed id shows the unregistered flag.
   */
  async createSituationTag(event, target) {
    if (!this.isEditable || !game.user?.isGM) return;
    const label = await promptSituationLabel();
    const id = label ? situationTagId(label) : '';
    if (!id) return;
    if (!getTagDefinition(id)) await registerCustomTag({ id, label, namespace: 'situation' });
    const role = target.closest('.cog-applies-query-row')?.querySelector('select.cog-query-role')?.value ?? 'action';
    if (composeQueryTag(id, role, roleTag).doubleRole) warnDoubleRole();
    await addQueryTag(this.item, target.dataset.path, target.dataset.bucket, id, role);
  },

  async removeQueryTag(event, target) {
    if (!this.isEditable) return;
    await removeQueryTag(this.item, target.dataset.path, target.dataset.bucket, target.dataset.tag);
  }
};
