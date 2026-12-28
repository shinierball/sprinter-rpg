/**
 * Prize Writer key lock: the Anthropic API key is
 * stored as AES-GCM ciphertext under a key PBKDF2 derives from a passphrase the GM types. No passphrase is stored.
 * Pure apart from WebCrypto (`crypto` is injectable). The plain key and the passphrase never reach a console call,
 * an error message or a record.
 */

/** PBKDF2-HMAC-SHA-256 rounds: the current OWASP figure for that function. */
export const PRIZE_WRITER_KDF_ITERATIONS = 600000;
const PRIZE_WRITER_KDF_NAME = 'PBKDF2-SHA-256';
export const PRIZE_WRITER_SALT_BYTES = 16;
/** The 96-bit nonce AES-GCM is specified for. */
export const PRIZE_WRITER_IV_BYTES = 12;
export const KEY_LOCK_VERSION = 1;
/** A stored record asking for more rounds than this is refused (a tampered record must not freeze the page). */
const MAX_ITERATIONS = PRIZE_WRITER_KDF_ITERATIONS * 10;
const HINT_PREFIX_CHARS = 7;
const HINT_SUFFIX_CHARS = 4;
/** A key shorter than this shows no hint (prefix and suffix would be most of it). */
const HINT_MIN_KEY_CHARS = 16;

const enc = new TextEncoder();
const dec = new TextDecoder();

const toBase64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const fromBase64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** True when WebCrypto can lock a key here: `crypto.subtle` exists only in a secure context. False: memory only. */
export function canLock({ crypto = globalThis.crypto, isSecureContext = globalThis.isSecureContext } = {}) {
  return Boolean(isSecureContext && crypto?.subtle && crypto.getRandomValues);
}

/** 'sk-ant-...4f2a': enough for the GM to recognise the key, never the secret part. */
export function maskedKeyHint(key) {
  const text = String(key ?? '');
  if (text.length < HINT_MIN_KEY_CHARS) return '';
  return `${text.slice(0, HINT_PREFIX_CHARS)}...${text.slice(-HINT_SUFFIX_CHARS)}`;
}

async function deriveAesKey(passphrase, salt, iterations, crypto) {
  const material = await crypto.subtle.importKey('raw', enc.encode(String(passphrase)), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/** @returns {Promise<{ v: number, kdf: string, iterations: number, salt: string, iv: string, ciphertext: string, hint: string }>} */
export async function lockKey(apiKey, passphrase, { crypto = globalThis.crypto } = {}) {
  const salt = crypto.getRandomValues(new Uint8Array(PRIZE_WRITER_SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(PRIZE_WRITER_IV_BYTES));
  const aes = await deriveAesKey(passphrase, salt, PRIZE_WRITER_KDF_ITERATIONS, crypto);
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, enc.encode(String(apiKey)));
  return {
    v: KEY_LOCK_VERSION, kdf: PRIZE_WRITER_KDF_NAME, iterations: PRIZE_WRITER_KDF_ITERATIONS,
    salt: toBase64(salt), iv: toBase64(iv), ciphertext: toBase64(ciphertext), hint: maskedKeyHint(apiKey)
  };
}

function recordParts(record) {
  if (!record || typeof record !== 'object' || record.v !== KEY_LOCK_VERSION || record.kdf !== PRIZE_WRITER_KDF_NAME) return null;
  const { iterations } = record;
  if (!Number.isInteger(iterations) || iterations < 1 || iterations > MAX_ITERATIONS) return null;
  try {
    const salt = fromBase64(record.salt);
    const iv = fromBase64(record.iv);
    const ciphertext = fromBase64(record.ciphertext);
    if (salt.length !== PRIZE_WRITER_SALT_BYTES || iv.length !== PRIZE_WRITER_IV_BYTES || !ciphertext.length) return null;
    return { salt, iv, ciphertext, iterations };
  } catch {
    return null;
  }
}

/** Decrypt with an already derived key. Throws on a wrong key (callers inside this feature catch it). */
export async function openKey(record, cryptoKey, { crypto = globalThis.crypto } = {}) {
  const parts = recordParts(record);
  if (!parts) throw new Error('The stored key record is not readable.');
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: parts.iv }, cryptoKey, parts.ciphertext);
  return dec.decode(plain);
}

/**
 * Derive the key from the passphrase and prove it by decrypting. Never throws.
 * @returns {Promise<{ ok: true, cryptoKey: CryptoKey } | { ok: false, reason: 'wrong-passphrase' | 'bad-record' }>}
 */
export async function unlockKey(record, passphrase, { crypto = globalThis.crypto } = {}) {
  const parts = recordParts(record);
  if (!parts) return { ok: false, reason: 'bad-record' };
  try {
    const cryptoKey = await deriveAesKey(passphrase, parts.salt, parts.iterations, crypto);
    await openKey(record, cryptoKey, { crypto });
    return { ok: true, cryptoKey };
  } catch {
    return { ok: false, reason: 'wrong-passphrase' };
  }
}
