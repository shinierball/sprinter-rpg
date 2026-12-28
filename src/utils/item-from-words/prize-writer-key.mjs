/**
 * The only reader of the Prize Writer key. State is the
 * lock record in a client setting plus module variables: the derived non-extractable `CryptoKey` (unlocked) or the
 * plain key (memory only: "don't remember", or no secure context). Every entry point refuses a non-GM. The plain
 * key is decrypted inside `withPrizeWriterKey` for one call and not kept.
 */
import { SYSTEM_ID } from '../../constants.mjs';
import { PRIZE_WRITER_KEY_LOCK_SETTING } from './prize-writer-settings.mjs';
import { canLock, lockKey, unlockKey, openKey } from './prize-writer-key-lock.mjs';

let unlockedKey = null;
let memoryKey = null;

const isGM = () => Boolean(globalThis.game?.user?.isGM);
const readRecord = () => globalThis.game.settings.get(SYSTEM_ID, PRIZE_WRITER_KEY_LOCK_SETTING) ?? null;
const writeRecord = (record) => globalThis.game.settings.set(SYSTEM_ID, PRIZE_WRITER_KEY_LOCK_SETTING, record);

/** 'none' | 'locked' (stored, needs the passphrase) | 'unlocked' | 'memory'. A non-GM always sees 'none'. */
export function prizeWriterKeyState() {
  if (!isGM()) return 'none';
  if (memoryKey) return 'memory';
  if (!readRecord()) return 'none';
  return unlockedKey ? 'unlocked' : 'locked';
}

/** The masked hint of the stored key, or ''. */
export function prizeWriterKeyHint() {
  return isGM() ? String(readRecord()?.hint ?? '') : '';
}

/**
 * Save a key. `remember` with a passphrase on a secure context stores the lock record; anything else keeps the key
 * in memory only and writes nothing (a stored record from before is cleared).
 * @returns {Promise<{ ok: boolean, stored?: boolean, reason?: 'not-gm' | 'empty-key' | 'no-passphrase' | 'insecure-context' }>}
 */
export async function setPrizeWriterKey(key, { passphrase = '', remember = false } = {}) {
  if (!isGM()) return { ok: false, reason: 'not-gm' };
  const plain = String(key ?? '').trim();
  if (!plain) return { ok: false, reason: 'empty-key' };
  if (remember && !passphrase) return { ok: false, reason: 'no-passphrase' };
  if (remember && canLock()) {
    const record = await lockKey(plain, passphrase);
    const opened = await unlockKey(record, passphrase);
    await writeRecord(record);
    unlockedKey = opened.cryptoKey;
    memoryKey = null;
    return { ok: true, stored: true };
  }
  if (readRecord()) await writeRecord(null);
  unlockedKey = null;
  memoryKey = plain;
  return { ok: true, stored: false, ...(remember ? { reason: 'insecure-context' } : {}) };
}

/** @returns {Promise<{ ok: boolean, reason?: 'not-gm' | 'no-key' | 'wrong-passphrase' | 'bad-record' }>} never throws */
export async function unlockPrizeWriterKey(passphrase) {
  if (!isGM()) return { ok: false, reason: 'not-gm' };
  const record = readRecord();
  if (!record) return { ok: false, reason: 'no-key' };
  const result = await unlockKey(record, passphrase);
  if (!result.ok) return { ok: false, reason: result.reason };
  unlockedKey = result.cryptoKey;
  return { ok: true };
}

/** Run `fn(plainKey)` and drop the plain key afterwards. Refuses a non-GM and a locked or missing key. */
export async function withPrizeWriterKey(fn) {
  if (!isGM()) throw new Error('Only the GM can use the Prize Writer key.');
  if (memoryKey) return fn(memoryKey);
  const record = readRecord();
  if (!record || !unlockedKey) throw new Error('The Prize Writer key is not unlocked.');
  // The plain key lives only as this call's argument; nothing here keeps a reference after fn returns.
  return fn(await openKey(record, unlockedKey));
}

/** Forget the key everywhere: memory, derived key and the stored record. */
export async function forgetPrizeWriterKey() {
  if (!isGM()) return;
  unlockedKey = null;
  memoryKey = null;
  if (readRecord()) await writeRecord(null);
}

/** Drop what a page life holds (the unlocked key, a memory key) without touching the stored record. */
export function lockPrizeWriterKey() {
  unlockedKey = null;
  memoryKey = null;
}
