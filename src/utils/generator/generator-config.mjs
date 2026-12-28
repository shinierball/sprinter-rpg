/**
 * A generator's stored configuration (`system.generator`, 10.99 D2.3) read defensively (Principle 4): the engine never trusts
 * the type of a stored value, so every scalar goes through `firstScalar` and every number through a clamp. Pure; the caller has
 * already checked that the actor carries `mob.generator`.
 */
import { firstScalar } from '../first-scalar.mjs';
import { MOB_GENERATOR_TAG } from '../../data/tag-vocabulary.mjs';
import { GENERATOR_KILL_SCOPES, GENERATOR_ON_DISARM, GENERATOR_PRODUCE_MODES, GENERATOR_SPAWN_MODES } from '../../data/rules/generator-rules.mjs';

const text = (value) => String(firstScalar(value, '') ?? '').trim();
const whole = (value, min = 0) => Math.max(min, Math.trunc(Number(firstScalar(value, 0))) || 0);
const oneOf = (value, ids, fallback) => (ids.includes(text(value)) ? text(value) : fallback);
const rowsOf = (value) => (Array.isArray(value) ? value.filter((row) => row && typeof row === 'object') : []);
const queryOf = (raw) => {
  const list = (value) => (Array.isArray(value) ? value.map(text).filter(Boolean) : []);
  return { all: list(raw?.all), any: list(raw?.any), none: list(raw?.none) };
};

/** One trigger row with every field read; a kind a module adds keeps its row (the kind is an open id). */
const triggerOf = (row) => ({
  id: text(row.id), kind: text(row.kind) || 'round', count: whole(row.count), every: whole(row.every, 1), startRound: whole(row.startRound, 1),
  scope: oneOf(row.scope, GENERATOR_KILL_SCOPES, 'scene'), range: whole(row.range), query: queryOf(row.query), includeOwn: row.includeOwn === true
});

/** One disarm row with every field read; `dc` stays null (the Unopposed Difficulty) unless a number is typed. */
const disarmOf = (row) => ({
  id: text(row.id), kind: text(row.kind) || 'skill', checks: whole(row.checks, 1), dc: Number.isFinite(Number(firstScalar(row.dc, null))) && row.dc !== null && row.dc !== '' ? Number(firstScalar(row.dc, null)) : null,
  query: queryOf(row.query), key: text(row.key), consume: row.consume === true
});

/**
 * @param {object} system an actor's `system` (a mob's)
 * @returns {{ key: string, triggers: object[], produce: { mode: string, uuid: string, tableUuid: string, zone: string }, spawnMode: string,
 *   caps: { maxAlive: number, budget: number, lifetimeRounds: number }, disarms: object[], onDisarm: string,
 *   state: { armed: boolean, spawned: number, disarmed: number, firstRound: number } }}
 */
export function generatorConfigOf(system) {
  const raw = system?.generator && typeof system.generator === 'object' ? system.generator : {};
  const produce = raw.produce && typeof raw.produce === 'object' ? raw.produce : {};
  const caps = raw.caps && typeof raw.caps === 'object' ? raw.caps : {};
  const state = raw.state && typeof raw.state === 'object' ? raw.state : {};
  return {
    key: text(raw.key),
    triggers: rowsOf(raw.triggers).map(triggerOf),
    produce: {
      mode: oneOf(produce.mode, GENERATOR_PRODUCE_MODES, 'actor'), uuid: text(produce.uuid), tableUuid: text(produce.tableUuid), zone: text(produce.zone)
    },
    spawnMode: oneOf(raw.spawnMode, GENERATOR_SPAWN_MODES, 'auto'),
    caps: { maxAlive: whole(caps.maxAlive), budget: whole(caps.budget), lifetimeRounds: whole(caps.lifetimeRounds) },
    disarms: rowsOf(raw.disarms).map(disarmOf),
    onDisarm: oneOf(raw.onDisarm, GENERATOR_ON_DISARM, 'inert'),
    state: { armed: state.armed !== false, spawned: whole(state.spawned), disarmed: whole(state.disarmed), firstRound: whole(state.firstRound) }
  };
}

/**
 * Whether an actor (or an actor's data) is a mob generator: it carries `mob.generator`. The tag is the subtype, so the engine reads
 * `system.generator` only here (Principle 1).
 * @param {object} actor an Actor, or anything with `system.tags`
 */
export function isGeneratorActor(actor) {
  const tags = actor?.system?.tags;
  return Array.isArray(tags) && tags.includes(MOB_GENERATOR_TAG);
}
