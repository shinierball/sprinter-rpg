/**
 * Tune (8.10, S7 a, S8 a): change a mob group's count, then swap its kinds, until the group's measured band is the requested one.
 * Pure: it takes a function that builds the fight for a group and reads no document.
 */
import { seededRng, runSeed } from '../rng.mjs';
import { runSimulations } from './runner.mjs';
import { bandRank, dyingRateRange, weakShortfall } from './outcome.mjs';
import { SIM_SIDES } from './sim-shape.mjs';
import { langText } from '../lang-text.mjs';
import { adversaryPower } from '../../data/rules/adversary-power.mjs';
import { fillChallenge } from '../../documents/combat/sim/mob-pool.mjs';

/** Runs of each measurement while Tune searches. */
const TUNE_RUNS = 200;
/** Tune never grows a group past this many mobs per crawler (8.10). */
const TUNE_MAX_COUNT_PER_CRAWLER = 4;
/** Tune swaps a kind for a neighbour at most this many times (8.10). */
const TUNE_MAX_SWAPS = 3;

/** Thrown inside a search to unwind it when the caller cancels. */
const CANCELLED = Symbol('tune cancelled');

const TEXT = Object.freeze({
  'COG.CombatSim.Band.weak': 'Weak',
  'COG.CombatSim.Band.moderate': 'Moderate',
  'COG.CombatSim.Band.strong': 'Strong',
  'COG.CombatSim.Band.overwhelming': 'Overwhelming',
  'COG.CombatSim.Result.NoBand': 'No band: a boss fight is always lethal.',
  'COG.CombatSim.Result.MobCount': '{count} Mobs',
  'COG.CombatSim.Result.MobCountOne': '{count} Mob',
  'COG.CombatSim.Result.Tune': 'Table 49: {band}, {mobs}. Measured: {measured}. Tuned: {tuned}.',
  'COG.CombatSim.Result.TuneNotMet': 'Table 49: {band}, {mobs}. Measured: {measured}. Closest found: {tuned} ({tunedBand}).'
});
const text = langText(TEXT);
const bandText = (band) => (band ? text(`COG.CombatSim.Band.${band}`) : text('COG.CombatSim.Result.NoBand'));
const mobsText = (count) => text(`COG.CombatSim.Result.${count === 1 ? 'MobCountOne' : 'MobCount'}`, { count });

/** How far a measurement lies outside the requested band: its Dying rate against the band's span; for Weak, also the clean-run rate (Question 5151 b). */
function distanceTo(band, { anyDyingRate, weakRunRate }) {
  const { min, max } = dyingRateRange(band);
  const dying = anyDyingRate < min ? min - anyDyingRate : anyDyingRate > max ? anyDyingRate - max : 0;
  return band === 'weak' ? dying + weakShortfall(weakRunRate) : dying;
}

const totalOf = (counts) => Object.values(counts).reduce((sum, n) => sum + n, 0);
const countKey = (counts) => Object.keys(counts).sort().map((k) => `${k}=${counts[k]}`).join(',');
/** `counts` with one mob of `uuid` added (`by` 1) or removed (`by` -1); a kind at 0 leaves the group. */
function changed(counts, uuid, by) {
  const out = { ...counts, [uuid]: (counts[uuid] ?? 0) + by };
  if (out[uuid] <= 0) delete out[uuid];
  return out;
}
/** The kind with the most mobs; the first named wins a tie. */
const largestKind = (counts, order) => [...order].filter((k) => counts[k] > 0).sort((a, b) => counts[b] - counts[a] || order.indexOf(a) - order.indexOf(b))[0];

/**
 * Tune a group until its measured band is the requested one (S7 a, S8 a): step the count by one toward the request, the larger
 * kind first; at a limit (one mob still too hard, or the cap still too easy) swap that kind for its neighbour in the pool's
 * order and start again from Table 49's count, at most three times.
 * @param {object} p
 * @param {(counts: Record<string, number>) => import('./round.mjs').SimFight} p.build the fight for a group, `{ [uuid]: count }`
 * @param {'weak'|'moderate'|'strong'|'overwhelming'} p.requestedBand
 * @param {Record<string, number>} [p.counts] the group as given; else Table 49's count over `kinds` (or kinds drawn from the pool)
 * @param {string[]} [p.kinds]
 * @param {boolean} [p.twoKinds]
 * @param {Array<{ uuid: string }>} p.pool the pool in Tune's swap order (level, then design Floor)
 * @param {string|number} [p.seed]
 * @param {string} [p.preset]
 * @param {number} [p.runs]
 * @param {(progress: { measured: number }) => unknown} [p.onProgress] awaited after each measurement, so the caller can show progress and the UI can breathe
 * @param {() => boolean} [p.isCancelled] asked after each measurement; Tune then stops and resolves `null`
 * @returns {Promise<{ table49: { band: string, count: number }, measured: object, tuned: object, steps: object[], summary: string, runs: number }|null>}
 */
export async function tuneGroup(params) {
  try {
    return await searchGroup(params);
  } catch (error) {
    if (error === CANCELLED) return null;
    throw error;
  }
}

