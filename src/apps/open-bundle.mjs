/**
 * Open a bundle the GM brings in as a file (a `prize-bundle.json` written outside Foundry): untrusted text, read by `parseBundle`,
 * checked by `checkBundle`, shown in the same review window as a bundle written in the app, made by the same `createBundle`.
 * A file that is not a bundle is a notice and opens nothing.
 */
import { parseBundle } from '../utils/item-from-words/check-bundle.mjs';
import { escapeAttr } from '../utils/escape-attr.mjs';
import { COGDraftReviewApp } from './draft-review-app.mjs';
import { createFromSpec } from './item-create.mjs';
import { itemFromWordsText as t } from './item-from-words-text.mjs';

/**
 * @param {File|Blob|string|object} source the picked or dropped file, or its text or parsed JSON
 * @param {{ resolve?: object, createItem?: Function, bridge?: object }} [options] `createItem` makes one item (default `createFromSpec`)
 * @returns {Promise<COGDraftReviewApp|null>} the review window, or null when the source is not a bundle
 */
export async function openBundle(source, { resolve, createItem = createFromSpec, bridge } = {}) {
  let raw = source;
  try {
    if (typeof source?.text === 'function') raw = await source.text();
  } catch (err) {
    globalThis.ui?.notifications?.warn(t('Review.NotJson', { reason: escapeAttr(String(err?.message ?? err)) }));
    return null;
  }
  const parsed = parseBundle(raw);
  if (!parsed.ok) {
    globalThis.ui?.notifications?.warn(t('Review.NotJson', { reason: escapeAttr(parsed.reason) }));
    return null;
  }
  return new COGDraftReviewApp({ bundle: parsed.bundle, createItem, resolve, bridge }).render({ force: true });
}
