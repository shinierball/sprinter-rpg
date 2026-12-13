/**
 * Movement costs beyond Move and Step (core pp. 69-70): climbing, swimming, crawling and burrowing cost an extra
 * foot per foot (a Climb or Swim Move waives its own), a walk while prone costs as a crawl, a jump costs only its distance, and
 * overlapping Difficult Terrain does not compound. Installed once at init, in Foundry's own movement actions and terrain
 * slot, so the action picker, regions and ruler labels are Foundry's and the movement bands read the result unchanged.
 * Measured only: nothing blocks (Directive 2).
 */
import { creatureMoveOf } from '../documents/actor/actor-move.mjs';
import { collectActorTags } from '../documents/active-tags.mjs';
import { FALL_LANDING_CONDITION } from '../data/rules/falling.mjs';
import { collectSenses } from '../utils/character/senses.mjs';
import { lightBandAtPoint } from '../utils/attack/scene-light.mjs';
import { MOVE_EXTRA, modeExtraOf, movementCost, highestDifficulty, darkSlows, darkDifficulty, seesInDark } from '../utils/combat/movement-cost.mjs';

/** The cost function a token gets for one action while the flag is on: the actor is read once, when the path is measured. */
function costFunctionFor(tokenDoc, action) {
  const actor = tokenDoc?.actor ?? null;
  const modes = actor ? creatureMoveOf(actor).modes : {};
  const prone = actor ? collectActorTags(actor).has(TAKE_DOWN_TAG) : false;
  const extra = modeExtraOf({ action, modes, prone });
  return (terrainCost, from, to, distance) => movementCost({ terrainCost, distance, extra });
}

/** The light band at the centre of the space a segment enters, at that space's own height; null when nothing can be read. */
function lightBandEntering(to, token) {
  try {
    const grid = globalThis.canvas?.grid;
    if (!grid || !to) return null;
    if (grid.isGridless) {
      // Gridless: `to` is the token's top-left at the segment's end (coarse: the whole segment is judged by the light there)
      const half = (grid.size ?? 0) / 2;
      const width = Number(token?.width) || 1;
      const height = Number(token?.height) || 1;
      return lightBandAtPoint({ x: to.x + width * half, y: to.y + height * half, elevation: Number(to.elevation ?? token?.elevation) || 0 });
    }
    const centre = grid.getCenterPoint(to);
    return lightBandAtPoint({ x: centre.x, y: centre.y, elevation: Number(centre.elevation ?? token?.elevation) || 0 });
  } catch {
    return null;
  }
}

/**
 * The terrain cost with darkness added (core p. 69: dark ground is Difficult Terrain, which a creature that sees in the dark
 * ignores). Darkness and a region's difficulty do not stack: the larger wins. The actor's dark sight is read once per
 * measurement and each distinct space's light once; a segment of an action darkness does not slow reads no light.
 */
function darkTerrainCostFunction(token, terrainCost) {
  const actor = token?.actor ?? null;
  const exempt = actor ? seesInDark(collectSenses(actor), globalThis.canvas?.dimensions?.distance) : false;
  const bands = new Map();
  const bandAt = (to) => {
    const key = `${to?.i ?? to?.x},${to?.j ?? to?.y},${to?.k ?? to?.elevation ?? 0}`;
    if (!bands.has(key)) bands.set(key, lightBandEntering(to, token));
    return bands.get(key);
  };
  return (from, to, distance, segment) => {
    const cost = terrainCost(from, to, distance, segment);
    if (exempt || !darkSlows(segment?.action)) return cost;
    const difficulty = darkDifficulty({ action: segment.action, band: bandAt(to), exempt });
    return difficulty === 1 ? cost : Math.max(cost, distance * difficulty);
  };
}

/** The prone condition (Take Down), named once by the falling rule that lands a creature in it. */
const TAKE_DOWN_TAG = FALL_LANDING_CONDITION;

let notedForeignAction = false;
let notedForeignTerrain = false;

/**
 * At init: wrap the cost function of the actions in `MOVE_EXTRA`, and swap `CONFIG.Token.movement.TerrainData` for a class that
 * takes the highest difficulty of overlapping regions. Each is left alone (one console note) when a module already replaced it.
 * @param {object} [config] `CONFIG`
 * @param {Function|undefined} [coreTerrain] Foundry's own `TerrainData`
 * @returns {{ actions: string[], terrain: boolean }} the action ids wrapped, and whether the terrain class was swapped
 */
export function installMovementCosts(config = globalThis.CONFIG, coreTerrain = globalThis.foundry?.data?.TerrainData) {
  const result = { actions: [], terrain: false };
  const movement = config?.Token?.movement;
  if (!movement) return result;
  for (const id of Object.keys(MOVE_EXTRA)) {
    const descriptor = movement.actions?.[id];
    if (!descriptor) continue;
    if (descriptor.getCostFunction) {
      if (!notedForeignAction) console.log(`Sprinter RPG | Another module set the cost of a movement action: its movement costs are unchanged`);
      notedForeignAction = true;
      continue;
    }
    descriptor.getCostFunction = (tokenDoc) => costFunctionFor(tokenDoc, id);
    result.actions.push(id);
  }
  if (coreTerrain && movement.TerrainData === coreTerrain) {
    movement.TerrainData = class extends coreTerrain {
      static resolveTerrainEffects(effects, options) {
        const difficulty = highestDifficulty(effects);
        return difficulty === 1 ? null : new this({ difficulty });
      }

      static getMovementCostFunction(token, options) {
        const terrainCost = super.getMovementCostFunction(token, options);
        return darkTerrainCostFunction(token, terrainCost);
      }
    };
    result.terrain = true;
  } else if (coreTerrain && !notedForeignTerrain) {
    console.log('Sprinter RPG | Another module replaced the terrain data: overlapping Difficult Terrain still compounds');
    notedForeignTerrain = true;
  }
  return result;
}
