/**
 * tools/official-import/foundry/convert-flags.mjs
 * PLAN 17.13, Question 6571 (b). The one-time conversion of a world this importer already wrote into: the three keys
 * (`officialArt`, `officialToken`, `officialJournal`) an earlier build stored in the system's flag scope move to the importer's
 * own scope (`convertOldFlags`, engine/flags.mjs). Not a release migration (the importer had not been released).
 * Run by hand: `game.modules.get('sprinter-official-import').api.convertFlags()`; it returns the counts. Idempotent.
 */
import { worldPackId } from '#system/src/sourcery/canon.mjs';
import { forcedDeletion } from '#system/src/utils/forced-deletion.mjs';
import { convertOldFlags as planOldFlags } from '../engine/flags.mjs';

/** An engine update with each removal (`…-=key: null`, the pure form) written as v14's `ForcedDeletion` at the key's own path. */
export function withForcedDeletions(update) {
  return Object.fromEntries(Object.entries(update).map(([path, value]) => {
    const parts = path.split('.');
    const last = parts.pop();
    return last.startsWith('-=') ? [[...parts, last.slice(2)].join('.'), forcedDeletion()] : [path, value];
  }));
}

const convertOldFlags = (flags) => {
  const update = planOldFlags(flags);
  return update ? withForcedDeletions(update) : null;
};

// A fresh object per call: Foundry adds its own keys to the operation it is given. Not a hand edit.
const options = () => ({ cogAuthorship: false });

/**
 * Convert every world document that holds an old key: scenes' placed tokens, world actors, world journal entries and the
 * documents of the `world.sourcery-*` packs. GM only (resolves to null for anyone else).
 * @returns {Promise<{ converted: Record<string, number>, failed: number }|null>} documents converted per place
 */
export async function convertImportedFlags() {
  const { game } = globalThis;
  if (game.user?.isGM !== true) return null;
  const converted = { tokens: 0, actors: 0, journals: 0, packs: 0 };
  let failed = 0;
  const attempt = async (place, work) => {
    try { if (await work()) converted[place]++; } catch (err) { failed++; console.error(err); }
  };
  const own = (doc, place) => attempt(place, async () => {
    const update = convertOldFlags(doc.flags);
    if (update) await doc.update(update, options());
    return !!update;
  });
  for (const scene of game.scenes ?? []) {
    const updates = [];
    for (const token of scene.tokens ?? []) {
      const update = convertOldFlags(token.flags);
      if (update) updates.push({ _id: token.id, ...update });
    }
    if (!updates.length) continue;
    try { await scene.updateEmbeddedDocuments('Token', updates, options()); converted.tokens += updates.length; } catch (err) { failed += updates.length; console.error(err); }
  }
  for (const actor of game.actors ?? []) await own(actor, 'actors');
  for (const entry of game.journal ?? []) await own(entry, 'journals');
  for (const pack of game.packs ?? []) {
    if (pack.collection?.startsWith?.(worldPackId('')) !== true) continue;
    const index = await pack.getIndex({ fields: ['flags'] });
    const hits = [...index].filter((row) => convertOldFlags(row.flags));
    if (!hits.length) continue;
    const wasLocked = pack.locked;
    if (wasLocked) await pack.configure({ locked: false });
    try {
      for (const row of hits) await own(await pack.getDocument(row._id), 'packs');
    } finally {
      if (wasLocked) await pack.configure({ locked: true });
    }
  }
  return { converted, failed };
}
