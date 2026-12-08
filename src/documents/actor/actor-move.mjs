/**
 * A creature's Move now: the stored Move (`system.attributes.speed.move`) through the matching `vehicleModifiers` rows of
 * the creature's own sources (debuffs in force, buffs, gear, skills). The row kinds are the vehicle's `moveAdd` and
 * `moveMultiply`, and `moveSet` ("a Move of at least", applied before the adds); a vehicle has its own reader, `vehicleMoveOf`.
 * The stored number is never changed. `modes` is the creature's other Moves (climb, swim, fly, burrow, jump): the highest of the stored
 * `speed.<mode>`, the highest `moveSet` row for that mode, and the rated Move when a `moveMode` row names it.
 *
 * Imports no sheet and not `actor.mjs`.
 */
import { collectVehicleModifiers, getActiveModifierSources } from '../../utils/roll/damage-modifiers.mjs';
import { buildRollContext } from '../../utils/roll/roll-context.mjs';
import { ratedMove } from '../../data/rules/vehicle-rules.mjs';
import { MOVE_MODES } from '../../utils/row-kinds/vehicle.mjs';
import { setMoveScalarReader, setMovedScalarReader } from '../../utils/roll/scalars.mjs';
import { movedFeet } from '../../utils/combat/movement-position.mjs';
import { mountOf } from '../../utils/pet/pet-lookup.mjs';
import { PET_TAGS, COLLAPSE_NEAR_SITUATION } from '../../data/tag-vocabulary.mjs';
import { COLLAPSE_NEAR_HOURS } from '../../utils/floor/collapse-time.mjs';
import { getFloorTimer } from './actor-environment.mjs';
import { resolveActor } from './actor-constants.mjs';

/**
 * A ridden pet's Move takes its rider's own rows too (core book p. 197): the Riding skill's "+5 ft Move" rows say `companion.mount`.
 * The way `vehicleMoveOf` takes its driver's sources. Nothing for anything that is not a ridden pet.
 * @param {Actor} actor
 * @returns {{ extraSources: object[], tags: string[] }}
 */
function riderMoveSetup(actor) {
  const none = { extraSources: [], tags: [] };
  if (actor?.type !== 'pet') return none;
  const riderId = actor.system?.details?.riderId;
  const rider = riderId ? resolveActor(riderId) : null;
  return rider ? { extraSources: getActiveModifierSources(rider), tags: [PET_TAGS.mount] } : none;
}

/**
 * Book item gaps (12.43f): fewer than `COLLAPSE_NEAR_HOURS` hours on the floor clock tick `situation.collapse_within_30h` for the
 * Move rows.
 */
function collapseNearTags() {
  return getFloorTimer() < COLLAPSE_NEAR_HOURS ? [COLLAPSE_NEAR_SITUATION] : [];
}

const feet = (value) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};

/**
 * @param {Actor} actor a creature (not a `mount_vehicle`)
 * @returns {{ full: number, rated: number, modes: Record<string, number>, modeSources: Record<string, string[]>, sources: string[] }} `full` the stored Move, `rated` the
 *   Move after the rows (a `moveSet` floor, then the adds, then the multipliers, rounded down), `modes` the feet of each other
 *   Move (`climb`, `swim`, `fly`, `burrow`, `jump`; 0 for none), `modeSources` the labels of the `moveMode` rows that give each
 *   mode at the rated Move, `sources` the labels of the rows that applied
 */
export function creatureMoveOf(actor) {
  const full = feet(actor?.system?.attributes?.speed?.move);
  const { extraSources, tags } = riderMoveSetup(actor);
  const context = buildRollContext({ actor, phase: 'vehicle', tags: [...tags, ...collapseNearTags()], other: null });
  const acc = collectVehicleModifiers(actor, context, { extraSources });
  const sets = acc.sets ?? {};
  const rated = ratedMove({ full, set: sets.move, adds: acc.adds, multipliers: acc.multipliers });
  // A `moveMode` row gives its mode at the rated Move (a halved Move halves it too)
  const atMove = acc.atMove ?? new Map();
  const modes = {};
  const modeSources = {};
  for (const mode of Object.values(MOVE_MODES)) {
    if (mode.id === 'move') continue;
    modes[mode.id] = Math.max(mode.stored ? feet(actor?.system?.attributes?.speed?.[mode.stored]) : 0, feet(sets[mode.id]), atMove.has(mode.id) ? rated : 0);
    if (atMove.has(mode.id)) modeSources[mode.id] = atMove.get(mode.id);
  }
  return { full, rated, modes, modeSources, sources: acc.breakdown };
}

setMoveScalarReader((actor) => creatureMoveOf(actor).rated);

/** The feet a creature's token (or its mount's, for the scope `mount`) has moved since its movement history was cleared; no mount or no token reads 0. */
setMovedScalarReader((actor, scope) => {
  const creature = scope === 'mount' ? mountOf(actor) : actor;
  const token = creature?.getActiveTokens?.()[0];
  return movedFeet(token?.document ?? token ?? null);
});
