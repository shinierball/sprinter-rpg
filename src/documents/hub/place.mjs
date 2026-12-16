/**
 * src/documents/hub/place.mjs
 * Putting a fight's tokens on a scene (10.78e, D9). One `createEmbeddedDocuments('Token', …)` for every token of every group:
 * each made from its world actor's `getTokenDocument` (the pet-release pattern), on the side its group stands on, hidden when
 * the scenario is, and stamped with the `scenario` flag that finds them again. A compendium actor is imported once per
 * uuid. Tokens form up around one anchor (`formationPoints`); the GM drags them afterwards. GM only.
 */
import { zonePoints } from './spawn-zone.mjs';
import { formationPoints } from '../../utils/hub/formation.mjs';
import { readFlag, withFlags } from '../../utils/flags.mjs';
import { loadActors, worldActorOf } from '../combat/sim/sim-session.mjs';

/** The token flag naming the fight a token came from: `{ hub, scenario, group }` (`hub` is the hub's tag). */
export const SCENARIO_TOKEN_FLAG = 'scenario';

/** Token dispositions by the side a group stands on. */
const DISPOSITION_OF_SIDE = Object.freeze({ hostile: 'HOSTILE', neutral: 'NEUTRAL', friendly: 'FRIENDLY' });
const dispositionOf = (side) => globalThis.CONST?.TOKEN_DISPOSITIONS?.[DISPOSITION_OF_SIDE[side] ?? 'HOSTILE'];

/** The world actors a plan needs, by uuid; a uuid that no longer resolves is left out. */
async function actorsOf(plan) {
  const uuids = plan.groups.flatMap((g) => g.members.map((m) => m.uuid));
  const loaded = await loadActors(uuids);
  const out = new Map();
  for (const [uuid, doc] of loaded) {
    const actor = await worldActorOf(doc);
    if (actor) out.set(uuid, actor);
  }
  return out;
}

/**
 * @param {object} scene the Scene the tokens are created on
 * @param {{ groups: Array<{ id: string, side: string, zone?: string, members: Array<{ uuid: string, count: number }> }> }} plan `planScenario`'s result
 * @param {{ anchor?: { x: number, y: number }, hub: string, scenario: string, hidden?: boolean, zones?: Record<string, object> }} options
 *   `hub` is the hub's tag, `scenario` the scenario's row id; `zones` are `sceneSpawnZones(scene)`: a group whose `zone` is one of them lands inside that Region, the rest form up around `anchor`
 * @returns {Promise<{ tokenIds: string[], byGroup: Record<string, string[]>, missing: number }|null>} null for a non-GM; `missing` counts the tokens whose actor could not be found
 */
export async function placeGroups(scene, plan, { anchor, hub, scenario, hidden = false, zones = {} } = {}) {
  if (globalThis.game?.user?.isGM !== true || !scene) return null;
  const actors = await actorsOf(plan);
  const wanted = [];
  let missing = 0;
  for (const group of plan.groups) {
    for (const member of group.members) {
      const actor = actors.get(member.uuid);
      if (!actor) { missing += member.count; continue; }
      for (let n = 0; n < member.count; n += 1) wanted.push({ group, actor });
    }
  }
  const grid = Number(scene.grid?.size) || Number(globalThis.canvas?.grid?.size) || 0;
  const points = new Array(wanted.length);
  const widthOf = ({ actor }) => Number(actor.prototypeToken?.width) || 1;
  // Each zone's groups first, in the Region; the rest take the anchor's spiral
  const loose = [];
  for (const zoneKey of new Set(wanted.map(({ group }) => group.zone).filter((key) => key && Object.hasOwn(zones, key)))) {
    const indexes = wanted.map((w, i) => (w.group.zone === zoneKey ? i : -1)).filter((i) => i >= 0);
    const spots = zonePoints(zones[zoneKey], indexes.map((i) => widthOf(wanted[i])), grid);
    indexes.forEach((i, k) => { if (spots[k]) points[i] = spots[k]; else loose.push(i); });
  }
  wanted.forEach((w, i) => { if (!points[i] && !loose.includes(i)) loose.push(i); });
  const spiral = formationPoints(anchor, loose.map((i) => widthOf(wanted[i])), grid);
  loose.forEach((i, k) => { points[i] = spiral[k]; });
  const data = [];
  for (const [index, { group, actor }] of wanted.entries()) {
    const made = (await actor.getTokenDocument({ ...points[index], disposition: dispositionOf(group.side), hidden: hidden === true })).toObject();
    data.push(withFlags({ ...made, ...points[index] }, { [SCENARIO_TOKEN_FLAG]: { hub, scenario, group: group.id } }));
  }
  const created = data.length ? await scene.createEmbeddedDocuments('Token', data) : [];
  const byGroup = {};
  created.forEach((token, index) => { (byGroup[wanted[index].group.id] ??= []).push(token.id); });
  return { tokenIds: created.map((t) => t.id), byGroup, missing };
}

/** The tokens on the scene that a scenario of that hub placed. @returns {object[]} */
export function scenarioTokens(scene, hub, scenario) {
  return Array.from(scene?.tokens ?? []).filter((token) => {
    const flag = readFlag(token, SCENARIO_TOKEN_FLAG);
    return flag?.hub === hub && flag?.scenario === scenario;
  });
}

/** Delete that scenario's tokens (only those; the same scenario id on another hub is left). GM only. @returns {Promise<number>} how many were removed */
export async function removeScenarioTokens(scene, hub, scenario) {
  if (globalThis.game?.user?.isGM !== true) return 0;
  const ids = scenarioTokens(scene, hub, scenario).map((t) => t.id);
  if (ids.length) await scene.deleteEmbeddedDocuments('Token', ids);
  return ids.length;
}
