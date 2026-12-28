/**
 * src/documents/generator/spawn.mjs
 * Spawning for mob generators (10.99 D3.4, D4, D9): a generator token (or an inline source with no body) produces `count` mobs
 * within its caps, stands them on free cells (its spawn zone first), puts them in the scene's running combat at once and posts a
 * GM-only summary card. Only the GM writes; a player's call is relayed and refused. A cap is shown, never hidden: what the caps
 * refuse comes back as `over` and, on the card, behind a Rule Break button; a manual spawn past a cap asks the Rule Break first.
 */
import { createActorTokens, dispositionOf } from '../hub/place.mjs';
import { loadActors, worldActorOf } from '../combat/sim/sim-session.mjs';
import { currentStepDefinition } from '../combat/steps.mjs';
import { combatSceneOf } from '../combat/combat-scene.mjs';
import { generatorAllowance } from '../../data/rules/generator-rules.mjs';
import { generatorConfigOf, isGeneratorActor } from '../../utils/generator/generator-config.mjs';
import { withCardModel, spawnFlagFields } from '../../utils/generator/generator-flags.mjs';
import { firstScalar } from '../../utils/first-scalar.mjs';
import { confirmRuleBreak } from '../../utils/rule-break.mjs';
import { runKeyed } from '../../utils/keyed-queue.mjs';
import { registerRelayAction, requestRelay } from '../../utils/gm-relay.mjs';
import { gmWhisper } from '../../utils/owner-recipients.mjs';
import { localiseKey } from '../../utils/lang-text.mjs';
import { generatorSummaryHtml } from '../../chat/generator-card.mjs';
import { aliveSpawns, sceneOf } from './generator-scene.mjs';
import { spawnPoints, tokenCentre } from './spawn-points.mjs';

/** The relay action a player's `spawn` call goes through; it authorizes GMs only. */
const GENERATOR_SPAWN_RELAY = 'generatorSpawn';

/** The reason of a spawn the GM pressed for: past a cap it asks the Rule Break before spawning. */
const MANUAL_REASON = 'manual';

const text = (value) => String(firstScalar(value, '') ?? '').trim();

/** How many a caller asked for: a whole number, 1 when blank. */
const wholeCount = (value) => Math.max(0, Math.trunc(Number(firstScalar(value, 1))) || 0);

/** The tag ids a caller asked for: each read as a scalar, trimmed, blanks and repeats dropped. */
const cleanTags = (tags) => [...new Set((Array.isArray(tags) ? tags : []).map(text).filter(Boolean))];

/** The scene's combat that has started (round 1 or later), or null. */
function startedCombatOn(scene) {
  return Array.from(globalThis.game?.combats ?? []).find((combat) => combatSceneOf(combat)?.id === scene.id && Number(combat.round) >= 1) ?? null;
}

/** Whether a loaded document is an Actor (it makes tokens): an Item or a RollTable in an actor field is not. */
const isActorDoc = (doc) => typeof doc?.getTokenDocument === 'function';

/**
 * What a source produces, `count` times: one Actor by uuid, or one Actor per draw of a RollTable whose results are Actors. A
 * compendium actor is imported once. An actor that cannot be found counts in `missing`.
 * @returns {Promise<{ actors: object[], missing: number }>}
 */
async function producedActors(produce, count) {
  const actors = [];
  if (produce.mode === 'table') {
    const table = (await loadActors([produce.tableUuid])).get(produce.tableUuid);
    const made = new Map();
    for (let n = 0; n < count; n += 1) {
      const uuid = text((await table?.draw?.({ displayChat: false }))?.results?.[0]?.documentUuid);
      if (!uuid) continue;
      if (!made.has(uuid)) made.set(uuid, await worldActorOf((await loadActors([uuid])).get(uuid)));
      if (isActorDoc(made.get(uuid))) actors.push(made.get(uuid));
    }
  } else {
    const actor = await worldActorOf((await loadActors([produce.uuid])).get(produce.uuid));
    if (isActorDoc(actor)) for (let n = 0; n < count; n += 1) actors.push(actor);
  }
  return { actors, missing: count - actors.length };
}

/**
 * Every kind of mob a generator can make, without drawing or importing: its one Actor, or each Actor a RollTable's results name.
 * What a Mob Stream riding the generator is judged on (a boss, a deeper Floor) and named after.
 * @param {string} generatorUuid a generator token's uuid
 * @returns {Promise<{ name: string, mode: string, actors: object[] }|null>} null when the token is not a generator
 */
