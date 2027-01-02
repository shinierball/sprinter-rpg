/**
 * tools/official-import/engine/ticket.mjs
 * PLAN 17.2 (design D1.2). The ticket that lets the importer find and open the sealed bundle: the file's path
 * and the key, kept in the browser's `localStorage` (the origin's, so every world of the server in that browser sees it) and
 * shown as one string, `<path>#<key>`, to paste into another browser. Pure; no system import (the exporter carries this file).
 */
import { isKeyString } from './seal.mjs';

export const TICKET_STORAGE_KEY = 'sprinter-official-bundle';
const TICKET_SEPARATOR = '#';

const isSafePath = (p) => typeof p === 'string' && p.length > 0 && p.length < 2048 && !p.includes(TICKET_SEPARATOR) && !/\s/.test(p);

/** `<path>#<key>`; a ticket for an unsealed bundle (no key) is the bare path. */
export const formatTicket = ({ path, key }) => (key ? `${path}${TICKET_SEPARATOR}${key}` : path);

/**
 * @param {string} text what a GM pasted
 * @returns {{ path: string, key: string|null }|null} null for anything that is not a path with an optional valid key
 */
export function parseTicket(text) {
  if (typeof text !== 'string') return null;
  const trimmed = text.trim();
  const at = trimmed.lastIndexOf(TICKET_SEPARATOR);
  const path = at < 0 ? trimmed : trimmed.slice(0, at);
  const key = at < 0 ? null : trimmed.slice(at + 1);
  if (!isSafePath(path) || (key !== null && !isKeyString(key))) return null;
  return { path, key };
}

/** The key in what a GM typed beside a chosen file: a bare key, or `<path>#<key>`; null when there is none. */
export function pastedKey(text) {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  return isKeyString(trimmed) ? trimmed : (parseTicket(trimmed)?.key ?? null);
}

/** The record the exporter keeps in `localStorage` (a JSON string). */
export const ticketRecord = ({ path, key, exportedAt, modules }) => JSON.stringify({ path, key: key ?? null, exportedAt, modules });

/** @returns {{ path: string, key: string|null, exportedAt: string, modules: { id: string, version: string }[] }|null} */
export function readTicketRecord(raw) {
  let rec;
  try { rec = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { return null; }
  if (!rec || typeof rec !== 'object' || !isSafePath(rec.path)) return null;
  if (rec.key !== null && rec.key !== undefined && !isKeyString(rec.key)) return null;
  return {
    path: rec.path,
    key: rec.key ?? null,
    exportedAt: typeof rec.exportedAt === 'string' ? rec.exportedAt : '',
    modules: (Array.isArray(rec.modules) ? rec.modules : []).filter((m) => m && typeof m.id === 'string').map((m) => ({ id: m.id, version: String(m.version ?? '') })),
  };
}
