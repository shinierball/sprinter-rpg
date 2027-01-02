/**
 * tools/official-import/foundry/bundle-io.mjs
 * PLAN 17.2 (design D1.3). The importer's Foundry glue over engine/fetch-bundle.mjs: fetch the sealed bundle
 * with the ticket in this browser (or a pasted string), and spend it (tombstone + drop the ticket) after a successful import.
 * The importer window (17.4) is the caller.
 */
import { getFilePicker } from '#system/src/compat.mjs';
import { fetchBundle, readBundleFile, spendBundle } from '../engine/fetch-bundle.mjs';
import { filePickerIo } from '../engine/export-files.mjs';
import { listInstalledModules } from './installed-modules.mjs';

/** @param {string} [pasted] the `<path>#<key>` string, or empty to use this browser's ticket */
export const openOfficialBundle = (pasted = '') => fetchBundle({
  pasted,
  storage: globalThis.localStorage,
  fetchFn: (url) => fetch(url),
  resolveUrl: (path) => (/^https?:\/\//.test(path) ? path : globalThis.foundry.utils.getRoute(path)),
  installedModules: listInstalledModules,
});

/** A bundle the GM picked as a file (the plain-http path: it never touched the server). `key` only when the file is sealed. */
export const openOfficialBundleFile = (text, key = null) => readBundleFile({ text, key, installedModules: listInstalledModules });
// 18.9a N4: nothing is held here. The window holds the bundle (`holdBundle`) only after its own recipe load has also succeeded.

/** Call only after the import succeeded; a failed or cancelled import keeps the file and the ticket. */
export const spendOfficialBundle = (ticket) => spendBundle({ ticket, io: filePickerIo(getFilePicker()), storage: globalThis.localStorage });
