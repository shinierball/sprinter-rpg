/**
 * Mob generators: the engine modes a generator's stored shape chooses
 * from, and the pure cap rule. A generator is a mob actor tagged `mob.generator`; nothing here reads a document.
 */

/** What a generator spawns: one Actor by uuid, or a RollTable whose results are Actors (D4.1). Engine modes, not content. */
export const GENERATOR_PRODUCE_MODES = Object.freeze(['actor', 'table']);

/** Whether an automatic event spawns by itself or asks the GM first. */
export const GENERATOR_SPAWN_MODES = Object.freeze(['auto', 'ask']);

/** How far a `kill` trigger listens: within `range` feet, anywhere on the scene, or anywhere on the floor (D3.2). */
export const GENERATOR_KILL_SCOPES = Object.freeze(['radius', 'scene', 'floor']);

/** The check kind of a generator's skill disarm (`registerObstacleCheckKind`) and the `generatorDisarms` row kind that uses it. */
export const GENERATOR_DISARM_KIND = 'generator-disarm';
export const GENERATOR_SKILL_DISARM = 'skill';

/** The `generatorLink` Region behaviour: its type id, its roles (a `switch` shuts generators off, a `trigger` makes them spawn on entry) and the matching `generatorDisarms` kind and `generatorTriggers` event. */
export const GENERATOR_LINK_BEHAVIOR_TYPE = 'generatorLink';
export const GENERATOR_LINK_ROLES = Object.freeze(['switch', 'trigger']);
export const GENERATOR_SWITCH_DISARM = 'switch';
export const GENERATOR_ENTER_EVENT = 'enter';

/** The `system.identifier` of the Self Destruct skill a generator may carry; a dangerous disarm sets it off (core p. 328). */
export const SELF_DESTRUCT_IDENTIFIER = 'self-destruct';

/** What a disarmed generator leaves: `inert` (stays, `state.armed` false) or `remove` (the token is deleted). */
export const GENERATOR_ON_DISARM = Object.freeze(['inert', 'remove']);

const whole = (v) => Math.max(0, Math.trunc(Number(v)) || 0);

/**
 * How many of `want` spawns the caps allow (D3.4). A cap of 0 is no cap. `over` is what the caps refuse, shown to the GM with
 * a Rule Break button, never silently dropped (Directive 2); `reasons` names each cap that refused something.
 * @param {{ want: number, alive: number, spawned: number, caps: { maxAlive?: number, budget?: number } }} input
 *   `alive` spawned and not Dead on the scene; `spawned` the total it ever made (`state.spawned`)
 * @returns {{ allowed: number, over: number, reasons: ('maxAlive'|'budget')[] }}
 */
export function generatorAllowance({ want, alive, spawned, caps }) {
  const wanted = whole(want);
  const maxAlive = whole(caps?.maxAlive);
  const budget = whole(caps?.budget);
  const reasons = [];
  let allowed = wanted;
  if (maxAlive > 0) {
    const room = Math.max(0, maxAlive - whole(alive));
    if (wanted > room) reasons.push('maxAlive');
    allowed = Math.min(allowed, room);
  }
  if (budget > 0) {
    const left = Math.max(0, budget - whole(spawned));
    if (wanted > left) reasons.push('budget');
    allowed = Math.min(allowed, left);
  }
  return { allowed, over: wanted - allowed, reasons };
}
