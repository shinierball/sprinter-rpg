/**
 * Runs and statistics (8.10). `runSimulations` plays one fight many times with seeded dice and reports the odds, the measured
 * band beside Table 49's and one replayed sample. Pure: it takes a built fight and reads no document.
 */
import { seededRng, runSeed } from '../rng.mjs';
import { simulateFight } from './round.mjs';
import { createPolicies } from './policies.mjs';
import { measuredBand, OUTCOME_THRESHOLDS, WEAK_MAX_DAMAGE_SHARE } from './outcome.mjs';
import { slotsMaxOf } from './evaluator.mjs';
import { SIM_SIDES } from './sim-shape.mjs';
import { langText } from '../lang-text.mjs';
import { adversaryPower } from '../../data/rules/adversary-power.mjs';

/** Runs of a report (D7 a). */
const DEFAULT_RUNS = 500;
/** The share of runs a percentile names: the median, and the ends of the range shown. */
const MEDIAN = 0.5;
const LOW_END = 0.1;
const HIGH_END = 0.9;

const TEXT = Object.freeze({
  'COG.CombatSim.Result.Reading': 'The band is this system\'s reading of core p. 268, calibrated after the simulator was built.'
});
const text = langText(TEXT);

/** The value `share` of the way through the sorted list (nearest rank; the lower of two middle values for the median). */
const percentile = (sorted, share) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(share * sorted.length) - 1))] ?? 0;
const fresh = () => ({ dying: 0, dead: 0, slots: 0, mana: 0, potions: 0, minor: 0, major: 0 });

/** Play run `i` of a seeded batch: its own dice, and its own policy pair (a policy keeps state across a fight). */
function playRun(fight, { preset, pins, seed, i, keepLog }) {
  const runKey = runSeed(seed, i);
  const policies = createPolicies({ preset, rng: seededRng(runSeed(runKey, 'policy')), pins });
  return simulateFight(fight, policies, seededRng(runKey), { keepLog });
}

/** The "Not simulated" entries of every combatant, one row per entry and detail with the combatants it came from. */
function notSimulatedOf(actors) {
  const rows = new Map();
  for (const actor of actors) {
    for (const item of actor.notSimulated ?? []) {
      const key = `${item.entry}|${item.detail ?? ''}`;
      if (!rows.has(key)) rows.set(key, { entry: item.entry, label: item.label ?? '', detail: item.detail ?? '', actorIds: [] });
      rows.get(key).actorIds.push(actor.id);
    }
  }
  return [...rows.values()];
}

/**
 * The steps of a report: the generator yields `{ done, total }` after each run and returns the report, so a caller can play the
 * runs in one go (`runSimulations`) or in chunks with a yield to the UI between them (`runSimulationsChunked`).
 *
 * Play a fight `runs` times and report the odds.
 *
 * A crawler counts as dead in a run when it died, or when the mobs won and it had gone Dying (nobody is left to heal it). A
 * fight won in the Surprise step has `rounds: 0` and is counted in the round statistics as such. An area attack lands on every
 * victim before the winner is judged, so a blast that ends the fight still counts its friendly fire.
 * @param {object} p
 * @param {import('./round.mjs').SimFight} p.fight
 * @param {string} [p.preset] a `POLICY_PRESETS` id (the policy default when absent)
 * @param {Iterable<string>} [p.pins] combatant ids the GM pinned as first targets
 * @param {number} [p.runs]
 * @param {string|number} [p.seed] the same seed replays the same fights
 * @param {boolean} [p.keepSample] replay the median run with its log
 * @returns {Generator<{ done: number, total: number }, object>} the report: `runs`, `seed`, `party`, `perActor`, `rounds`, `table49`, `measuredBand`, `thresholds`, `notSimulated`, `sample`
 */
