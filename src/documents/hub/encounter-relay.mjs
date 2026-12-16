/**
 * src/documents/hub/encounter-relay.mjs
 * The `encounter` Region behavior's move handler and its GM relay (10.78f, D10). A player's crawler token moves in: that
 * player's client asks the active GM (relay action `hubEncounter`); the GM's client stamps `firedAt` and whispers every GM a
 * card with a "Run scenario" button. The move itself places nothing.
 */
import { dispatchRelay, registerRelayAction } from '../../utils/gm-relay.mjs';
import { runKeyed } from '../../utils/keyed-queue.mjs';
import { gmWhisper } from '../../utils/owner-recipients.mjs';
import { parseHubTag } from '../../data/tag-vocabulary.mjs';
import { encounterCardHtml } from '../../chat/hub-card.mjs';
import { findHub } from './find.mjs';

const RELAY_ACTION_HUB_ENCOUNTER = 'hubEncounter';
/** The Region behavior type of `models/region-behaviors/encounter-behavior.mjs` (spelled here: that module imports this one). */
const ENCOUNTER_BEHAVIOR_TYPE = 'encounter';

/**
 * Every client runs this on `tokenMoveIn`; only the mover's client, for a crawler token, and only while the encounter is armed, asks.
 * @param {object} event the Region event (`event.data.token`, `event.user`)
 * @param {object} behavior the RegionBehavior document
 */
export async function onEncounterTokenMoveIn(event, behavior) {
  const sys = behavior?.system;
  const token = event?.data?.token;
  if (!sys || !token || token.actor?.type !== 'crawler' || event.user?.isSelf !== true) return;
  if (sys.once === true && Number(sys.firedAt) > 0) return;
  await dispatchRelay(RELAY_ACTION_HUB_ENCOUNTER, { behaviorUuid: behavior.uuid, tokenUuid: token.uuid });
}

/** The hub page and the scenario row a behavior names, or null for each that no longer exists. */
function target(sys) {
  const parsed = parseHubTag(String(sys?.hub ?? ''));
  const found = parsed ? findHub(parsed.kind, parsed.key) : null;
  const scenario = (Array.isArray(found?.page?.system?.scenarios) ? found.page.system.scenarios : []).find((row) => row?.id === sys?.scenario) ?? null;
  return { found, scenario };
}

registerRelayAction(RELAY_ACTION_HUB_ENCOUNTER, {
  authorize: (payload, user) => {
    const token = globalThis.fromUuidSync?.(String(payload?.tokenUuid ?? ''));
    if (!token?.actor?.testUserPermission?.(user, 'OWNER')) return false;
    // The uuid must be an encounter behavior, and the token on the scene of its Region
    const behavior = globalThis.fromUuidSync?.(String(payload?.behaviorUuid ?? ''));
    const sceneId = behavior?.parent?.parent?.id;
    return behavior?.type === ENCOUNTER_BEHAVIOR_TYPE && Boolean(sceneId) && token.parent?.id === sceneId;
  },
  // One at a time per behavior: tokens moved in together would each read `firedAt` before the first stamp landed
  apply: (payload) => runKeyed(`encounter:${payload?.behaviorUuid}`, async () => {
    const behavior = await globalThis.fromUuid?.(String(payload?.behaviorUuid ?? ''));
    const token = await globalThis.fromUuid?.(String(payload?.tokenUuid ?? ''));
    const sys = behavior?.system;
    if (!sys || !token) return false;
    if (sys.once === true && Number(sys.firedAt) > 0) return false;
    await behavior.update({ 'system.firedAt': Date.now() });
    const { found, scenario } = target(sys);
    await globalThis.ChatMessage.create({
      content: encounterCardHtml({
        hubName: String(found?.journal?.name ?? ''),
        scenario: String(scenario?.name ?? ''),
        tokenName: String(token.name ?? token.actor?.name ?? ''),
        ...(found && scenario ? { hub: String(sys.hub), scenarioId: String(scenario.id) } : {})
      }),
      whisper: gmWhisper(),
      speaker: { alias: 'Dungeon Grinding Master' }
    });
    return true;
  })
});
