/**
 * Create what a reviewed bundle holds: one new world Item folder, the documents made in the checker's creation order (every reference
 * exists before what refers to it), the first sheet opened. Each document is a `reviewSpec`, stamped as homebrew with the chosen
 * authorship. A failure part-way leaves what was made and names the rest in a notice; nothing is rolled back (the folder can be deleted).
 * The review window then leaves what was made out of the bundle and calls again with the same `folder` to make the rest.
 * One sheet opens per bundle, the first document made, and only by the call that did not fail: after a failure the review stays
 * open for the next Create, and a sheet opened then would land on top of it.
 */
import { reviewSpec } from '../utils/item-from-words/review.mjs';
import { ACHIEVEMENT_TIER, BOX_TIER } from '../utils/item-from-words/check-bundle.mjs';
import { escapeAttr } from '../utils/escape-attr.mjs';
import { itemFromWordsText as t } from './item-from-words-text.mjs';

/** The entry that names the folder and holds the bundle's own notes: the achievement, else the first box, else the first prize. */
function anchorOf(made) {
  return made.find((entry) => entry.tier === ACHIEVEMENT_TIER) ?? made.find((entry) => entry.tier === BOX_TIER) ?? made[0];
}

/**
 * @param {{ entries: object[], order: number[], unexpressed?: string[] }} reviewed from `checkReviewBundle`
 * @param {object} options
 * @param {object} options.stamp the source stamp (`worldStamp()` with the chosen authorship)
 * @param {boolean} options.keepNotes append each document's unexpressed lines, and the bundle's own to the anchor, to the description
 * @param {(type: string, spec: object, config: { openSheet: false, interactive: false }) => Promise<object|null>} options.createItem makes one item (`createFromSpec`)
 * @param {object|null} [options.folder] the folder an earlier call made for this bundle: the documents go into it and no new one is made
 * @param {boolean} [options.bundleNotes] false when an earlier call already put the bundle's own unexpressed lines on the anchor (default true)
 * @param {object|null} [options.firstMade] the first document an earlier call made for this bundle: its sheet is the one opened
 * @returns {Promise<{ created: object[], madeIndexes: number[], folder: object|null, notMade: string[], failed: boolean, notesPlaced: boolean }>}
 *   `madeIndexes` are the bundle indexes of the documents made, in `created`'s order; `notMade` names what was not created (a document that
 *   could not be read, one that failed, and the ones after a failure); `failed` is true when a creation failed and the rest were not tried
 */
export async function createBundle(reviewed, { stamp, keepNotes, createItem, folder: existing = null, bundleNotes = true, firstMade = null }) {
  const made = reviewed.order.map((index) => reviewed.entries[index]).filter((entry) => entry?.check?.spec);
  const notMade = reviewed.entries.filter((entry) => !entry.omitted && !made.includes(entry)).map((entry) => entry.name || entry.identifier);
  if (!made.length) {
    globalThis.ui?.notifications?.warn(t('Review.NothingCreatable'));
    return { created: [], madeIndexes: [], folder: existing, notMade, failed: false, notesPlaced: false };
  }
  const anchor = anchorOf(made);
  const folder = existing ?? await globalThis.Folder.create({ name: anchor.check.spec.name || anchor.name || anchor.identifier, type: 'Item' });
  const created = [];
  const madeIndexes = [];
  let failed = false;
  let notesPlaced = false;
  for (const entry of made) {
    const withNotes = entry === anchor && keepNotes && bundleNotes;
    const check = withNotes ? { ...entry.check, unexpressed: [...entry.check.unexpressed, ...(reviewed.unexpressed ?? [])] } : entry.check;
    const { type, spec } = reviewSpec(check, { stamp, keepNotes });
    let item = null;
    try {
      item = await createItem(type, { ...spec, folder: folder?.id }, { openSheet: false, interactive: false });
    } catch (err) {
      console.warn('Sprinter RPG | A bundle document could not be created:', err);
    }
    if (!item) {
      notMade.push(...made.slice(made.indexOf(entry)).map((rest) => rest.name || rest.identifier));
      failed = true;
      break;
    }
    created.push(item);
    madeIndexes.push(entry.index);
    if (withNotes) notesPlaced = true;
  }
  const first = firstMade ?? created[0];
  if (!failed && first?.sheet?.render) first.sheet.render({ force: true });
  if (notMade.length) globalThis.ui?.notifications?.warn(t('Review.BundlePartial', { made: created.length, rest: escapeAttr(notMade.join(', ')) }));
  return { created, madeIndexes, folder, notMade, failed, notesPlaced };
}