function* simulationSteps({ fight, preset, pins = [], runs = DEFAULT_RUNS, seed, keepSample = true }) {
  const usedSeed = seed ?? Date.now().toString(36);
  const actors = fight.actors;
  const crawlers = actors.filter((a) => a.side === SIM_SIDES.party && a.type === 'crawler');
  const mobSide = actors.filter((a) => a.side === SIM_SIDES.mobs);
  const total = Math.max(0, Math.floor(Number(runs)) || 0);
  const acc = Object.fromEntries(actors.map((a) => [a.id, fresh()]));
  const crawlerIds = new Set(crawlers.map((a) => a.id));
  const tally = { party: 0, mobs: 0, none: 0, anyDying: 0, anyDeath: 0, slotsPerCrawler: 0, healed: 0, weakRun: 0 };
  const outcomes = [];
  const options = { preset, pins: [...pins], seed: usedSeed };

  for (let i = 0; i < total; i += 1) {
    const result = playRun(fight, { ...options, i, keepLog: false });
    tally[result.winner] += 1;
    outcomes.push({ winner: result.winner, rounds: result.rounds });
    let anyDying = false;
    let anyDeath = false;
    let slots = 0;
    let overShare = false;
    for (const actor of actors) {
      const s = result.perActor[actor.id];
      const a = acc[actor.id];
      const dead = s.died || (actor.side === SIM_SIDES.party && result.winner === SIM_SIDES.mobs && s.wentDying);
      const dying = s.wentDying || dead;
      a.dying += dying ? 1 : 0;
      a.dead += dead ? 1 : 0;
      a.slots += s.slotsLost;
      a.mana += s.manaSpent;
      a.potions += s.potionsUsed;
      a.minor += s.injuries.minor;
      a.major += s.injuries.major;
      if (crawlerIds.has(actor.id)) {
        anyDying ||= dying;
        anyDeath ||= dead;
        slots += s.slotsLost;
        overShare ||= s.slotsLost > WEAK_MAX_DAMAGE_SHARE * slotsMaxOf(actor);
      }
    }
    tally.anyDying += anyDying ? 1 : 0;
    tally.anyDeath += anyDeath ? 1 : 0;
    const healed = result.healsUsed > 0;
    tally.healed += healed ? 1 : 0;
    tally.weakRun += !anyDying && !overShare ? 1 : 0;
    tally.slotsPerCrawler += crawlers.length ? slots / crawlers.length : 0;
    yield { done: i + 1, total };
  }

  const rate = (n) => (total ? n / total : 0);
  const party = {
    winRate: rate(tally.party), tpkRate: rate(tally.mobs), drawRate: rate(tally.none),
    anyDyingRate: rate(tally.anyDying), anyDeathRate: rate(tally.anyDeath), meanSlotsLostPerCrawler: rate(tally.slotsPerCrawler),
    healingRate: rate(tally.healed), weakRunRate: rate(tally.weakRun)
  };
  const perActor = Object.fromEntries(actors.map((a) => {
    const x = acc[a.id];
    return [a.id, {
      dyingRate: rate(x.dying), deathRate: rate(x.dead), meanSlotsLost: rate(x.slots), meanManaSpent: rate(x.mana),
      meanPotions: rate(x.potions), meanInjuries: { minor: rate(x.minor), major: rate(x.major) }
    }];
  }));
  const sortedRounds = outcomes.map((o) => o.rounds).sort((a, b) => a - b);
  const mobCount = mobSide.length;
  const allies = actors.filter((a) => a.side === SIM_SIDES.party && a.countsAsAlly).length;

  let sample = null;
  if (keepSample && total) {
    const majority = ['party', 'mobs', 'none'].reduce((best, w) => (tally[w] > tally[best] ? w : best), 'party');
    const pool = outcomes.map((o, i) => ({ ...o, i })).filter((o) => o.winner === majority).sort((a, b) => a.rounds - b.rounds || a.i - b.i);
    const pick = pool[Math.min(pool.length - 1, Math.ceil(pool.length * MEDIAN) - 1)];
    sample = { runIndex: pick.i, log: playRun(fight, { ...options, i: pick.i, keepLog: true }).log };
  }

  return {
    runs: total, seed: usedSeed, preset: preset ?? null, party, perActor,
    rounds: { median: percentile(sortedRounds, MEDIAN), p10: percentile(sortedRounds, LOW_END), p90: percentile(sortedRounds, HIGH_END), min: sortedRounds[0] ?? 0, max: sortedRounds.at(-1) ?? 0 },
    table49: { crawlers: adversaryPower({ partySize: crawlers.length, mobCount }), allies: adversaryPower({ partySize: allies, mobCount }) },
    measuredBand: measuredBand(party, { hasBoss: mobSide.some((a) => a.isBoss) }),
    thresholds: OUTCOME_THRESHOLDS, reading: text('COG.CombatSim.Result.Reading'),
    notSimulated: notSimulatedOf(actors), sample
  };
}


/** Play a fight `runs` times and report the odds (see `simulationSteps`). */
export function runSimulations(params) {
  const steps = simulationSteps(params);
  for (let step = steps.next(); ; step = steps.next()) if (step.done) return step.value;
}

/** Runs between two yields to the UI in a chunked report. */
const CHUNK_RUNS = 25;

/**
 * The same report as `runSimulations`, played in chunks: after each chunk the event loop gets a turn and `onProgress({ done, total })`
 * is awaited. `isCancelled()` is asked after each chunk; a cancelled report is `null`.
 * @param {object} p `runSimulations`' parameters, and:
 * @param {(progress: { done: number, total: number }) => unknown} [p.onProgress]
 * @param {() => boolean} [p.isCancelled]
 * @returns {Promise<object|null>}
 */
export async function runSimulationsChunked({ onProgress, isCancelled, ...params }) {
  const steps = simulationSteps(params);
  for (let step = steps.next(); ; step = steps.next()) {
    if (step.done) return step.value;
    if (step.value.done % CHUNK_RUNS && step.value.done < step.value.total) continue;
    await onProgress?.(step.value);
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (isCancelled?.()) return null;
  }
}
