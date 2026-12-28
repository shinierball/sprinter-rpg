/**
 * The Mob Stream (house rule, "acceleration"): one mob kind arriving in waves while the stream runs, never enough at once for a
 * slaughter (`planStreamWave`, built on Table 49). A stream is a record on its scene; its Clean Up step plans a wave each round
 * and spawns it through the generators' `spawn()` (a hidden stream is an inline source, a stream on a visible generator rides
 * that token). Each arrival carries `mob.summoned` and `mob.stream`, so it gives no experience and drops no loot, and the cards
 * are whispered to the GMs only. Nothing here blocks: a stage with no stream, a boss and a Next wave past the field's cap each
 * ask a Rule Break and go on when the GM confirms.
 */
import { spawn, generatedKinds } from '../generator/spawn.mjs';
import { aliveSpawns, listGenerators, sceneOf } from '../generator/generator-scene.mjs';
import { combatSceneOf } from '../combat/combat-scene.mjs';
import { loadActors } from '../combat/sim/sim-session.mjs';
import { partySizeNow } from '../hub/run-scenario.mjs';
import { isBossTags } from '../combat/sim/mob-pool.mjs';
import { currentImbalance } from '../../utils/imbalance/imbalance-setting.mjs';
import { planStreamWave } from '../../utils/imbalance/stream-pacing.mjs';
import { saveStreams, streamsOf } from '../../utils/imbalance/stream-flags.mjs';
import { imbalanceStageLabel } from '../../utils/imbalance/stage-text.mjs';
import { postMobStreamCard } from '../../chat/mob-stream-card.mjs';
import { MOB_SPEC_TAGS } from '../../data/mob-creation-rules.mjs';
import { MOB_STREAM_TAG } from '../../data/tag-vocabulary.mjs';
import { getCurrentFloor } from '../../utils/floor/current-floor.mjs';
import { runKeyed } from '../../utils/keyed-queue.mjs';
import { confirmRuleBreak, askOptions } from '../../utils/rule-break.mjs';
import { langText } from '../../utils/lang-text.mjs';
import { firstScalar } from '../../utils/first-scalar.mjs';

/** The band a stream runs at when the dial's stage has none (a Rule Break start). */
const STREAM_FALLBACK_BAND = 'strong';

/** The tags each arrival carries: summoned (out of a Boss's action count) and a stream arrival (no experience, no loot). */
const STREAM_TAGS = Object.freeze([MOB_SPEC_TAGS.summoned, MOB_STREAM_TAG]);

/** Why a stream stopped (the stop card words each). */
const STREAM_STOP = Object.freeze({ manual: 'manual', combat: 'combat', generator: 'generator', total: 'total' });

const KEY = 'COG.Imbalance.Stream';
const streamText = langText({
  [`${KEY}.GmOnly`]: 'Only the GM can start or stop a Mob Stream.',
  [`${KEY}.NoActor`]: 'The Mob Stream\'s mob could not be found.',
  [`${KEY}.Confirm.Title`]: 'Mob Stream',
  [`${KEY}.Confirm.NoStage`]: 'The System AI is only {stage}: no Mob Stream at this stage. Start one anyway as a Rule Break?',
  [`${KEY}.Confirm.Boss`]: '{name} is a boss; a Mob Stream of bosses is far past "more dangerous than intended". Start anyway as a Rule Break?',
  [`${KEY}.Confirm.Floor`]: '{name} is designed for a deeper Floor than this one. Start a Mob Stream of it anyway as a Rule Break?',
  [`${KEY}.Confirm.Field`]: 'The field already holds {alive} of {maxAlive} from this stream. Send another wave of {count} anyway as a Rule Break?'
});

const text = (value) => String(firstScalar(value, '') ?? '').trim();
const isGM = () => globalThis.game?.user?.isGM === true;

/** A fresh stream id. */
const newStreamId = () => `stream-${globalThis.foundry?.utils?.randomID?.() ?? Math.random().toString(36).slice(2, 10)}`;

/** The centre of a scene's canvas: where a stream with no zone and no generator stands its arrivals. */
function sceneCentre(scene) {
  const rect = scene?.dimensions?.sceneRect ?? { x: 0, y: 0, width: Number(scene?.width) || 0, height: Number(scene?.height) || 0 };
  return { x: Math.round(rect.x + rect.width / 2), y: Math.round(rect.y + rect.height / 2) };
}

/** How many of a stream's mobs stand on the scene and are not Dead. */
const aliveOfStream = (scene, stream) => aliveSpawns(scene, stream.generator ? { generator: stream.generator } : { key: stream.id }).length;

