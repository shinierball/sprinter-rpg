/**
 * The writer of light-gated debuffs' Paused state. A debuff with a light gate is paused when its bearer's light leaves the
 * gate's bands and unpaused when it returns, so its stat rows, tags and round damage follow the light together. The verdicts are
 * `light-gate-state.mjs`'s; this reads the bearer's band, writes the crossings and picks which token judges a linked actor.
 * The caller (the GM's hooks, the Clean Up tick) decides whether the sync runs at all.
 */
import { tokenLightBand } from '../../utils/attack/situation-marks.mjs';
import { LIGHT_SYNC_OPTION, knownLightGate, lightSyncUpdate, lightClaimRelease } from '../../utils/effects/light-gate-state.mjs';
import { runKeyed } from '../../utils/keyed-queue.mjs';

const gatedDebuffs = (actor) => Array.from(actor?.items ?? []).filter((item) => item?.type === 'debuff' && knownLightGate(item));
const byId = (a, b) => String(a.id).localeCompare(String(b.id));
const sameToken = (a, b) => Boolean(a) && Boolean(b) && a.id === b.id && a.parent?.id === b.parent?.id;

/**
 * The one token that judges a linked actor's light, so two tokens on two scenes cannot flap between bands: its token in the
 * active combat, else its token on the active scene, else its lowest-id token on the lowest-id scene that holds one. An
 * unlinked token's actor is its own token.
 * @param {Actor} actor
 * @returns {TokenDocument|null}
 */
export function lightTokenOf(actor) {
  if (!actor) return null;
  if (actor.isToken) return actor.token ?? null;
  const combatant = Array.from(globalThis.game?.combat?.combatants ?? []).find((c) => c.actor?.id === actor.id || c.actorId === actor.id);
  if (combatant?.token) return combatant.token;
  const own = (scene) => Array.from(scene?.tokens ?? []).filter((t) => t.actorLink && t.actorId === actor.id).sort(byId)[0] ?? null;
  const active = own(globalThis.game?.scenes?.active);
  if (active) return active;
  for (const scene of Array.from(globalThis.game?.scenes ?? []).sort(byId)) {
    const found = own(scene);
    if (found) return found;
  }
  return null;
}

/**
 * Write the crossings of every gated debuff on an actor for the band its token stands in now. Nothing is written when no
 * verdict crossed, or when the band is unknown (the last known state stands).
 * @param {Actor} actor
 * @param {TokenDocument|null} token
 * @returns {Promise<void>}
 */
export function syncLightGates(actor, token) {
  if (!actor || !token || !gatedDebuffs(actor).length) return Promise.resolve();
  return runKeyed(`light-sync:${actor.uuid ?? actor.id}`, async () => {
    const band = tokenLightBand(token);
    const updates = gatedDebuffs(actor).map((item) => lightSyncUpdate(item, band)).filter(Boolean);
    if (updates.length) await actor.updateEmbeddedDocuments('Item', updates, { [LIGHT_SYNC_OPTION]: true });
  });
}

/**
 * Sync every actor on a scene that carries a gated debuff. A linked actor is judged only through `lightTokenOf`.
 * @param {Scene} scene
 * @returns {Promise<void>}
 */
export async function sweepSceneLightGates(scene) {
  for (const token of Array.from(scene?.tokens ?? [])) {
    const actor = token.actor;
    if (!actor || !gatedDebuffs(actor).length) continue;
    if (!actor.isToken && !sameToken(lightTokenOf(actor), token)) continue;
    await syncLightGates(actor, token);
  }
}

/**
 * A hand change to a debuff's Paused switch takes the pause back from the light (it was the light's, now it is somebody's):
 * the mark stops claiming it. One flag-only write carrying the sync's own option.
 * @param {Item} item the debuff, already changed
 * @returns {Promise<void>}
 */
export async function releaseLightClaim(item) {
  const update = lightClaimRelease(item);
  if (!update || !item.parent) return;
  await runKeyed(`light-sync:${item.parent.uuid ?? item.parent.id}`, () => item.parent.updateEmbeddedDocuments('Item', [update], { [LIGHT_SYNC_OPTION]: true }));
}
