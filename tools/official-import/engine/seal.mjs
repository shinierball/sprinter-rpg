/**
 * tools/official-import/engine/seal.mjs
 * PLAN 17.2 (design D1.2, Question 6343 a). Seals the bundle for the server's data folder, where a file is
 * served to anyone who knows its path: gzip, then AES-256-GCM with a random key and IV per export. The key is returned to the
 * exporter and never uploaded. `env` carries the platform pieces (`subtle`, `getRandomValues`, the stream constructors) so
 * Node tests run it; the default is the global scope of a browser or of Node 24. Pure otherwise; no system import (the exporter
 * module carries this file).
 *
 * The uploaded file: { format: 'sprinter-official-sealed', version: 1, iv: '<base64>', data: '<base64>' }.
 * After a successful import the file is overwritten by the tombstone { format, version, spent: true }.
 */
import { BUNDLE_FORMAT } from './bundle.mjs';

export const SEALED_FORMAT = 'sprinter-official-sealed';
export const SEALED_VERSION = 1;
/** A file over this many characters is refused before it is decrypted. */
export const MAX_SEALED_CHARS = 64 * 1024 * 1024;
/** The unzipped bundle may not exceed this many bytes (a bomb guard). */
export const MAX_PLAIN_BYTES = 512 * 1024 * 1024;
const KEY_BYTES = 32;
const IV_BYTES = 12;
const BASE64_CHUNK = 0x8000;

export const TOMBSTONE_TEXT = JSON.stringify({ format: SEALED_FORMAT, version: SEALED_VERSION, spent: true });

/** @returns {{ subtle: SubtleCrypto, getRandomValues: Function, CompressionStream: Function, DecompressionStream: Function }} */
export const defaultSealEnv = () => ({
  subtle: globalThis.crypto?.subtle,
  getRandomValues: (a) => globalThis.crypto.getRandomValues(a),
  CompressionStream: globalThis.CompressionStream,
  DecompressionStream: globalThis.DecompressionStream,
});

/** Whether this environment can seal at all (a secure context in a browser). */
export const canSeal = (env = defaultSealEnv()) => !!(env.subtle && env.CompressionStream && env.DecompressionStream);

const toBase64 = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += BASE64_CHUNK) s += String.fromCharCode(...bytes.subarray(i, i + BASE64_CHUNK));
  return btoa(s);
};
const fromBase64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
export const toBase64Url = (bytes) => toBase64(bytes).split('+').join('-').split('/').join('_').split('=').join('');
export const fromBase64Url = (text) => {
  const std = text.split('-').join('+').split('_').join('/');
  return fromBase64(std + '='.repeat((4 - (std.length % 4)) % 4));
};
/** A key as `sealBundle` returns it: 32 bytes as unpadded base64url (43 characters). */
export const isKeyString = (text) => typeof text === 'string' && /^[A-Za-z0-9_-]{43}$/.test(text);

async function pipeBytes(bytes, transform, limit) {
  const reader = new Blob([bytes]).stream().pipeThrough(transform).getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) { await reader.cancel(); throw new Error('too-large'); }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

/**
 * @param {string|object} bundle the bundle, or its JSON text
 * @returns {Promise<{ text: string, key: string }>} the file's text and the base64url key (never uploaded)
 */
export async function sealBundle(bundle, env = defaultSealEnv()) {
  const json = typeof bundle === 'string' ? bundle : JSON.stringify(bundle);
  const raw = env.getRandomValues(new Uint8Array(KEY_BYTES));
  const iv = env.getRandomValues(new Uint8Array(IV_BYTES));
  const zipped = await pipeBytes(new TextEncoder().encode(json), new env.CompressionStream('gzip'), MAX_PLAIN_BYTES);
  const key = await env.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const cipher = new Uint8Array(await env.subtle.encrypt({ name: 'AES-GCM', iv }, key, zipped));
  return { text: JSON.stringify({ format: SEALED_FORMAT, version: SEALED_VERSION, iv: toBase64(iv), data: toBase64(cipher) }), key: toBase64Url(raw) };
}

const refuse = (problem) => ({ bundle: null, unsealed: false, problems: [problem] });

/**
 * Open a downloaded file. A sealed file needs `key`; an unsealed bundle (the plain-http choice) opens without one and says so.
 * One problem and no bundle for: too large, not JSON, not ours, a tombstone, an unsupported version, no key, a wrong key or a
 * changed byte (GCM cannot tell the two apart).
 * @param {string} text
 * @param {string|null} key base64url
 * @returns {Promise<{ bundle: object|null, unsealed: boolean, problems: string[] }>}
 */
export async function openBundle(text, key, env = defaultSealEnv()) {
  if (typeof text !== 'string') return refuse('not-a-bundle: the file is not text');
  if (text.length > MAX_SEALED_CHARS) return refuse('too-large: the file is over 64 MB');
  let wrapper;
  try { wrapper = JSON.parse(text); } catch { return refuse('not-json: the file is not JSON'); }
  if (!wrapper || typeof wrapper !== 'object') return refuse('not-a-bundle: the file is not a bundle');
  if (wrapper.format === BUNDLE_FORMAT) return { bundle: wrapper, unsealed: true, problems: [] };
  if (wrapper.format !== SEALED_FORMAT) return refuse('not-a-bundle: the file is not a bundle');
  if (wrapper.spent === true) return refuse('spent: this bundle was already imported; export again');
  if (wrapper.version !== SEALED_VERSION) return refuse(`version: sealed format version ${String(wrapper.version)} is not supported`);
  if (!isKeyString(key)) return refuse('no-key: the ticket has no valid key');
  if (typeof wrapper.iv !== 'string' || typeof wrapper.data !== 'string') return refuse('not-a-bundle: the sealed file is incomplete');
  try {
    const cryptoKey = await env.subtle.importKey('raw', fromBase64Url(key), 'AES-GCM', false, ['decrypt']);
    const zipped = new Uint8Array(await env.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(wrapper.iv) }, cryptoKey, fromBase64(wrapper.data)));
    const plain = await pipeBytes(zipped, new env.DecompressionStream('gzip'), MAX_PLAIN_BYTES);
    return { bundle: JSON.parse(new TextDecoder().decode(plain)), unsealed: false, problems: [] };
  } catch (err) {
    return refuse(err?.message === 'too-large' ? 'too-large: the unzipped bundle is over 512 MB' : 'cannot-open: wrong key or the file was changed');
  }
}
