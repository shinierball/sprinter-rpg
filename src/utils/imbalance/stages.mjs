/**
 * AI Imbalance stages: the registry behind `CONFIG.COG.imbalanceStages` (keyed by stage id). House rule,
 * not in the book: one world-level dial whose value is a stage id; each stage says how many tiers a loot box's generated
 * loot shifts up, how much a mob's Floor counts above the world Floor, and whether a Mob Stream may run.
 *
 * An entry is `{ id, label, labelKey, rank, lootTierSteps, mobFloorBonus, stream }`:
 * - `rank` orders the stages (ties by registry order); the seeded ranks are spaced by 10 so a homebrew stage fits between.
 * - `lootTierSteps` and `mobFloorBonus` are whole numbers 0-10.
 * - `stream` is `null` (no Mob Stream at this stage) or `{ band }` with `band` one of the Table 49 band ids.
 * A stage entry that fails `imbalanceStageDefProblem` is refused at registration; a bad one read from a hand-edited
 * `CONFIG.COG.imbalanceStages` reads with its numbers clamped and its band dropped, with one console warning.
 */
import { ADVERSARY_BAND_IDS } from '../../data/rules/adversary-power.mjs';
import { firstScalar } from '../first-scalar.mjs';

export const DEFAULT_IMBALANCE_STAGE = 'steady';
/** The most a stage may shift loot tiers or add to a mob's Floor. */
const IMBALANCE_STEP_MAX = 10;
/** The `rank` of a stage that names none: after every seeded stage. */
const DEFAULT_IMBALANCE_RANK = 100;
const STAGE_ID_PATTERN = /^[a-z][a-z0-9_-]*$/;

const stage = (id, label, rank, lootTierSteps, mobFloorBonus, streamBand) => Object.freeze({
  id, label, labelKey: `COG.Imbalance.Stage.${id}`, rank, lootTierSteps, mobFloorBonus,
  stream: streamBand ? Object.freeze({ band: streamBand }) : null
});

export const IMBALANCE_STAGES = Object.freeze({
  steady: stage('steady', 'Steady', 10, 0, 0, null),
  twitchy: stage('twitchy', 'Twitchy', 20, 0, 1, null),
  erratic: stage('erratic', 'Erratic', 30, 1, 1, null),
  unhinged: stage('unhinged', 'Unhinged', 40, 1, 2, 'strong'),
  primal: stage('primal', 'Primal', 50, 2, 3, 'strong')
});

/** The live registry (`CONFIG.COG.imbalanceStages`), falling back to the bundled one. */
function imbalanceStageRegistry() {
  return globalThis.CONFIG?.COG?.imbalanceStages || IMBALANCE_STAGES;
}

const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStep = (v) => Number.isInteger(v) && v >= 0 && v <= IMBALANCE_STEP_MAX;

/**
 * Why a definition cannot be a stage, or '' when it can.
 * @param {*} def
 * @returns {string}
 */
export function imbalanceStageDefProblem(def) {
  if (!isPlain(def)) return 'the definition is not an object';
  if (typeof def.id !== 'string' || !STAGE_ID_PATTERN.test(def.id)) return 'the id must be lower case letters, digits, _ or -, starting with a letter';
  if (typeof def.label !== 'string' || !def.label.trim()) return 'a label is required';
  if (def.rank !== undefined && !Number.isFinite(def.rank)) return 'rank must be a number';
  for (const key of ['lootTierSteps', 'mobFloorBonus']) {
    if (def[key] !== undefined && !isStep(def[key])) return `${key} must be a whole number from 0 to ${IMBALANCE_STEP_MAX}`;
  }
  if (def.stream !== undefined && def.stream !== null) {
    if (!isPlain(def.stream) || !ADVERSARY_BAND_IDS.includes(def.stream.band)) return `stream.band must be one of ${ADVERSARY_BAND_IDS.join(', ')}`;
  }
  return '';
}

const warned = new Set();

/** Forget which bad entries were warned about (tests only). */
export function _resetImbalanceStageWarnings() {
  warned.clear();
}

/** One registry entry with every default filled; a bad number reads as 0 and a bad band as no stream, with one warning per stage. */
function withDefaults(entry, id) {
  const problem = imbalanceStageDefProblem({ ...entry, id, label: entry?.label ?? id });
  if (problem && !warned.has(id)) {
    warned.add(id);
    console.warn(`Sprinter RPG | AI Imbalance stage "${id}": ${problem}; the bad part reads as none.`);
  }
  const steps = (v) => (isStep(v) ? v : 0);
  const label = typeof entry?.label === 'string' && entry.label.trim() ? entry.label.trim() : id;
  const band = isPlain(entry?.stream) && ADVERSARY_BAND_IDS.includes(entry.stream.band) ? entry.stream.band : null;
  return {
    id,
    label,
    labelKey: typeof entry?.labelKey === 'string' ? entry.labelKey : '',
    rank: Number.isFinite(entry?.rank) ? entry.rank : DEFAULT_IMBALANCE_RANK,
    lootTierSteps: steps(entry?.lootTierSteps),
    mobFloorBonus: steps(entry?.mobFloorBonus),
    stream: band ? { band } : null
  };
}

/** Every registered stage (defaults filled), ordered by `rank` and then by registry order. */
export function imbalanceStagesInOrder() {
  const registry = imbalanceStageRegistry();
  return Object.keys(registry)
    .map((id, index) => ({ def: withDefaults(registry[id], id), index }))
    .sort((a, b) => (a.def.rank - b.def.rank) || (a.index - b.index))
    .map((e) => e.def);
}

/**
 * The normalized entry of a stage. An unknown or missing id reads as the lowest-ranked stage (Principle 4).
 * @param {*} raw a stage id (array and comma input are sanitized)
 */
export function imbalanceStageDef(raw) {
  const id = String(firstScalar(raw, '')).trim().toLowerCase();
  const registry = imbalanceStageRegistry();
  if (id && Object.hasOwn(registry, id)) return withDefaults(registry[id], id);
  return imbalanceStagesInOrder()[0] ?? withDefaults(IMBALANCE_STAGES[DEFAULT_IMBALANCE_STAGE], DEFAULT_IMBALANCE_STAGE);
}
