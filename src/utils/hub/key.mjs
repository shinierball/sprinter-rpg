/**
 * src/utils/hub/key.mjs
 * A hub's key and membership tag (10.78 D3). The key is a slug (`[a-z0-9-]`, at most `HUB_KEY_MAX` characters) set at
 * creation; the tag is `<kind prefix><key>` and is also the journal's `journalKey` flag.
 */
import { firstScalar } from '../first-scalar.mjs';
import { HUB_KINDS } from '../../data/hub/kinds.mjs';
import { HUB_KEY_MAX } from '../../data/tag-vocabulary.mjs';


/**
 * A key from typed or imported text: lower-case, runs of other characters become one hyphen, trimmed of hyphens, cut to `HUB_KEY_MAX`.
 * @param {*} raw
 * @returns {string}
 */
export function hubKey(raw) {
  const text = String(firstScalar(raw, '') ?? '').toLowerCase();
  let out = '';
  for (const ch of text) {
    const ok = (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9');
    if (ok) out += ch;
    else if (out && !out.endsWith('-')) out += '-';
  }
  return out.slice(0, HUB_KEY_MAX).replace(/-+$/, '');
}

/**
 * The membership tag of a hub.
 * @param {string} kind a `HUB_KINDS` id
 * @param {string} key
 * @returns {string}
 */
export function hubTag(kind, key) {
  const entry = Object.hasOwn(HUB_KINDS, kind) ? HUB_KINDS[kind] : HUB_KINDS.neighborhood;
  return `${entry.tagPrefix}${key}`;
}