async function searchGroup({ build, requestedBand, counts, kinds = [], twoKinds = false, pool = [], seed = 'tune', preset, runs = TUNE_RUNS, onProgress, isCancelled }) {
  const partySize = build({}).actors.filter((a) => a.side === SIM_SIDES.party && a.type === 'crawler').length;
  const table49 = { band: requestedBand, count: adversaryPower({ partySize, mobCount: 0 })?.rows.find((r) => r.id === requestedBand)?.count ?? 0 };
  const maxCount = TUNE_MAX_COUNT_PER_CRAWLER * partySize;
  // the mobs already in the fight count toward the band: a fill adds the remainder (Question 5162 a)
  const rosterMobs = build({}).actors.filter((a) => a.side === SIM_SIDES.mobs).length;
  const fill = (chosen, roster = rosterMobs) => fillChallenge({ partySize, band: requestedBand, kinds: chosen, twoKinds: twoKinds && chosen.length < 2, pool, rng: seededRng(runSeed(seed, 'fill')), rosterMobs: roster }).counts;
  const start = counts && totalOf(counts) > 0 ? { ...counts } : fill(kinds);

  const steps = [];
  const cache = new Map();
  const measure = async (group) => {
    const key = countKey(group);
    if (!cache.has(key)) {
      const report = runSimulations({ fight: build(group), preset, runs, seed, keepSample: false });
      const entry = { counts: group, total: totalOf(group), band: report.measuredBand, anyDyingRate: report.party.anyDyingRate, weakRunRate: report.party.weakRunRate };
      cache.set(key, entry);
      steps.push(entry);
      await onProgress?.({ measured: steps.length });
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (isCancelled?.()) throw CANCELLED;
    }
    return cache.get(key);
  };
  const gap = (entry) => distanceTo(requestedBand, entry);
  const wanted = bandRank(requestedBand);

  const first = await measure(start);
  const measured = { counts: first.counts, total: first.total, band: first.band };
  let best = first;
  const consider = (entry) => { if (gap(entry) < gap(best)) best = entry; };

  const done = (entry, matched) => {
    const tuned = { counts: entry.counts, total: entry.total, band: entry.band, matched };
    const tunedText = mobsText(entry.total);
    const summary = matched
      ? text('COG.CombatSim.Result.Tune', { band: bandText(requestedBand), mobs: mobsText(table49.count), measured: bandText(measured.band), tuned: tunedText })
      : text('COG.CombatSim.Result.TuneNotMet', { band: bandText(requestedBand), mobs: mobsText(table49.count), measured: bandText(measured.band), tuned: tunedText, tunedBand: bandText(entry.band) });
    return { table49, measured, tuned, steps, summary, runs };
  };

  if (first.band === requestedBand) return done(first, true);
  if (first.band === null) return done(first, false);

  /** Step the count from `group` toward the request. @returns {{ entry?: object, matched: boolean, limit?: 'hard'|'easy', direction: number }} */
  const countPhase = async (group) => {
    let current = await measure(group);
    consider(current);
    if (current.band === requestedBand) return { entry: current, matched: true, direction: 0 };
    const direction = Math.sign(bandRank(current.band) - wanted);
    const order = Object.keys(group);
    for (;;) {
      const kind = largestKind(current.counts, order);
      const next = direction > 0 ? changed(current.counts, kind, -1) : changed(current.counts, kind, 1);
      if (totalOf(next) < 1 || totalOf(next) > maxCount) return { entry: current, matched: false, limit: direction > 0 ? 'hard' : 'easy', direction };
      const measuredNext = await measure(next);
      consider(measuredNext);
      if (measuredNext.band === requestedBand) return { entry: measuredNext, matched: true, direction };
      if (Math.sign(bandRank(measuredNext.band) - wanted) !== direction) {
        // the band jumped past the request: keep the count whose dying rate lies nearer its range
        return { entry: gap(measuredNext) < gap(current) ? measuredNext : current, matched: false, jumped: true, direction };
      }
      current = measuredNext;
    }
  };

  let group = start;
  // a roster already at the band leaves the group empty; if the fight is still easier than asked, grow it from one mob
  if (!totalOf(start) && bandRank(first.band) < wanted) group = fill(kinds, Math.max(0, table49.count - 1));
  if (!totalOf(group)) return done(best, false);
  for (let swaps = 0; ; swaps += 1) {
    const phase = await countPhase(group);
    if (phase.matched) return done(phase.entry, true);
    if (!phase.limit || swaps >= TUNE_MAX_SWAPS) return done(phase.jumped ? phase.entry : best, false);
    const kind = largestKind(phase.entry.counts, Object.keys(phase.entry.counts));
    const at = pool.findIndex((e) => e.uuid === kind);
    const free = (list) => list.filter((e) => !(e.uuid in phase.entry.counts));
    const swapTo = at < 0 ? undefined : phase.direction > 0 ? free(pool.slice(0, at)).at(-1) : free(pool.slice(at + 1))[0];
    if (!swapTo) return done(best, false);
    const others = Object.keys(phase.entry.counts).filter((k) => k !== kind);
    group = fill([swapTo.uuid, ...others]);
    if (!totalOf(group)) return done(best, false);
  }
}