/** The source `spawn()` takes: the generator's token uuid, or an inline source keyed by the stream. */
const sourceOf = (stream) => stream.generator || { produce: { mode: 'actor', uuid: stream.actorUuid, zone: stream.zone }, side: 'hostile', caps: {}, key: stream.id };

/** Replace one stream's record on its scene. */
const saveOne = (scene, stream) => saveStreams(scene, streamsOf(scene).map((s) => (s.id === stream.id ? stream : s)));

/** The streams running on a scene, with how many of each stand on the field now. @param {object} [scene] @returns {Array<object>} */
export function runningStreams(scene = globalThis.canvas?.scene) {
  const found = sceneOf(scene);
  return found ? streamsOf(found).map((stream) => ({ ...stream, alive: aliveOfStream(found, stream) })) : [];
}

/**
 * Start a Mob Stream on a scene. GM only. Each rule the start goes past asks a Rule Break first (the dial's stage has no
 * stream, the mob is a boss, the mob is designed for a deeper Floor); one "no" and nothing is created.
 * @param {{ actorUuid: string, scene?: object|string, generatorUuid?: string, zone?: string, stopWithCombat?: boolean, totalCap?: number, ruleBreak?: boolean, interactive?: boolean }} start
 *   `generatorUuid` rides a visible generator token (its mob, its place); `ruleBreak` pre-confirms every ask; `totalCap` 0 is unending
 * @returns {Promise<object|null>} the stream's record, or null when nothing was created
 */
export async function startMobStream({ actorUuid, scene, generatorUuid = '', zone = '', stopWithCombat = true, totalCap = 0, ruleBreak = false, interactive } = {}) {
  if (!isGM()) {
    globalThis.ui?.notifications?.warn?.(streamText(`${KEY}.GmOnly`));
    return null;
  }
  const where = sceneOf(scene ?? globalThis.canvas?.scene);
  // A stream riding a generator is about what the generator makes (a table can make several kinds); the dialog's mob only otherwise
  const kinds = text(generatorUuid) ? await generatedKinds(generatorUuid) : null;
  const uuid = kinds ? text(kinds.actors[0]?.uuid) : text(actorUuid);
  const mobs = kinds ? kinds.actors : [uuid ? (await loadActors([uuid])).get(uuid) : null].filter(Boolean);
  if (!where || !mobs.length) {
    globalThis.ui?.notifications?.warn?.(streamText(`${KEY}.NoActor`));
    return null;
  }
  const streamName = kinds?.mode === 'table' ? kinds.name : text(mobs[0].name);
  const stage = currentImbalance().stage;
  const tagsOf = (mob) => (Array.isArray(mob.system?.tags) ? mob.system.tags.filter((tag) => typeof tag === 'string') : []);
  const asks = [];
  if (!stage.stream) asks.push(streamText(`${KEY}.Confirm.NoStage`, { stage: imbalanceStageLabel(stage) }));
  const boss = mobs.find((mob) => isBossTags(tagsOf(mob)));
  if (boss) asks.push(streamText(`${KEY}.Confirm.Boss`, { name: boss.name }));
  const deep = mobs.find((mob) => (Number(mob.system?.details?.designFloor) || 1) > getCurrentFloor());
  if (deep) asks.push(streamText(`${KEY}.Confirm.Floor`, { name: deep.name }));
  for (const message of asks) {
    const answer = await confirmRuleBreak({ title: streamText(`${KEY}.Confirm.Title`), message, options: askOptions({ ruleBreak, interactive }) });
    if (!answer.confirmed) return null;
  }
  const stream = {
    id: newStreamId(), actorUuid: uuid, name: streamName, band: stage.stream?.band ?? STREAM_FALLBACK_BAND, generator: text(generatorUuid), zone: text(zone),
    at: text(generatorUuid) || text(zone) ? null : sceneCentre(where), stopWithCombat: stopWithCombat !== false, totalCap, spawned: 0, ruleBreak: asks.length > 0
  };
  await saveStreams(where, [...streamsOf(where), stream]);
  const { maxAlive, perWave } = planStreamWave({ partySize: partySizeNow(), band: stream.band, alive: 0 });
  await postMobStreamCard({ kind: 'start', stream: stream.id, scene: where.id, name: stream.name, maxAlive, perWave, ruleBreak: stream.ruleBreak });
  return streamsOf(where).find((s) => s.id === stream.id) ?? null;
}

/**
 * Stop a stream: its record goes, so no later round spawns for it, and a stop card is whispered. A stream that is not running
 * stops nothing and posts nothing.
 * @param {object|string} scene
 * @param {string} streamId
 * @param {{ reason?: string }} [options] a `STREAM_STOP` value
 * @returns {Promise<boolean>} whether a running stream was stopped
 */
