/**
 * tools/official-import/engine/fetch-bundle.mjs
 * PLAN 17.2 (design D1.3). The importer's half: find the ticket, fetch the sealed file, open it, read it; and
 * after a successful import, overwrite the file with the tombstone and drop the ticket. Pure against injected `storage`
 * (localStorage), `fetchFn`, `resolveUrl` and `io`; the glue is foundry/bundle-io.mjs.
 */
import { openBundle, defaultSealEnv, MAX_SEALED_CHARS } from './seal.mjs';
import { MODULE_ID_PATTERN } from './recipe-modules.mjs';
import { parseTicket, readTicketRecord, ticketRecord, TICKET_STORAGE_KEY } from './ticket.mjs';
import { readBundle } from './read-bundle.mjs';
import { tombstoneBundle, splitBundlePath } from './export-files.mjs';

/** The publisher has two modules; a bundle naming more distinct modules than this is refused before any request is sent (a bundle is untrusted). */
export const MAX_BUNDLE_MODULES = 8;

/** The refusal line for a chosen file whose size is over what `openBundle` reads, given before the file is read into memory; '' when it is within. */
export const fileTooLarge = (size) => (size > MAX_SEALED_CHARS ? 'too-large: the file is over 64 MB' : '');

/** What `fetchBundle` does when no reader of the installed modules is given: nothing is installed, so nothing is read. */
const noneInstalled = async () => [];

/**
 * H1 (design D7), part one: a ticket path is this server's own bundle file (`worlds/<id>/sprinter-export/<32>.json`, the only form
 * `splitBundlePath` knows) or the exact path this browser's own export stored (a host's full URL). Any other host or path is refused.
 * @param {string} path
 * @param {{ path: string }|null} stored the record this browser's export left in `localStorage`
 */
export function ticketPathAllowed(path, stored) {
  try { if (splitBundlePath(path)) return true; } catch { /* a malformed percent escape is not ours */ }
  return !!stored && stored.path === path;
}

/**
 * H1, part two: every module the bundle lists, and every module a pack key names, must be installed on this server at the version
 * the bundle lists. Returns one line, or '' when all are.
 * @param {object} bundle the read bundle
 * @param {{ id: string, version: string }[]} installed what `installedModules` found
 */
export function ownershipProblem(bundle, installed) {
  const listed = new Map(bundle.modules.map((m) => [m.id, m.version]));
  for (const key of Object.keys(bundle.packs)) {
    const id = key.split('.')[0];
    if (!listed.has(id)) listed.set(id, '');
  }
  const have = new Map(installed.map((m) => [m.id, m.version]));
  const wrong = [];
  for (const [id, version] of listed) {
    const shown = MODULE_ID_PATTERN.test(id) ? id : '(a module with an unusable id)';
    if (!MODULE_ID_PATTERN.test(id) || !have.has(id)) wrong.push(`${shown} is not installed`);
    else if (!version || have.get(id) !== version) wrong.push(`${shown} is ${have.get(id)} here, the bundle names ${version || 'no version'}`);
  }
  if (!listed.size) wrong.push('the bundle names no module');
  return wrong.length ? `not-owned: nothing was read, because this server does not have the publisher's modules the bundle was made from (${wrong.join('; ')}). Install them at those versions on this server, then read again.` : '';
}

/** The ids `ownershipProblem` needs looked up: the valid ones only. */
const idsToCheck = (bundle) => [...new Set([...bundle.modules.map((m) => m.id), ...Object.keys(bundle.packs).map((k) => k.split('.')[0])])].filter((id) => MODULE_ID_PATTERN.test(id));

/** Read an opened bundle and apply the installed-modules check. */
async function readAndGate(opened, installedModules) {
  const read = readBundle(opened);
  if (!read.bundle) return read;
  const listed = new Set([...read.bundle.modules.map((m) => m.id), ...Object.keys(read.bundle.packs).map((k) => k.split('.')[0])]);
  if (listed.size > MAX_BUNDLE_MODULES) return { bundle: null, problems: [`too-many-modules: the bundle names ${listed.size} modules, more than the ${MAX_BUNDLE_MODULES} this importer checks; nothing was read`] };
  const problem = ownershipProblem(read.bundle, await installedModules(idsToCheck(read.bundle)));
  return problem ? { bundle: null, problems: [problem] } : read;
}

