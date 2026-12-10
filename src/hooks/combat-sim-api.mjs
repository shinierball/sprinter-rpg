/**
 * The Combat Simulator's public API (`game.cog.combatSim`; docs/combat-simulator.md, docs/module-and-macro-api.md).
 * Every entry is GM only: a player's call rejects (or throws, for `snapshot`) with the localized sentence. The engine and the
 * readers stay in `src/utils/combat-sim/` and `src/documents/combat/sim/`; this module checks the user, joins them and opens the
 * window. It sits in `src/hooks/` because it opens an app (rail 1: the hooks wire the halves).
 */
import { runSimulationsChunked } from '../utils/combat-sim/runner.mjs';
import { tuneGroup } from '../utils/combat-sim/tune.mjs';
import { seededRng } from '../utils/rng.mjs';
import { SIM_SIDES } from '../utils/combat-sim/sim-shape.mjs';
import { simSnapshot } from '../documents/combat/sim/sim-snapshot.mjs';
import { simRoster } from '../documents/combat/sim/sim-roster.mjs';
import { addedEntryId, buildSimFight, entryOfActor, groupEntries, kindsNear, loadActors } from '../documents/combat/sim/sim-session.mjs';
import { mobPool, fillChallenge } from '../documents/combat/sim/mob-pool.mjs';
import { getCurrentFloor } from '../utils/floor/current-floor.mjs';
import { localiseKey } from '../utils/lang-text.mjs';
import { COGCombatSimulatorApp } from '../apps/combat-simulator/combat-simulator-app.mjs';

/** Throws the localized sentence unless the user is the GM. */
function requireGM() {
  if (!globalThis.game?.user?.isGM) throw new Error(localiseKey('COG.CombatSim.Api.GmOnly'));
}

/**
 * Plays a fight many times and resolves to its report: the window's Run without the window. The roster is the Combat's
 * combatants (when a Combat is given) followed by `actors`; it needs a crawler and a mob. Unset `runs`, `seed` and `preset` take
 * the engine's defaults.
 * @param {{ combat?: object|null, actors?: object[], runs?: number, seed?: string|number, preset?: string, fresh?: boolean }} options
 * @returns {Promise<object>} a `SimReport` (`runs`, `seed`, `party`, `perActor`, `rounds`, `table49`, `measuredBand`, `notSimulated`, `sample`)
 */
async function simulate({ combat = null, actors = [], runs, seed, preset, fresh = false } = {}) {
  requireGM();
  const floor = getCurrentFloor();
  const entries = [
    ...(combat ? simRoster({ combat, fresh, floor }) : []),
    ...[...actors].map((actor, n) => entryOfActor(actor, { id: addedEntryId(actor.uuid ?? actor.id, n + 1), fresh, floor }))
  ];
  const hasCrawler = entries.some((e) => e.side === SIM_SIDES.party && e.sim.type === 'crawler');
  if (!hasCrawler || !entries.some((e) => e.side === SIM_SIDES.mobs)) throw new Error(localiseKey('COG.CombatSim.Api.NeedBoth'));
  return runSimulationsChunked({ fight: buildSimFight(entries, { floor }), runs, seed, preset });
}

/**
 * Table 49's group for a party and a band, drawn from the mob pool (the window's Fill and Tune without the window). Without
 * `actors` the group is the plain Table 49 count over `kinds` (else kinds drawn from the pool) and `report` is `null`. With
 * `actors` (the party: crawler actors or their uuids) the group is Tuned against that party until its measured band is `band`,
 * and `report` is that group's `SimReport`. No mobs are on the roster, so nothing is subtracted.
 * @param {{ partySize?: number, band: string, query?: object, kinds?: string[], actors?: Array<object|string>, runs?: number, seed?: string|number, preset?: string }} options
 *   `partySize` defaults to the number of crawlers in `actors`; `query` is the pool's (`mobPool`); `kinds` are mob uuids to use
 * @returns {Promise<{ counts: Record<string, number>, report: object|null }>} `counts` is `{ [mob uuid]: count }`
 */
async function pickChallenge({ partySize, band, query = {}, kinds = [], actors, runs, seed, preset } = {}) {
  requireGM();
  const floor = getCurrentFloor();
  const pool = await mobPool({ floor, ...query });
  const party = actors?.length ? [...(await loadActors(actors.filter((a) => typeof a === 'string'))).values(), ...actors.filter((a) => typeof a !== 'string')] : [];
  const entries = party.map((actor, n) => entryOfActor(actor, { id: addedEntryId(actor.uuid ?? actor.id, n + 1), floor, side: SIM_SIDES.party }));
  const size = partySize ?? entries.filter((e) => e.sim.type === 'crawler').length;
  const start = fillChallenge({ partySize: size, band, kinds, pool, rng: seed === undefined ? undefined : seededRng(seed) });
  if (!entries.length || !Object.keys(start.counts).length) return { counts: start.counts, report: null };
  const loaded = await loadActors(kindsNear(pool, Object.keys(start.counts)));
  const snapshots = new Map();
  const cache = new Map();
  const fightOf = (counts) => buildSimFight([...entries, ...groupEntries(counts, loaded, { floor, snapshots })], { floor, cache });
  const tuned = await tuneGroup({ build: fightOf, requestedBand: band, counts: start.counts, kinds, pool, seed, preset });
  const counts = tuned.tuned.counts;
  for (const [uuid, actor] of await loadActors(Object.keys(counts).filter((u) => !loaded.has(u)))) loaded.set(uuid, actor);
  return { counts, report: await runSimulationsChunked({ fight: fightOf(counts), runs, seed, preset }) };
}

/**
 * The plain data the simulator reads for one actor (a `SimActor`). `opts` are the snapshot's: `fresh` starts at full Health
 * and Mana, `floor`, `id`, `side` (`'party'` or `'mobs'`), `alliesCount`.
 * @param {object} actor
 * @param {object} [opts]
 * @returns {object} a `SimActor`
 */
function snapshot(actor, opts = {}) {
  requireGM();
  return simSnapshot(actor, opts);
}

/**
 * Opens the Combat Simulator on a Combat: `combat`, else the active Combat (`game.combat`); with none, the window starts from the
 * controlled tokens.
 * @param {{ combat?: object|null }} [options]
 * @returns {Promise<object>} the window
 */
async function open({ combat = globalThis.game?.combat ?? null } = {}) {
  requireGM();
  return COGCombatSimulatorApp.open({ combat });
}

/** The `game.cog.combatSim` namespace. */
export const combatSimApi = Object.freeze({ simulate, snapshot, pickChallenge, open });
