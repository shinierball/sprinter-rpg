/**
 * tools/official-import/engine/export-files.mjs
 * PLAN 17.2 (design D1.1, D1.3). Where the sealed bundle lives and how it is written and spent. Pure against an
 * `io` object (`ensureDir`, `listFiles`, `upload`), so the exporter and the importer share it and tests use a
 * fake. No system import (the exporter carries this file).
 *
 * The folder is `worlds/<exporting world id>/sprinter-export/`. A target under `modules/` or `systems/` is refused: in
 * development those folders can be symlinks into a checkout, so a
 * file written there would land in the repository.
 */
import { TOMBSTONE_TEXT } from './seal.mjs';

export const EXPORT_FOLDER_NAME = 'sprinter-export';
export const BUNDLE_NAME_LENGTH = 32;
const NAME_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
/** Bytes at or above this are discarded so `byte % 62` is unbiased (248 = 4 * 62). */
const UNBIASED_LIMIT = 248;
const DATA_SOURCE = 'data';
const FOLDER_PATTERN = /^worlds\/[A-Za-z0-9_-]+\/sprinter-export$/;
const BUNDLE_NAME_PATTERN = /^[A-Za-z0-9]{32}\.json$/;

export const exportFolder = (worldId) => `worlds/${worldId}/${EXPORT_FOLDER_NAME}`;
export const isBundleFileName = (name) => BUNDLE_NAME_PATTERN.test(name);

/** Throw unless `target` is the export folder of a world, or a bundle file inside it. Anything under `modules/` or `systems/` is named in the message. */
export function assertExportTarget(target) {
  const text = typeof target === 'string' ? target : '';
  const slash = text.lastIndexOf('/');
  const tail = text.slice(slash + 1);
  const folder = isBundleFileName(tail) ? text.slice(0, slash) : text;
  if (!FOLDER_PATTERN.test(folder)) {
    const where = /^\/?(modules|systems)\//i.test(text) ? ' (a path under modules/ or systems/ is never written: in development those are links into the checkout)' : '';
    throw new Error(`Refusing to write "${text}": the bundle goes only in worlds/(world id)/${EXPORT_FOLDER_NAME}/${where}`);
  }
  return text;
}

/**
 * `n` random characters of [A-Za-z0-9] from `getRandomValues` (a 32-character name is about 190 bits).
 * @param {(a: Uint8Array) => Uint8Array} getRandomValues
 */
export function randomChars(getRandomValues, n = BUNDLE_NAME_LENGTH) {
  let out = '';
  while (out.length < n) {
    for (const byte of getRandomValues(new Uint8Array(n))) {
      if (byte < UNBIASED_LIMIT && out.length < n) out += NAME_ALPHABET[byte % NAME_ALPHABET.length];
    }
  }
  return out;
}

/** `{ folder, name }` of a bundle path as the exporter returned it, or null when it is not one of ours (a hosted URL, say). */
export function splitBundlePath(path) {
  const text = typeof path === 'string' ? path : '';
  const slash = text.lastIndexOf('/');
  const name = decodeURIComponent(text.slice(slash + 1));
  const folder = text.slice(0, slash);
  return isBundleFileName(name) && FOLDER_PATTERN.test(folder) ? { folder, name } : null;
}

/** The io object over a FilePicker class (the caller passes it: this file reads no global). `upload` takes the file's text. */
export function filePickerIo(FilePicker) {
  const lastSegment = (p) => decodeURIComponent(String(p).split('/').pop());
  return {
    /** `createDirectory` rejects when the folder exists, so a rejection is confirmed with `browse`. */
    async ensureDir(folder) {
      assertExportTarget(folder);
      const parts = folder.split('/');
      for (let n = 2; n <= parts.length; n++) {
        const level = parts.slice(0, n).join('/');
        try {
          await FilePicker.createDirectory(DATA_SOURCE, level);
        } catch (err) {
          try { await FilePicker.browse(DATA_SOURCE, level); } catch { throw err; }
        }
      }
    },
    async listFiles(folder) {
      assertExportTarget(folder);
      let files;
      try { files = (await FilePicker.browse(DATA_SOURCE, folder)).files ?? []; } catch { files = []; }
      return files.map(lastSegment);
    },
    /** `FilePicker.upload` reports failure by its return value (false, undefined or an object with no path), never by throwing. */
    async upload(folder, name, text) {
      assertExportTarget(`${folder}/${name}`);
      const res = await FilePicker.upload(DATA_SOURCE, folder, new File([text], name, { type: 'application/json' }), {}, { notify: false });
      if (!res?.path) throw new Error('upload-failed');
      return res.path;
    },
  };
}

/**
 * Write one bundle: make the folder, overwrite every earlier bundle there with the tombstone, upload the new file under a
 * fresh random name. Returns what the caller shows: the path to fetch, the names tombstoned and any that could not be.
 * @param {{ io: object, text: string, getRandomValues: Function, worldId?: string, folder?: string }} p `folder` overrides the world's own (the target check still runs)
 */
export async function writeBundleFile({ io, text, getRandomValues, worldId, folder = exportFolder(worldId) }) {
  assertExportTarget(folder);
  await io.ensureDir(folder);
  const earlier = (await io.listFiles(folder)).filter(isBundleFileName);
  const tombstoned = [];
  const failed = [];
  for (const old of earlier) {
    try { await io.upload(folder, old, TOMBSTONE_TEXT); tombstoned.push(old); } catch { failed.push(old); }
  }
  let name = `${randomChars(getRandomValues)}.json`;
  while (earlier.includes(name)) name = `${randomChars(getRandomValues)}.json`;
  const path = await io.upload(folder, name, text);
  return { folder, name, path, tombstoned, failed };
}

/**
 * Overwrite a spent bundle with the tombstone (the file API cannot delete). Reports `overwrite-not-possible` when the server
 * stored the upload under another name, and `not-ours` for a path this code did not write (a hosted URL).
 * @returns {Promise<{ ok: boolean, problem?: string }>}
 */
export async function tombstoneBundle({ io, path }) {
  const where = splitBundlePath(path);
  if (!where) return { ok: false, problem: 'not-ours: the bundle path is not a file of the export folder; delete it by hand' };
  try {
    const stored = await io.upload(where.folder, where.name, TOMBSTONE_TEXT);
    const storedName = decodeURIComponent(String(stored).split('/').pop());
    if (storedName !== where.name) return { ok: false, problem: `overwrite-not-possible: the server stored the tombstone as ${storedName}; delete ${where.folder}/ by hand` };
    return { ok: true };
  } catch {
    return { ok: false, problem: `upload-failed: the tombstone could not be written; delete ${where.folder}/ by hand` };
  }
}
