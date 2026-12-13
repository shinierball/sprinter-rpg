/**
 * Movement costs beyond Move and Step (core pp. 69-70): the arithmetic the token ruler's cost function uses. A move of `d`
 * feet costs `d x terrain + d x extra`, where `terrain` is the Difficult Terrain factor (1 or 2) and `extra` is 1 for climbing,
 * swimming, crawling and burrowing (a Climb or Swim Move waives its own), so Difficult Terrain plus a crawl is `3d`, not `4d`.
 */

/** Extra feet per foot moved, by Foundry movement action id; `waivedBy` names the `creatureMoveOf().modes` key that removes it. */
export const MOVE_EXTRA = Object.freeze({
  walk: Object.freeze({ extra: 0 }), // +1 while prone: a walk by a creature that bears Take Down costs as a crawl
  climb: Object.freeze({ extra: 1, waivedBy: 'climb' }),
  swim: Object.freeze({ extra: 1, waivedBy: 'swim' }),
  crawl: Object.freeze({ extra: 1 }),
  burrow: Object.freeze({ extra: 1 }), // the book's innate list names Climb, Fly and Swim, not Burrow
  jump: Object.freeze({ extra: 0 }) // costs Move, nothing more (the leap is a Skill Check)
});

/**
 * @param {{ action: string, modes?: Record<string, number>, prone?: boolean }} args `modes` is `creatureMoveOf(actor).modes`
 * @returns {0|1} the extra feet of Move per foot moved with this action
 */
export function modeExtraOf({ action, modes = {}, prone = false }) {
  const row = MOVE_EXTRA[action];
  if (!row) return 0;
  if (action === 'walk') return prone ? MOVE_EXTRA.crawl.extra : 0;
  if (row.waivedBy && Number(modes?.[row.waivedBy]) > 0) return 0;
  return row.extra;
}

/**
 * @param {{ terrainCost: number, distance: number, extra: number }} args `terrainCost` is Foundry's already-measured terrain cost
 *   (distance x difficulty)
 * @returns {number} the cost; an infinite or non-numeric terrain cost (a wall, an impassable region) passes through
 */
export function movementCost({ terrainCost, distance, extra }) {
  if (!Number.isFinite(terrainCost)) return terrainCost;
  return terrainCost + (Number(distance) || 0) * (Number(extra) || 0);
}

/**
 * Difficult Terrain is a state, not a stack: overlapping regions take the highest difficulty.
 * @param {Array<{ name?: string, difficulty?: number }>} effects the resolved terrain effects of the regions a segment crosses
 * @returns {number} the largest `difficulty` among the `difficulty` effects, 1 when there is none
 */
export function highestDifficulty(effects) {
  let highest = 1;
  for (const effect of effects ?? []) {
    if (effect?.name !== 'difficulty') continue;
    const d = Number(effect.difficulty);
    if (Number.isFinite(d) && d > highest) highest = d;
  }
  return highest;
}

/** Darkness counts as Difficult Terrain (p. 69): one extra foot per foot, so the ground's difficulty is 2. */
const DARK_DIFFICULTY = 2;

/** The moves darkness slows (Question 5258: every measured move but burrow; Question 5270 b: these six, no other). */
const DARK_SLOWED_ACTIONS = Object.freeze(['walk', 'crawl', 'climb', 'jump', 'swim', 'fly']);

/** Whether darkness slows this action at all (a segment it cannot slow needs no light read). */
export function darkSlows(action) {
  return DARK_SLOWED_ACTIONS.includes(action);
}

/**
 * @param {{ action: string, band: ('bright'|'dim'|'dark'|null), exempt?: boolean }} args `band` is the light at the space entered
 * @returns {number} the difficulty darkness gives this move: 2 in the dark for a slowed action and a creature that cannot see
 *   in the dark, else 1
 */
export function darkDifficulty({ action, band, exempt = false }) {
  return band === 'dark' && !exempt && darkSlows(action) ? DARK_DIFFICULTY : 1;
}

/**
 * Dark sight that reaches the next grid space shows the ground being entered (p. 69: such a creature treats darkness as bright).
 * @param {{ darkvision?: number, darkvisionUnlimited?: boolean }} senses `collectSenses(actor)`
 * @param {number} gridFeet feet per grid space
 * @returns {boolean}
 */
export function seesInDark(senses, gridFeet) {
  if (senses?.darkvisionUnlimited === true) return true;
  const reach = Number(senses?.darkvision);
  return Number.isFinite(reach) && Number.isFinite(gridFeet) && gridFeet > 0 && reach >= gridFeet;
}
