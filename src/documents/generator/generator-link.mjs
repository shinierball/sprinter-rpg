/**
 * The `generatorLink` Region behaviour at work (10.99 D6). A Region with role `switch` is listed in the Search window ("Throw switch"):
 * pressing it shuts off every armed generator on the scene that carries the same `key` and a `switch` disarm row, written on the active
 * GM's client (a player's press is relayed). A Region with role `trigger` makes a crawler-side token moving in emit an `enter` event with
 * the Region's key, once per token per `TRAP_SPRING_WINDOW_MS`; the generator engine (`game.cog.generators.emit`) gives each generator
 * with a matching `enter` row its spawns. Who counts is the trap's rule for the player's side (`springsFor`, mobs never).
 */
import { langText } from '../../utils/lang-text.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { firstScalar } from '../../utils/first-scalar.mjs';
import { registerRelayAction, requestRelay, isActiveGM } from '../../utils/gm-relay.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { isMarkerActor } from '../../utils/area/marker.mjs';
import { obstaclesNear } from '../../utils/obstacle/obstacles-in-reach.mjs';
import { registerSearchRow } from '../../utils/obstacle/search-rows.mjs';
import { regionVisibility } from '../../utils/obstacle/region-data.mjs';
import { generatorConfigOf } from '../../utils/generator/generator-config.mjs';
import { SEARCH_REACH_FEET } from '../../data/rules/detect-rules.mjs';
import { springsFor, TRAP_SPRING_WINDOW_MS } from '../../data/rules/trap-rules.mjs';
import { GENERATOR_LINK_BEHAVIOR_TYPE, GENERATOR_ENTER_EVENT, GENERATOR_SWITCH_DISARM } from '../../data/rules/generator-rules.mjs';
import { userOwnsActor } from '../actor/personal-space-links.mjs';
import { listGenerators } from './generator-scene.mjs';
import { setGeneratorArmed, offerGeneratorRemove } from './generator-disarm.mjs';

const text = langText({
  'COG.Generator.Link.Thrown': '{name} throws the switch.',
  'COG.Generator.Link.Disarmed': '{name} is disarmed.'
});

/** The relay action of a switch press, and the id of the Search row. */
const SWITCH_RELAY = 'generatorSwitch';
const THROW_ROW = 'throw-switch';

const resolveDoc = (uuid) => {
  if (!uuid || typeof uuid !== 'string') return null;
  try { return globalThis.fromUuidSync?.(uuid) ?? null; } catch { return null; }
};

const keyOf = (behavior) => String(firstScalar(behavior?.system?.key, '') ?? '').trim();
const isRole = (behavior, role) => behavior?.type === GENERATOR_LINK_BEHAVIOR_TYPE && behavior.system?.role === role;
const sceneOfBehavior = (behavior) => behavior?.parent?.parent ?? null;

/** Whether a generator's config carries a `switch` disarm row: the opt-in to being shut off by a linked switch. */
const hasSwitchRow = (config) => config.disarms.some((row) => row.kind === GENERATOR_SWITCH_DISARM);

/**
 * The armed generators a switch shuts off: on the switch's scene, the same non-empty key, a `switch` disarm row.
 * @param {object} behavior the `generatorLink` RegionBehavior
 * @returns {object[]} generator TokenDocuments
 */
export function switchedGenerators(behavior) {
  const key = keyOf(behavior);
  const scene = sceneOfBehavior(behavior);
  if (!key || !scene) return [];
  return listGenerators(scene).filter((entry) => {
    if (!entry.armed || entry.dead || entry.key !== key) return false;
    return hasSwitchRow(generatorConfigOf(entry.token.actor.system));
  }).map((entry) => entry.token);
}

/**
 * Throw a switch on the active GM's client: shut off each armed generator it reaches and post one line to the table.
 * @param {object} behavior the `generatorLink` RegionBehavior (role `switch`)
 * @param {object} actor the crawler who pressed it
 * @returns {Promise<string[]>} the names of the generators shut off
 */
