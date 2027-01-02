/**
 * tools/official-import/engine/flags.mjs
 * PLAN 17.13, Question 6571 (b), design D13. The one place that spells where this importer keeps its marks on world documents:
 * the importer module's own flag scope, never the system's (the public system must not carry, or know, a module's keys).
 * The three keys, the scope, a reader, a writer and the one-time conversion of the keys an earlier build wrote in the system's
 * scope (`convertOldFlags`). Pure: no Foundry globals.
 */
import { flagPath, readFlag } from '#system/src/utils/flags.mjs';
import { IMPORTER_MODULE_ID } from './ids.mjs';

/** The scope of every flag below: `flags['sprinter-official-import']`. */
export const IMPORTER_FLAG_SCOPE = IMPORTER_MODULE_ID;
/** On a canon document and its world copy: `{ img?, token? }`, the pictures this importer set (art re-apply recognises them). */
export const ART_FLAG = 'officialArt';
/** On a placed token: the publisher's token `_id`, so a second run places nothing twice. */
export const OFFICIAL_TOKEN_FLAG = 'officialToken';
/** On a journal entry this importer wrote: `{ hash }`, the fingerprint of what it wrote. */
export const JOURNAL_FLAG = 'officialJournal';

/** Every key this importer stores. */
export const IMPORTER_FLAG_KEYS = Object.freeze([ART_FLAG, OFFICIAL_TOKEN_FLAG, JOURNAL_FLAG]);

const isBag = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/** One importer flag of a document or of plain data (`flags` read as stored); `undefined` when not set. */
export const importerFlag = (doc, key) => doc?.flags?.[IMPORTER_FLAG_SCOPE]?.[key];

/** The update path of one importer flag (`flags.sprinter-official-import.<key>`; `key` may be dotted). */
export const importerFlagPath = (key) => `flags.${IMPORTER_FLAG_SCOPE}.${key}`;

/** `data` with `patch` merged into its importer flags; other flags and scopes are kept. A copy. */
export function withImporterFlags(data, patch) {
  const flags = isBag(data?.flags) ? data.flags : {};
  const own = isBag(flags[IMPORTER_FLAG_SCOPE]) ? flags[IMPORTER_FLAG_SCOPE] : {};
  return { ...data, flags: { ...flags, [IMPORTER_FLAG_SCOPE]: { ...own, ...patch } } };
}

/**
 * The one-time conversion of one document (data from before 6571; not a release migration). `flags` is the document's
 * stored `flags` object. Returns the update to apply (a flat update object: the new key set from the old when the new is absent,
 * the old key removed with Foundry's `-=` form), or null when the document holds no old key. Idempotent: once applied there is
 * no old key left. Present keys only; the new key wins when both exist.
 * @param {object} flags
 * @returns {object|null}
 */
export function convertOldFlags(flags) {
  const update = {};
  for (const key of IMPORTER_FLAG_KEYS) {
    const old = readFlag({ flags }, key);
    if (old === undefined) continue;
    if (importerFlag({ flags }, key) === undefined) update[importerFlagPath(key)] = old;
    update[flagPath(`-=${key}`)] = null;
  }
  return Object.keys(update).length ? update : null;
}
