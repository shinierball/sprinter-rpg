/**
 * tools/official-import/foundry/pack-lock.mjs
 * A write on a compendium pack the GM has locked: the pack is unlocked for the write and locked again afterwards, even when the
 * write throws. A pack that was not locked is never touched. The calls are the ones the Sourcery importer makes
 * (`pack.configure({ locked })`, src/apps/sourcery-importer.mjs).
 */

/**
 * @param {{ locked?: boolean, configure: (config: { locked: boolean }) => Promise<unknown> }} pack
 * @param {() => Promise<T>} write
 * @returns {Promise<T>} what `write` returned
 * @template T
 */
export async function withUnlockedPack(pack, write) {
  const wasLocked = !!pack?.locked;
  if (wasLocked) await pack.configure({ locked: false });
  try {
    return await write();
  } finally {
    if (wasLocked) await pack.configure({ locked: true });
  }
}
