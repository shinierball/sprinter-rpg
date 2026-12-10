/**
 * The range-band model's constants: this system's reading of the book's feet (Table 3, p. 64; pp. 82-84) as five zones on
 * one line. The distance band between two combatants is `|zoneA - zoneB|`: 0 engaged, 1 near, 2 or more far.
 */
import { MELEE_REACH_FEET, DEFAULT_MOVE_FEET, DEFAULT_STEP_FEET } from '../../data/rules/attack-situation-rules.mjs';
import { rngIndex } from '../rng.mjs';

/** The most feet that count as each band: engaged 5, near 30 (one Move and a Step), far 60 (two). */
export const BAND_FEET = Object.freeze({
  engaged: MELEE_REACH_FEET,
  near: DEFAULT_MOVE_FEET + DEFAULT_STEP_FEET,
  far: 2 * (DEFAULT_MOVE_FEET + DEFAULT_STEP_FEET)
});

/** Where a combatant stands: the party's far and back zones, the clash, the mobs' back and far zones. */
export const ZONE = Object.freeze({ partyFar: -2, partyBack: -1, clash: 0, mobBack: 1, mobFar: 2 });

/** The most creatures one covered zone of an area attack hits, by the area's size in feet (this system's reading of p. 83-84, F5). */
const AREA_TARGETS_BY_SIZE = Object.freeze([{ upToFeet: 5, count: 2 }, { upToFeet: 10, count: 4 }, { upToFeet: 15, count: 6 }]);

/** The distance band between two zones: 0 apart is engaged, 1 near, 2 or more far. @returns {'engaged'|'near'|'far'} */
export function bandOf(zoneA, zoneB) {
  const apart = Math.abs(Number(zoneA) - Number(zoneB));
  return apart === 0 ? 'engaged' : apart === 1 ? 'near' : 'far';
}

/**
 * Whether an attack, heal or interrupt of `reachFeet` reaches from one zone to another: the band's feet are within the
 * reach. A ranged option with no range set (`reachFeet` null) reaches the far band.
 * @param {number|null|undefined} reachFeet
 */
export function reaches(reachFeet, zoneA, zoneB) {
  const feet = reachFeet === null || reachFeet === undefined ? BAND_FEET.far : Number(reachFeet);
  return BAND_FEET[bandOf(zoneA, zoneB)] <= feet;
}

/**
 * Screening (8.4.2): a mover may leave the clash for the enemy's back zone only while its side has more standing
 * combatants in the clash than the enemy side has; each enemy in the clash holds back one, the excess slip through.
 * @param {number} ownInClash standing combatants of the mover's side in the clash, the mover included
 * @param {number} enemyInClash standing enemy combatants in the clash
 */
export function canPass(ownInClash, enemyInClash) {
  return ownInClash > enemyInClash;
}

/** How many creatures one covered zone of an area of `sizeFeet` hits: 2, 4, 6, or everyone (`Infinity`) from 20 ft. */
function areaTargetCap(sizeFeet) {
  const size = Number(sizeFeet) || 0;
  const row = AREA_TARGETS_BY_SIZE.find((r) => size <= r.upToFeet);
  return row ? row.count : Infinity;
}

/**
 * The creatures an area attack hits (8.4.3): the chosen target's zone, and each neighbouring zone when the area is at least
 * one band wide (`BAND_FEET.near`); in a zone at most `areaTargetCap(size)` creatures, the chosen target first, the rest
 * drawn by the RNG from everyone standing there (both sides). The attacker is not among them.
 * @param {{ target: string, attacker?: string, size: number, standing: Array<{ id: string, zone: number }>, rng: { die: Function } }} p
 * @returns {string[]} ids, the chosen target first
 */
export function areaVictims({ target, attacker = '', size, standing, rng }) {
  const chosen = standing.find((c) => c.id === target);
  if (!chosen) return [];
  const cap = areaTargetCap(size);
  const reachZones = Number(size) >= BAND_FEET.near ? 1 : 0;
  const hit = [target];
  const zones = [chosen.zone, ...(reachZones ? [chosen.zone - 1, chosen.zone + 1] : [])];
  for (const zone of zones) {
    const pool = standing.filter((c) => c.zone === zone && c.id !== target && c.id !== attacker).map((c) => c.id);
    let room = zone === chosen.zone ? cap - 1 : cap;
    if (room >= pool.length) {
      hit.push(...pool);
      continue;
    }
    while (room > 0) {
      hit.push(...pool.splice(rngIndex(rng, pool.length), 1));
      room -= 1;
    }
  }
  return hit;
}
