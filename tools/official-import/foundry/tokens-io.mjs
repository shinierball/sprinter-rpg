/**
 * tools/official-import/foundry/tokens-io.mjs
 * PLAN 17.4b (design D6.5). The Foundry side of "Place the publisher's tokens": what the world holds of a
 * scene (its picture, where the picture stands, which of the publisher's tokens are already placed), and the placement itself
 * through the fight placer's own token creator (`createActorTokens`): each token is its canon mob's `getTokenDocument`, so size,
 * disposition and bars come from the mob's prototype token. A canon mob is imported into the world once (`worldActorOf`).
 */
import { createActorTokens } from '#system/src/documents/hub/place.mjs';
import { loadActors, worldActorOf } from '#system/src/documents/combat/sim/sim-session.mjs';
import { worldPackId } from '#system/src/sourcery/canon.mjs';
import { OFFICIAL_TOKEN_FLAG, importerFlag, importerFlagPath } from '../engine/flags.mjs';

const MOB_PACK = 'mobs';
const mobUuid = (id) => `Compendium.${worldPackId(MOB_PACK)}.Actor.${id}`;

/** A scene as `planOfficialTokens` reads it, or null when the world has none. */
export function tokenSceneOf(id) {
  const doc = globalThis.game.scenes.get(id);
  if (!doc) return null;
  const d = doc.dimensions;
  return {
    src: doc.initialLevel?.background?.src,
    tokenCount: doc.tokens.size,
    placed: new Set(doc.tokens.map((t) => importerFlag(t, OFFICIAL_TOKEN_FLAG)).filter((k) => typeof k === 'string')),
    rect: { x: d.sceneX, y: d.sceneY, width: d.sceneWidth, height: d.sceneHeight },
  };
}

/** The io of `placeOfficialTokens`. GM only (`createActorTokens` is the fight placer's own path). */
export const officialTokensIO = () => ({
  async placeTokens(sceneId, tokens) {
    const scene = globalThis.game.scenes.get(sceneId);
    if (globalThis.game.user?.isGM !== true || !scene) return { placed: 0, missing: tokens.length };
    const loaded = await loadActors(tokens.map((t) => mobUuid(t.mobId)));
    const actors = new Map();
    for (const [uuid, doc] of loaded) {
      const actor = await worldActorOf(doc);
      if (actor) actors.set(uuid, actor);
    }
    const wanted = tokens.filter((t) => actors.has(mobUuid(t.mobId))).map((t) => ({ ...t, actor: actors.get(mobUuid(t.mobId)) }));
    let placed = 0;
    let failed = false;
    // Two calls, because `createActorTokens` takes one hidden state for all of its tokens.
    for (const hidden of [false, true]) {
      const group = wanted.filter((t) => t.hidden === hidden);
      if (!group.length) continue;
      const made = await createActorTokens(scene, group, group.map(({ x, y }) => ({ x, y })), { hidden });
      // The mark goes in the importer's own flag scope (6571 b); `createActorTokens` only stamps the system's, so it is set right after.
      // A token never stays without its mark (the next run would place it again): when the mark cannot be written, the tokens just made are deleted again and not counted.
      try {
        await scene.updateEmbeddedDocuments('Token', made.map((token, i) => ({ _id: token.id, [importerFlagPath(OFFICIAL_TOKEN_FLAG)]: group[i].key })));
        placed += made.length;
      } catch (err) {
        console.warn('Sprinter Module Transfer | The tokens could not be marked; they are taken off again:', err);
        failed = true;
        await scene.deleteEmbeddedDocuments('Token', made.map((token) => token.id)).catch((e) => console.warn('Sprinter Module Transfer | The unmarked tokens could not be removed:', e));
      }
    }
    return { placed, missing: tokens.length - wanted.length, failed };
  },
});