export async function generatedKinds(generatorUuid) {
  const token = await globalThis.fromUuid?.(text(generatorUuid));
  if (!isGeneratorActor(token?.actor)) return null;
  const { produce } = generatorConfigOf(token.actor.system);
  const name = text(token.name ?? token.actor.name);
  if (produce.mode !== 'table') {
    const actor = (await loadActors([produce.uuid])).get(produce.uuid);
    return { name, mode: 'actor', actors: isActorDoc(actor) ? [actor] : [] };
  }
  const table = (await loadActors([produce.tableUuid])).get(produce.tableUuid);
  const uuids = Array.from(table?.results?.contents ?? table?.results ?? []).map((result) => text(result?.documentUuid)).filter(Boolean);
  const loaded = await loadActors(uuids);
  return { name, mode: 'table', actors: [...new Set(uuids)].map((uuid) => loaded.get(uuid)).filter(isActorDoc) };
}

/** Draw the summary card (GM-only) and return its message. */
function postSummary(model) {
  return globalThis.ChatMessage.create(withCardModel({ whisper: gmWhisper(), content: generatorSummaryHtml(model) }, model));
}

/**
 * The shared body of a spawn: the cap answer, the actors, the points, the tokens, the combat join and the card.
 * @param {object} scene
 * @param {object} run `{ produce, side, hidden, caps, spawned, alive, key, generator, name, anchor, count, options }`
 * @returns {Promise<{ tokenIds: string[], over: number, ruleBreak: boolean, missing: number }>}
 */
async function spawnOn(scene, run) {
  const { produce, caps, options } = run;
  const asked = run.count;
  const allowance = generatorAllowance({ want: asked, alive: run.alive, spawned: run.spawned, caps });
  let wanted = allowance.allowed;
  let ruleBreak = false;
  if (allowance.over > 0 && (options.ruleBreak === true || options.reason === MANUAL_REASON)) {
    const reasons = allowance.reasons.map((id) => localiseKey(`COG.MobGenerator.Cap.${id}`)).join(', ');
    const answer = await confirmRuleBreak({
      title: localiseKey('COG.MobGenerator.Cap.Title'),
      message: localiseKey('COG.MobGenerator.Cap.Ask', { name: run.name, over: allowance.over, caps: reasons }),
      options: { ruleBreak: options.ruleBreak === true, interactive: options.interactive }
    });
    if (answer.confirmed) { wanted = asked; ruleBreak = true; }
  }
  const { actors, missing } = await producedActors(produce, wanted);
  const grid = Number(scene.grid?.size) || Number(globalThis.canvas?.grid?.size) || 0;
  const points = spawnPoints(scene, { anchor: run.anchor(grid), zone: produce.zone, widths: actors.map((actor) => Number(actor.prototypeToken?.width) || 1) });
  const combat = startedCombatOn(scene);
  const round = combat ? Number(combat.round) : 0;
  const tags = cleanTags(options.tags);
  const created = await createActorTokens(scene, actors.map((actor) => ({ actor })), points, {
    hidden: run.hidden,
    dispositionOf: () => run.disposition,
    flagsOf: () => spawnFlagFields({ generator: run.generator, key: run.key, round, ruleBreak }),
    tagsOf: () => tags
  });
  const tokenIds = created.map((token) => token.id);
  let arrival = '';
  if (combat && created.length) {
    // The new mobs are in the tracker and targetable now, and act from the next round's Step 1 (a hidden token's combatant is hidden too)
    await combat.createEmbeddedDocuments('Combatant', created.map((token) => ({ tokenId: token.id, sceneId: scene.id, actorId: token.actorId, hidden: token.hidden === true })));
    arrival = currentStepDefinition(combat)?.shortLabel ?? String(round);
  }
  if (created.length) await run.countSpawned?.(created.length);
  const over = ruleBreak ? 0 : allowance.over;
  if (options.quiet !== true) {
    await postSummary({
      generator: run.generator, name: run.name || actors[0]?.name || '', scene: scene.id, names: created.map((token) => token.name ?? actors[0]?.name ?? ''), tokenIds,
      reason: text(options.reason), over, capReasons: allowance.reasons, ruleBreak, arrival, missing
    });
  }
  return { tokenIds, over, ruleBreak, missing };
}

/**
 * Spawn from a generator token: its `produce`, caps, zone and spawn count in `system.generator`. Null when the token is not a
 * generator. The caller has checked the user is the GM.
 * @param {object} token the generator's TokenDocument
 * @param {{ count?: number, reason?: string, ruleBreak?: boolean, tags?: string[], quiet?: boolean, interactive?: boolean }} [options]
 * @returns {Promise<{ tokenIds: string[], over: number, ruleBreak: boolean, missing: number }|null>}
 */