/**
 * H2 (design D7): a bundle read from a file the GM picked on this computer (the plain-http path: the file never touched the server).
 * A sealed file needs `key`; an unsealed one opens without it. The same installed-modules check runs; nothing is stored and there is no ticket to spend.
 * @param {{ text: string, key?: string|null, installedModules?: (ids: string[]) => Promise<{ id: string, version: string }[]>, env?: object }} p
 */
export async function readBundleFile({ text, key = null, installedModules = noneInstalled, env = defaultSealEnv() }) {
  const opened = await openBundle(text, key, env);
  if (!opened.bundle) return { bundle: null, ticket: null, unsealed: false, problems: opened.problems };
  const read = await readAndGate(opened.bundle, installedModules);
  return { bundle: read.bundle, ticket: null, unsealed: !!read.bundle && opened.unsealed, problems: read.problems };
}

/**
 * @param {{ pasted?: string, storage: { getItem: Function, setItem?: Function }, fetchFn: Function, resolveUrl?: (path: string) => string, installedModules?: (ids: string[]) => Promise<{ id: string, version: string }[]>, env?: object }} p
 * @returns {Promise<{ bundle: object|null, ticket: { path: string, key: string|null }|null, unsealed: boolean, problems: string[] }>}
 */
export async function fetchBundle({ pasted = '', storage, fetchFn, resolveUrl = (p) => p, installedModules = noneInstalled, env = defaultSealEnv() }) {
  const fail = (problem, ticket = null) => ({ bundle: null, ticket, unsealed: false, problems: [problem] });
  const stored = readTicketRecord(storage.getItem(TICKET_STORAGE_KEY));
  const ticket = pasted.trim() ? parseTicket(pasted) : stored;
  if (!ticket) return fail(pasted.trim() ? 'bad-ticket: the pasted text is not <path>#<key>' : 'no-ticket: no export ticket in this browser; paste the string the exporter showed, or on a plain-http server read the downloaded file with the importer window\'s file button');
  if (!ticketPathAllowed(ticket.path, stored)) return fail('bad-ticket-path: this ticket does not point at a file in this server\'s export folder (worlds/<world>/sprinter-export/); a bundle exported on another server is not read');
  let text;
  try {
    const res = await fetchFn(resolveUrl(ticket.path));
    if (!res.ok) return fail(`fetch-failed: the server answered ${res.status} for the bundle file`, ticket);
    text = await res.text();
  } catch {
    return fail('fetch-failed: the bundle file could not be fetched', ticket);
  }
  const opened = await openBundle(text, ticket.key, env);
  if (!opened.bundle) return { bundle: null, ticket, unsealed: false, problems: opened.problems };
  // H2: the exporter no longer uploads an unsealed file; one that sits on the server in the clear is not read (a plain-http GM reads the downloaded file instead).
  if (opened.unsealed) return fail('unsealed-refused: the file on the server is not sealed, so it could be read at an open address. It is not read. On a plain-http server, download the bundle and read it from the file button', ticket);
  const read = await readAndGate(opened.bundle, installedModules);
  // A pasted ticket that opened a bundle is kept in this browser, so the Sourcery text source (which calls openOfficialBundle()
  // with no argument) finds it. Latest successful read wins: it replaces a stored ticket for another file; a failed read above
  // returns before this line and stores nothing.
  if (pasted.trim() && read.bundle) storage.setItem?.(TICKET_STORAGE_KEY, ticketRecord({ path: ticket.path, key: ticket.key, exportedAt: read.bundle.exportedAt, modules: read.bundle.modules }));
  return { bundle: read.bundle, ticket, unsealed: false, problems: read.problems };
}

/**
 * After a successful import: tombstone the file and remove the ticket if it is this bundle's own. The ticket goes even when the tombstone cannot be
 * written (without the key a sealed file cannot be read); the report says to delete the folder by hand.
 * @returns {Promise<{ ok: boolean, problem?: string }>}
 */
export async function spendBundle({ ticket, io, storage }) {
  const result = await tombstoneBundle({ io, path: ticket.path });
  // Only the spent bundle's own ticket goes: a newer export made meanwhile in this browser keeps its ticket (its key exists
  // nowhere else). A bundle file is identified by its path and its key together: a re-export into the same path with a new key
  // is another bundle.
  const stored = readTicketRecord(storage.getItem(TICKET_STORAGE_KEY));
  if (stored && stored.path === ticket.path && stored.key === (ticket.key ?? null)) storage.removeItem(TICKET_STORAGE_KEY);
  return result;
}
