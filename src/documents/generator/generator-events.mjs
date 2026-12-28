/**
 * src/documents/generator/generator-events.mjs
 * What turns a game moment into spawns (10.99 D3, D3.4): the engine takes plain events (`fire.mjs`), asks each armed generator's
 * trigger rows what it gets, and then either spawns (`spawnMode: 'auto'`, through `spawnFromGenerator`) or posts a GM card with
 * Spawn / Skip (`'ask'`). It also keeps a generator's lifetime: `caps.lifetimeRounds` counts rounds from the first round event it
 * saw and shuts the generator down. The caller has checked the user is the GM and the live flag; everything posted is whispered
 * to the GMs.
 */
import { generatorAllowance } from '../../data/rules/generator-rules.mjs';
import { generatorFireCounts } from '../../utils/generator/fire.mjs';
import { generatorConfigOf } from '../../utils/generator/generator-config.mjs';
import { withCardModel } from '../../utils/generator/generator-flags.mjs';
import { pixelsPerUnit } from '../../utils/area/region-shapes.mjs';
import { gmWhisper } from '../../utils/owner-recipients.mjs';
import { generatorAskHtml, generatorShutdownHtml } from '../../chat/generator-card.mjs';
import { spawnFromGenerator } from './spawn.mjs';
import { aliveSpawns, listGenerators, sceneOf } from './generator-scene.mjs';
import { tokenCentre } from './spawn-points.mjs';

/** The event kind of a GM's press ("Spawn now", `fire`): it never asks. */
const MANUAL_KIND = 'manual';
/** The event kind of a new combat round (Step 5 Clean Up). */
const ROUND_KIND = 'round';

const listOf = (coll) => (!coll ? [] : (Array.isArray(coll.contents) ? coll.contents : Array.from(coll.values?.() ?? coll)));

/** The name a generator's `actor` source would give its spawns, for the ask card; '' for a table or an unknown actor. */
async function producedName(produce) {
  if (produce.mode !== 'actor' || !produce.uuid) return '';
  try { return String((await globalThis.fromUuid?.(produce.uuid))?.name ?? ''); } catch { return ''; }
}

/** The ask card: what the generator would spawn, the caps, and its Spawn / Skip buttons. */
async function postAskCard(token, config, scene, { want, reason }) {
  const allowance = generatorAllowance({ want, alive: aliveSpawns(scene, { generator: token.uuid }).length, spawned: config.state.spawned, caps: config.caps });
  const name = await producedName(config.produce);
  const model = {
    generator: token.uuid, name: token.name ?? token.actor?.name ?? '', scene: scene.id, names: name ? [name] : [], tokenIds: [], reason,
    over: allowance.over, capReasons: allowance.reasons, ruleBreak: false, arrival: '', ask: 'pending', want, allowed: allowance.allowed
  };
  await globalThis.ChatMessage.create(withCardModel({ whisper: gmWhisper(), content: generatorAskHtml(model) }, model));
}

/**
 * Keep the generator's lifetime for a `round` event: record the round it was first seen in and, once `lifetimeRounds` rounds
 * have passed since, shut it down (`state.armed` false) and say so. Returns true when the generator has shut down.
 */
async function keepLifetime(token, config, scene, round) {
  const first = config.state.firstRound || round;
  const rounds = config.caps.lifetimeRounds;
  const expired = rounds > 0 && round - first >= rounds;
  const patch = {};
  if (!config.state.firstRound) patch['system.generator.state.firstRound'] = round;
  if (expired) patch['system.generator.state.armed'] = false;
  if (Object.keys(patch).length) await token.actor.update(patch);
  if (expired) {
    const name = token.name ?? token.actor?.name ?? '';
    await globalThis.ChatMessage.create({ whisper: gmWhisper(), content: generatorShutdownHtml({ name, rounds }) });
  }
  return expired;
}

/**
 * Run events against the armed generators on some scenes: each generator's rows are summed over the events, then it spawns (or asks)
 * once. A Dead generator, a disarmed one and one with nothing to spawn are skipped.
 * @param {import('../../utils/generator/fire.mjs').GeneratorEvent[]} events
 * @param {{ scenes?: object[] }} [options] the scenes whose generators are asked; default each event's own scene
 * @returns {Promise<Array<{ generator: string, count: number, mode: 'spawned'|'asked'|'shutdown', tokenIds: string[], over: number }>>}
 */