export function spawnFromGenerator(token, options = {}) {
  // One spawn of a generator at a time: a round's spawn, a death's and a Spawn press read its alive count, spawned total and free
  // cells afresh, after the one before has written its tokens and its total
  return runKeyed(`generator-spawn:${token?.uuid ?? ''}`, () => spawnFromGeneratorNow(token, options));
}

async function spawnFromGeneratorNow(token, options) {
  const actor = token?.actor;
  const scene = token?.parent;
  if (!isGeneratorActor(actor) || !scene) return null;
  const config = generatorConfigOf(actor.system);
  return spawnOn(scene, {
    produce: config.produce, caps: config.caps, spawned: config.state.spawned, alive: aliveSpawns(scene, { generator: token.uuid }).length,
    key: config.key, generator: token.uuid, name: token.name ?? actor.name ?? '', hidden: token.hidden === true, disposition: token.disposition,
    anchor: (grid) => tokenCentre(token, grid), count: wholeCount(options.count),
    countSpawned: (n) => actor.update({ 'system.generator.state.spawned': config.state.spawned + n }), options
  });
}

/** A source with no body: `{ produce, side, caps, key }` stood at `at` (or in `produce.zone`) on `scene`. Its `budget` caps this call alone. */
async function spawnInline(source, options) {
  const scene = sceneOf(options.scene);
  const at = options.at && Number.isFinite(Number(options.at.x)) ? { x: Number(options.at.x), y: Number(options.at.y) } : null;
  const produce = { mode: text(source.produce?.mode) === 'table' ? 'table' : 'actor', uuid: text(source.produce?.uuid), tableUuid: text(source.produce?.tableUuid), zone: text(source.produce?.zone) };
  if (!scene || (!at && !produce.zone)) return null;
  const key = text(source.key);
  const caps = { maxAlive: Number(source.caps?.maxAlive) || 0, budget: Number(source.caps?.budget) || 0 };
  return spawnOn(scene, {
    produce, caps, spawned: 0, alive: aliveSpawns(scene, { key }).length, key, generator: '', name: '', hidden: false, disposition: dispositionOf(source.side),
    anchor: () => at ?? { x: 0, y: 0 }, count: wholeCount(options.count), options
  });
}

/** Spawn on this client, which is the GM's. */
async function spawnHere(source, options) {
  const resolved = typeof source === 'string' ? await globalThis.fromUuid?.(source) : source;
  if (resolved?.produce && typeof resolved.produce === 'object' && !resolved.actor) return spawnInline(resolved, options);
  return resolved?.actor ? spawnFromGenerator(resolved, options) : null;
}

/** The plain-data form of a call, for the relay: documents become ids and uuids. */
function relayPayload(source, options) {
  const scene = options.scene && typeof options.scene === 'object' ? options.scene.id : options.scene;
  const { interactive, ...rest } = options;
  return { source: typeof source === 'string' || !source?.uuid ? source : source.uuid, options: { ...rest, scene } };
}

registerRelayAction(GENERATOR_SPAWN_RELAY, {
  authorize: (payload, user) => user?.isGM === true,
  apply: (payload) => spawnHere(payload?.source, payload?.options ?? {})
});

/**
 * Spawn `count` mobs from a generator token (its produce, placement, caps and card) or from an inline source with no body.
 * GM only: a player's call goes through the GM relay, which refuses it. A spawn is manual when `reason` is `'manual'`: past a cap
 * it asks the Rule Break first; any other reason spawns what the caps allow and reports the rest as `over`.
 * @param {object|string} source a generator TokenDocument or its uuid, or `{ produce: { mode, uuid?, tableUuid?, zone? }, side?, caps?: { maxAlive?, budget? }, key? }`
 * @param {{ count?: number, scene?: object|string, at?: { x: number, y: number }, reason?: string, ruleBreak?: boolean, tags?: string[], quiet?: boolean, interactive?: boolean }} [options]
 *   `scene` and `at` (or `produce.zone`) place an inline source; `tags` are added to each token's own tags in the create call; `quiet` posts no card
 * @returns {Promise<{ tokenIds: string[], over: number, ruleBreak: boolean, missing: number }|null>} null when the source is not a generator or the call was refused
 */
export async function spawn(source, options = {}) {
  if (globalThis.game?.user?.isGM === true) return spawnHere(source, options);
  globalThis.ui?.notifications?.warn?.(localiseKey('COG.MobGenerator.GmOnly'));
  const reply = await requestRelay(GENERATOR_SPAWN_RELAY, relayPayload(source, options));
  return reply.ok ? (reply.result ?? null) : null;
}