async function applySwitch(behavior, actor) {
  if (!isRole(behavior, 'switch')) return [];
  const tokens = switchedGenerators(behavior);
  for (const token of tokens) await setGeneratorArmed(token, false);
  const names = tokens.map((token) => token.name || token.actor?.name || '');
  if (tokens.length) {
    const lines = [text('COG.Generator.Link.Thrown', { name: actor?.name ?? '' }), ...names.map((name) => text('COG.Generator.Link.Disarmed', { name }))];
    await globalThis.ChatMessage?.create?.({ content: lines.map((line) => `<p>${escapeAttr(line)}</p>`).join('') });
    for (const token of tokens) await offerGeneratorRemove(token);
  }
  return names;
}

registerRelayAction(SWITCH_RELAY, {
  authorize(payload, requester) {
    const actor = resolveActorByUuid(String(firstScalar(payload?.actorUuid, '') ?? ''));
    return Boolean(actor) && isRole(resolveDoc(String(firstScalar(payload?.behaviorUuid, '') ?? '')), 'switch') && userOwnsActor(actor, requester);
  },
  async apply(payload) {
    const actor = resolveActorByUuid(String(firstScalar(payload?.actorUuid, '') ?? ''));
    const behavior = resolveDoc(String(firstScalar(payload?.behaviorUuid, '') ?? ''));
    return applySwitch(behavior, actor);
  }
});

/**
 * A crawler throws a switch: written on the GM's client, relayed from a player's.
 * @param {object} actor
 * @param {object} behavior the `generatorLink` RegionBehavior
 * @returns {Promise<string[]|null>} the generators shut off; null when no GM could be reached
 */
export async function throwSwitch(actor, behavior) {
  const reply = await requestRelay(SWITCH_RELAY, { actorUuid: actor.uuid, behaviorUuid: behavior.uuid });
  return reply?.ok ? (reply.result ?? []) : null;
}

/** The tokens that moved in recently, per behaviour: one `enter` per token per window. */
const recentEnters = new Map();

/**
 * A token moved into a `generatorLink` Region (every client sees the event). On the active GM's client, a `trigger` Region with a key,
 * entered by a crawler-side token, emits one `enter` event per token per window.
 * @param {{ data?: { token?: object }, user?: { id?: string } }} event
 * @param {object} behavior the `generatorLink` RegionBehavior
 * @param {{ now?: number }} [options]
 * @returns {Promise<boolean>} whether an event was emitted
 */
export async function onGeneratorLinkMoveIn(event, behavior, { now = Date.now() } = {}) {
  const token = event?.data?.token;
  const actor = token?.actor;
  const key = keyOf(behavior);
  const scene = sceneOfBehavior(behavior);
  if (!isRole(behavior, 'trigger') || !key || !scene || !actor || !isActiveGM()) return false;
  if (!springsFor(actor.type, { springsOnMobs: false }, { actorUuid: actor.uuid, isMarker: isMarkerActor(actor) })) return false;
  const stamp = `${behavior.uuid}|${token.uuid}`;
  if (now - (recentEnters.get(stamp) ?? -Infinity) < TRAP_SPRING_WINDOW_MS) return false;
  recentEnters.set(stamp, now);
  await globalThis.game.cog.generators.emit({ kind: GENERATOR_ENTER_EVENT, scene: scene.id, regionKey: key, by: event.user?.id ?? '' });
  return true;
}

/** Register the Search window's "Throw switch" row. Called from `init`. */
export function registerGeneratorLink() {
  return registerSearchRow({
    id: THROW_ROW,
    label: 'COG.Generator.Link.Row',
    appliesTo: (target, ctx) => target.kind === 'switch' && isRole(target.doc, 'switch')
      && switchedGenerators(target.doc).length > 0
      && obstaclesNear(ctx.token, { feet: SEARCH_REACH_FEET }).switches.some((behavior) => behavior.uuid === target.uuid),
    run: (actor, target) => throwSwitch(actor, target.doc)
  });
}

/** Whether a switch's Region is hidden from players (GM-only visibility): the Search window lists it for the GM alone. */
export const isHiddenSwitch = (behavior) => behavior?.parent?.visibility === regionVisibility().GAMEMASTER;