export async function evaluateGeneratorEvents(events, { scenes } = {}) {
  const list = (Array.isArray(events) ? events : []).filter((event) => event && typeof event === 'object' && event.kind);
  const asked = scenes ?? [...new Set(list.map((event) => sceneOf(event.scene)).filter(Boolean))];
  const results = [];
  for (const scene of asked) {
    const grid = Number(scene.grid?.size) || Number(globalThis.canvas?.grid?.size) || 0;
    for (const entry of listGenerators(scene)) {
      if (!entry.armed || entry.dead) continue;
      const { token } = entry;
      const config = generatorConfigOf(token.actor.system);
      let firstRound = config.state.firstRound;
      const fires = [];
      for (const event of list) {
        if (event.kind === ROUND_KIND && Number.isFinite(Number(event.round))) {
          // A stored first round later than this round is left over from an earlier fight: the lifetime starts again here
          if (firstRound > Number(event.round)) firstRound = 0;
          if (await keepLifetime(token, { ...config, state: { ...config.state, firstRound } }, scene, Number(event.round))) {
            results.push({ generator: token.uuid, count: 0, mode: 'shutdown', tokenIds: [], over: 0 });
            fires.length = 0;
            break;
          }
          firstRound ||= Number(event.round);
        }
        const ctx = { generatorUuid: token.uuid, key: config.key, scene: scene.id, at: tokenCentre(token, grid), pixelsPerFoot: pixelsPerUnit(scene), round: Number(event.round) || 0, firstRound };
        fires.push(...generatorFireCounts(config.triggers, event, ctx).fires);
      }
      const count = fires.reduce((sum, fire) => sum + fire.count, 0);
      if (count <= 0) continue;
      const reason = fires[0].reason;
      if (config.spawnMode === 'ask' && !list.every((event) => event.kind === MANUAL_KIND)) {
        await postAskCard(token, config, scene, { want: count, reason });
        results.push({ generator: token.uuid, count, mode: 'asked', tokenIds: [], over: 0 });
        continue;
      }
      const made = await spawnFromGenerator(token, { count, reason });
      results.push({ generator: token.uuid, count, mode: 'spawned', tokenIds: made?.tokenIds ?? [], over: made?.over ?? 0 });
    }
  }
  return results;
}

/** The generator token of a uuid, or null when it is not a mob generator's token. */
async function generatorTokenOf(ref) {
  const token = typeof ref === 'string' ? await globalThis.fromUuid?.(ref) : ref;
  return token?.actor && token?.parent ? token : null;
}

/**
 * The GM's press ("Spawn now", `game.cog.generators.fire`): spawns `count` mobs at once, asking nothing but the cap's Rule Break.
 * With no `count` it takes the sum of the generator's `manual` rows, else 1. It does not check `armed`: the press is the GM's choice.
 * @param {object|string} tokenRef a generator TokenDocument or its uuid
 * @param {{ count?: number }} [options]
 * @returns {Promise<{ tokenIds: string[], over: number, ruleBreak: boolean, missing: number }|null>} null when the token is not a generator
 */
export async function fireGenerator(tokenRef, { count } = {}) {
  const token = await generatorTokenOf(tokenRef);
  if (!token) return null;
  const config = generatorConfigOf(token.actor.system);
  const asked = Math.trunc(Number(count));
  const wanted = Number.isFinite(asked) && asked > 0
    ? asked
    : (generatorFireCounts(config.triggers, { kind: MANUAL_KIND, scene: token.parent.id }, { generatorUuid: token.uuid, scene: token.parent.id, at: { x: 0, y: 0 }, pixelsPerFoot: 1 }).total || 1);
  return spawnFromGenerator(token, { count: wanted, reason: MANUAL_KIND });
}

/** Every scene of the world that holds a generator token (a floor-wide kill row reads deaths from other scenes). */
export function scenesWithGenerators() {
  return listOf(globalThis.game?.scenes).filter((scene) => listGenerators(scene).length > 0);
}

/**
 * A combat ended: the generators on its scene start their lifetime again with the next combat.
 * @param {object} scene
 */
export async function clearGeneratorLifetimes(scene) {
  for (const { token } of listGenerators(scene)) {
    if (generatorConfigOf(token.actor.system).state.firstRound) await token.actor.update({ 'system.generator.state.firstRound': 0 });
  }
}
