/**
 * The GM's "Transform..." quick action. One call builds a one-off affliction with `buildPayload('debuff', spec)`, lands it
 * through `applyCondition` (the one landing seam) and changes the victim with `changeVictim`. A secret one is held GM-side
 * instead (the Secrets tab lists it; Change fires it later). The affliction stays on the actor like any other, so it
 * reverts and cures by the usual rules.
 */
import { buildPayload } from '../../data/builders/item-payload.mjs';
import { applyCondition } from './actor-conditions.mjs';
import { changeVictim } from './transformations.mjs';
import { COGRaceClassApplier } from '../../data/race-class-applier.mjs';
import { CURE_WINDOWS } from '../../utils/character/transform-rules.mjs';
import { transformText } from '../../utils/character/transform-text.mjs';

/** The cure window a quick transformation starts with: the GM is adjudicating, so any time. */
export const QUICK_CURE_WINDOW = 'always';

/**
 * The debuff spec of a quick transformation. `race` is a race reference (a catalog identifier or a world race uuid).
 * @param {{ race?: string, curable?: string, secret?: boolean }} choice
 * @param {string} raceLabel the race's name for the debuff's name
 * @returns {object} a `buildPayload('debuff', spec)` input
 */
function quickTransformSpec({ race = '', curable = QUICK_CURE_WINDOW, secret = false } = {}, raceLabel = '') {
  const label = String(raceLabel || race).trim();
  return {
    name: transformText('COG.TransformQuick.Name', { race: label }),
    img: 'icons/svg/mystery-man.svg',
    system: {
      severity: 'Major',
      secret: secret === true,
      durationConfig: { type: 'permanent', value: 0 },
      description: transformText('COG.TransformQuick.Description', { race: label }),
      transform: {
        forms: [{ race: String(race) }],
        effects: [],
        cue: '',
        curable: Object.hasOwn(CURE_WINDOWS, curable) ? curable : QUICK_CURE_WINDOW
      }
    }
  };
}

/**
 * Transform each actor into a form race.
 * @param {Actor[]} actors
 * @param {{ race: string, curable?: string, secret?: boolean }} choice
 * @returns {Promise<Array<{ actor: Actor, item: Item|null, held: boolean, changed: boolean }>>} one result per actor;
 *   none when no race is named (an affliction that changes into nothing is not a transformation)
 */
export async function transformNow(actors, choice = {}) {
  const race = String(choice.race ?? '').trim();
  if (!race) return [];
  const raceLabel = COGRaceClassApplier.findRace(race)?.name ?? race;
  const results = [];
  for (const actor of actors ?? []) {
    if (!actor) continue;
    // Each actor gets its own payload: a landing stamps the data it is given
    const payload = buildPayload('debuff', quickTransformSpec({ ...choice, race }, raceLabel));
    const item = await applyCondition(actor, payload, { source: payload.name, postCue: !choice.secret });
    // A secret debuff is held GM-side (no item yet): nothing changes until the GM fires it from the Secrets tab
    if (!item) {
      results.push({ actor, item: null, held: choice.secret === true, changed: false });
      continue;
    }
    const changed = await changeVictim(actor, item, { confirm: false });
    results.push({ actor, item, held: false, changed });
  }
  return results;
}