export async function stopMobStream(scene, streamId, { reason = STREAM_STOP.manual } = {}) {
  const where = sceneOf(scene);
  const stream = streamsOf(where).find((s) => s.id === streamId);
  if (!where || !stream) return false;
  await saveStreams(where, streamsOf(where).filter((s) => s.id !== streamId));
  await postMobStreamCard({ kind: 'stop', stream: stream.id, scene: where.id, name: stream.name, reason });
  return true;
}

/**
 * Spawn one wave of a stream. A round's wave is what `planStreamWave` allows (0 posts nothing); the GM's Next wave past the
 * field's cap asks a Rule Break and then sends a full wave. A total cap (when set) ends the stream when it is reached.
 * @param {object} scene
 * @param {object} stream a stream record
 * @param {{ reason: string, manual?: boolean, interactive?: boolean }} when `reason` is `round:<n>` or `manual`
 * @returns {Promise<{ spawned: number }>}
 */
export function sendStreamWave(scene, stream, options = {}) {
  // One wave of a stream at a time (a stream's key is taken before the generator's key it may ride, never the other way round)
  return runKeyed(`mob-stream:${stream?.id ?? ''}`, () => sendStreamWaveNow(scene, stream, options));
}

async function sendStreamWaveNow(scene, staleStream, { reason, manual = false, interactive }) {
  // The record is read again inside the key: a wave that ran meanwhile changed its total, or the stream was stopped
  const stream = streamsOf(scene).find((s) => s.id === staleStream.id);
  if (!stream) return { spawned: 0 };
  const plan = planStreamWave({ partySize: partySizeNow(), band: stream.band, alive: aliveOfStream(scene, stream) });
  const left = stream.totalCap > 0 ? Math.max(0, stream.totalCap - stream.spawned) : Infinity;
  let count = Math.min(plan.spawn, left);
  let ruleBreak = false;
  if (manual && count === 0 && left > 0 && plan.perWave > 0) {
    const answer = await confirmRuleBreak({
      title: streamText(`${KEY}.Confirm.Title`),
      message: streamText(`${KEY}.Confirm.Field`, { alive: aliveOfStream(scene, stream), maxAlive: plan.maxAlive, count: Math.min(plan.perWave, left) }),
      options: askOptions({ interactive })
    });
    if (!answer.confirmed) return { spawned: 0 };
    count = Math.min(plan.perWave, left);
    ruleBreak = true;
  }
  if (count <= 0) return { spawned: 0 };
  const made = await spawn(sourceOf(stream), { count, scene, at: stream.at ?? undefined, reason, ruleBreak, tags: [...STREAM_TAGS], quiet: true });
  const arrived = made?.tokenIds?.length ?? 0;
  if (!arrived) return { spawned: 0 };
  const updated = { ...stream, spawned: stream.spawned + arrived };
  await saveOne(scene, updated);
  await postMobStreamCard({
    kind: 'wave', stream: stream.id, scene: scene.id, name: stream.name, count: arrived, alive: aliveOfStream(scene, updated), maxAlive: plan.maxAlive, perWave: plan.perWave,
    ruleBreak
  });
  if (updated.totalCap > 0 && updated.spawned >= updated.totalCap) await stopMobStream(scene, stream.id, { reason: STREAM_STOP.total });
  return { spawned: arrived };
}

/** Whether a stream on a visible generator may go on: its token is on the scene, armed and not Dead. */
function generatorHolds(scene, stream) {
  if (!stream.generator) return true;
  const row = listGenerators(scene).find((entry) => entry.token.uuid === stream.generator);
  return Boolean(row) && row.armed && !row.dead;
}

/**
 * The stream's Clean Up step: each running stream on the combat's scene ends if its generator is gone, otherwise sends the wave the
 * pacing allows. A GM only (the caller checks).
 * @param {object} combat
 * @param {{ round: number }} ctx
 * @returns {Promise<number[]>} how many each stream spawned
 */
export async function runMobStreamRound(combat, { round }) {
  const scene = combatSceneOf(combat);
  if (!scene) return [];
  const spawned = [];
  for (const stream of streamsOf(scene)) {
    if (!generatorHolds(scene, stream)) {
      await stopMobStream(scene, stream.id, { reason: STREAM_STOP.generator });
      continue;
    }
    spawned.push((await sendStreamWave(scene, stream, { reason: `round:${round}` })).spawned);
  }
  return spawned;
}

/** The ended combat's streams that run only while it does stop. @param {object} combat */
export async function stopStreamsOfCombat(combat) {
  const scene = combatSceneOf(combat);
  if (!scene) return;
  for (const stream of streamsOf(scene)) {
    if (stream.stopWithCombat) await stopMobStream(scene, stream.id, { reason: STREAM_STOP.combat });
  }
}
