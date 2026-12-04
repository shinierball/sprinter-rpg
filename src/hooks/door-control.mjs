/**
 * The door control and the Search window's lock row. A non-GM clicking a LOCKED door opens the Lock prompt for the token they
 * control (or their one owned token) instead of only hearing "locked"; every other click is core's. The GM's click is always
 * core's. The Search window lists a locked door with a "Lock" row that opens the same prompt.
 */
import { obstaclesForPlayers } from '../data/rules/obstacle-rules.mjs';
import { registerSearchRow } from '../utils/obstacle/search-rows.mjs';
import { isLockedDoor } from '../utils/obstacle/lock-host.mjs';
import { openLockPrompt } from '../apps/lock-prompt.mjs';

const LEFT_BUTTON = 0;

/** The tokens a user controls on the canvas that they own. */
const controlledOwned = () => Array.from(globalThis.canvas?.tokens?.controlled ?? []).map((t) => t.document ?? t).filter((t) => t?.actor && t.isOwner === true);

/** The token a player acts with at a door: the one they control, else their only owned token on the scene. */
function playerTokenFor(wall) {
  const controlled = controlledOwned();
  if (controlled.length) return controlled[0];
  const owned = Array.from(wall?.parent?.tokens ?? []).filter((t) => t?.actor && t.isOwner === true);
  return owned.length === 1 ? owned[0] : null;
}

/**
 * Whether this click on a door control should open the Lock prompt: a player (not the GM) with the feature on, a left click on
 * a locked door they could otherwise work, while the game is not paused, and a token to act with.
 * @param {object} wall the WallDocument
 * @param {{ button?: number }} event
 * @param {{ user?: object, paused?: boolean }} [context]
 * @returns {object|null} the token that acts, or null when core handles the click
 */
function tokenForLockClick(wall, event, { user = globalThis.game?.user, paused = globalThis.game?.paused } = {}) {
  if (!obstaclesForPlayers()) return null;
  if (!user || user.isGM || event?.button !== LEFT_BUTTON || paused) return null;
  if (typeof user.can === 'function' && !user.can('WALL_DOORS')) return null;
  return isLockedDoor(wall) ? playerTokenFor(wall) : null;
}

/** Build the door control class over core's. */
function buildDoorControlClass(Base) {
  return class COGDoorControl extends Base {
    /** @override */
    _onMouseDown(event) {
      const wall = this.wall?.document;
      const token = tokenForLockClick(wall, event);
      if (!token) return super._onMouseDown(event);
      event.stopPropagation();
      return openLockPrompt({ token, wall });
    }
  };
}

/** Register the door control class and the Search window's lock row. Called once from the init hook. */
export function registerDoorLockHooks() {
  const canvasConfig = globalThis.CONFIG?.Canvas;
  if (canvasConfig?.doorControlClass) canvasConfig.doorControlClass = buildDoorControlClass(canvasConfig.doorControlClass);
  registerSearchRow({
    id: 'locked',
    label: 'COG.Obstacle.LockRow.Label',
    appliesTo: (target, ctx) => target.kind === 'door' && isLockedDoor(target.doc) && (ctx?.isGM === true || obstaclesForPlayers()),
    run: (actor, target, ctx) => openLockPrompt({ token: ctx.token, wall: target.doc })
  });
}
