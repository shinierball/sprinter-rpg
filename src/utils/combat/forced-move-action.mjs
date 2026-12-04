/**
 * The movement action a push, pull or slide moves a token with (core p. 69: forced movement is not the creature's own, so it
 * costs none of its movement). Foundry animates it along the path, stops it at walls and fires the regions it crosses, and the
 * movement history keeps the action id, so readers can tell a push from a step afterwards. Registered once, at init:
 * Foundry freezes the movement actions right after that hook.
 */

/** The id stored in every movement-history waypoint a forced move reaches, so it never changes. No dot: select options are built from it. */
export const FORCED_MOVE_ACTION = 'cogForced';

const ACTION_LABEL = 'COG.ForcedMove.ActionLabel';

let notedForeign = false;

/**
 * Add the forced-movement action to Foundry's movement actions.
 * @param {object} [config] `CONFIG`
 * @returns {boolean} whether the action was added now; false when it already was, or another module holds the id
 */
export function registerForcedMoveAction(config = globalThis.CONFIG) {
  const actions = config?.Token?.movement?.actions;
  if (!actions || typeof actions !== 'object') return false;
  if (Object.hasOwn(actions, FORCED_MOVE_ACTION)) {
    if (actions[FORCED_MOVE_ACTION]?.label !== ACTION_LABEL && !notedForeign) {
      console.log(`Sprinter RPG | Another module took the movement action "${FORCED_MOVE_ACTION}": forced movement is unavailable`);
      notedForeign = true;
    }
    return false;
  }
  actions[FORCED_MOVE_ACTION] = {
    label: ACTION_LABEL,
    icon: 'fa-solid fa-arrows-up-down-left-right',
    order: (Number(actions.displace?.order) || 0) + 1,
    teleport: false,
    measure: true,
    walls: 'move',
    visualize: true,
    // a function: Foundry reads a boolean here wrongly
    canSelect: () => false,
    terrainAction: null,
    // a function, so the cost is 0 rather than Infinity * 0
    getCostFunction: () => () => 0
  };
  return true;
}

/** Whether the registered action under the id is this system's own (a module may have taken it). */
export function forcedMoveActionReady(config = globalThis.CONFIG) {
  return config?.Token?.movement?.actions?.[FORCED_MOVE_ACTION]?.label === ACTION_LABEL;
}

/**
 * @param {{ passed?: { waypoints?: Array<{ action?: string }> } }} movement a `moveToken` / `tokenMoveIn` movement
 * @returns {boolean} whether the movement's last passed waypoint is a forced move
 */
export function isForcedMovement(movement) {
  const waypoints = movement?.passed?.waypoints;
  return Array.isArray(waypoints) && waypoints.at(-1)?.action === FORCED_MOVE_ACTION;
}
