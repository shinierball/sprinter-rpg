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
import { TRAP_DROP_SQUARES } from '../../data/rules/trap-rules.mjs';
import { createScenarioRegion, sceneHubTrapKeys } from './scenario-regions.mjs';
import { itemRegionSpec, trapRegionSpec } from '../../utils/obstacle/region-data.mjs';
import { loadActors, worldActorOf } from '../combat/sim/sim-session.mjs';

/** The token flag naming the fight a token came from: `{ hub, scenario, group }` (`hub` is the hub's tag). */
export const SCENARIO_TOKEN_FLAG = 'scenario';

/** Token dispositions by the side a group stands on. */
const DISPOSITION_OF_SIDE = Object.freeze({ hostile: 'HOSTILE', neutral: 'NEUTRAL', friendly: 'FRIENDLY' });
export const dispositionOf = (side) => globalThis.CONST?.TOKEN_DISPOSITIONS?.[DISPOSITION_OF_SIDE[side] ?? 'HOSTILE'];

/**
 * The one place an actor becomes token creation data and the tokens are created (a scenario's groups and a generator's spawns).
 * Each token is its actor's `getTokenDocument` at its point, with the side's disposition, hidden or not, and the flags the caller
 * stamps; `tagsOf` adds tag ids to the token's own copy of the actor's tags (`delta.system.tags`), in the same create call.
 * One `createEmbeddedDocuments('Token', …)` for all of them.
 * @param {object} scene the Scene the tokens are created on
 * @param {Array<{ actor: object }>} wanted one entry per token, in creation order
 * @param {Array<{ x: number, y: number }>} points the top-left pixel of each wanted entry (same order)
 * @param {{ hidden?: boolean, dispositionOf?: (entry: object, index: number) => number|undefined, flagsOf?: (entry: object, index: number) => object|null, tagsOf?: (entry: object, index: number) => string[] }} [options]
 * @returns {Promise<object[]>} the created TokenDocuments, in `wanted` order
 */
export async function createActorTokens(scene, wanted, points, { hidden = false, dispositionOf: dispositionFor, flagsOf, tagsOf } = {}) {
  const data = [];
  for (const [index, entry] of wanted.entries()) {
    const made = (await entry.actor.getTokenDocument({ ...points[index], disposition: dispositionFor?.(entry, index), hidden: hidden === true })).toObject();
    const extra = [...new Set((tagsOf?.(entry, index) ?? []).filter((tag) => typeof tag === 'string' && tag))];
    if (extra.length) {
      const own = Array.isArray(entry.actor.system?.tags) ? entry.actor.system.tags.filter((tag) => typeof tag === 'string') : [];
      made.delta = { ...(made.delta ?? {}), system: { ...(made.delta?.system ?? {}), tags: [...new Set([...own, ...extra])] } };
    }
    const flags = flagsOf?.(entry, index);
    data.push(flags ? withFlags({ ...made, ...points[index] }, flags) : { ...made, ...points[index] });
  }
  return data.length ? scene.createEmbeddedDocuments('Token', data) : [];
}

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
 * Where each wanted footprint stands: each zone's groups first, in that zone's Region (`zonePoints`), then whatever the zone
 * could not take, and every group with no zone on the scene, in the anchor's spiral (`formationPoints`).
 * @param {Array<{ group: { zone?: string } }>} wanted in placement order
 * @param {{ zones: Record<string, object>, anchor: { x: number, y: number }, grid: number, widthOf: (entry: object) => number }} context
 * @returns {Array<{ x: number, y: number }>} one point per wanted entry
 */
function layoutPoints(wanted, { zones, anchor, grid, widthOf }) {
  const points = new Array(wanted.length);
  const loose = [];
  for (const zoneKey of new Set(wanted.map(({ group }) => group.zone).filter((key) => key && Object.hasOwn(zones, key)))) {
    const indexes = wanted.map((w, i) => (w.group.zone === zoneKey ? i : -1)).filter((i) => i >= 0);
    const spots = zonePoints(zones[zoneKey], indexes.map((i) => widthOf(wanted[i])), grid);
    indexes.forEach((i, k) => { if (spots[k]) points[i] = spots[k]; else loose.push(i); });
  }
  wanted.forEach((w, i) => { if (!points[i] && !loose.includes(i)) loose.push(i); });
  const spiral = formationPoints(anchor, loose.map((i) => widthOf(wanted[i])), grid);
  loose.forEach((i, k) => { points[i] = spiral[k]; });
  return points;
}

/**
 * @param {object} scene the Scene the tokens are created on
 * @param {{ groups: Array<{ id: string, side: string, zone?: string, members: Array<{ uuid: string, count: number }> }> }} plan `planScaledScenario`'s result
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
  const widthOf = ({ actor }) => Number(actor.prototypeToken?.width) || 1;
  const points = layoutPoints(wanted, { zones, anchor, grid, widthOf });
  const created = await createActorTokens(scene, wanted, points, {
    hidden,
    dispositionOf: ({ group }) => dispositionOf(group.side),
    flagsOf: ({ group }) => ({ [SCENARIO_TOKEN_FLAG]: { hub, scenario, group: group.id } })
  });
  const byGroup = {};
  created.forEach((token, index) => { (byGroup[wanted[index].group.id] ??= []).push(token.id); });
  return { tokenIds: created.map((t) => t.id), byGroup, missing };
}

/**
 * The scaled scenario's placement (10.95 D7): the plan's token groups as `placeGroups` stands them, and each trap and item group
 * as a one-square Region (`scenario-regions.mjs`), all laid out in one pass so no token stands on a Region. A trap whose key the
 * scene already holds is skipped, and so is a second group naming the same key in this run. Nothing blocks: a group whose actor
 * or item cannot be found counts in `missing` and the rest is placed.
 * @param {object} scene
 * @param {{ groups: Array<{ id: string, side: string, zone?: string, kind?: string, trapKey?: string, members: Array<{ uuid: string, count: number }> }> }} plan `planScaledScenario`'s result
 * @param {{ anchor?: { x: number, y: number }, hub: string, scenario: string, hidden?: boolean, zones?: Record<string, object> }} options as `placeGroups`
 * @returns {Promise<{ tokenIds: string[], regionIds: string[], byGroup: Record<string, string[]>, missing: number, skippedTraps: string[] }|null>} null for a non-GM
 */
export async function placeScenario(scene, plan, { anchor, hub, scenario, hidden = false, zones = {} } = {}) {
  if (globalThis.game?.user?.isGM !== true || !scene) return null;
  const isActors = (group) => (group.kind ?? 'actors') === 'actors';
  const actors = await actorsOf({ groups: plan.groups.filter(isActors) });
  const items = await loadActors(plan.groups.filter((g) => !isActors(g)).flatMap((g) => g.members.map((m) => m.uuid)));
  const keys = sceneHubTrapKeys(scene);
  const skippedTraps = [];
  const wanted = [];
  let missing = 0;
  for (const group of plan.groups) {
    if (isActors(group)) {
      for (const member of group.members) {
        const actor = actors.get(member.uuid);
        if (!actor) { missing += member.count; continue; }
        for (let n = 0; n < member.count; n += 1) wanted.push({ group, actor });
      }
      continue;
    }
    const item = items.get(group.members[0]?.uuid);
    if (!item) { missing += 1; continue; }
    if (group.kind === 'trap') {
      if (keys.has(group.trapKey)) { skippedTraps.push(group.trapKey); continue; }
      keys.add(group.trapKey);
      wanted.push({ group, spec: trapRegionSpec(item, { trapKey: group.trapKey, userId: globalThis.game.user.id ?? '' }) });
    } else {
      wanted.push({ group, spec: itemRegionSpec(item, { hidden }) });
    }
  }
  const grid = Number(scene.grid?.size) || Number(globalThis.canvas?.grid?.size) || 0;
  const widthOf = (entry) => (entry.actor ? Number(entry.actor.prototypeToken?.width) || 1 : TRAP_DROP_SQUARES);
  const points = layoutPoints(wanted, { zones, anchor, grid, widthOf });
  const mark = (group) => ({ [SCENARIO_TOKEN_FLAG]: { hub, scenario, group: group.id } });
  const standing = wanted.map((entry, index) => ({ entry, point: points[index] })).filter(({ entry }) => entry.actor);
  const created = await createActorTokens(scene, standing.map(({ entry }) => entry), standing.map(({ point }) => point), {
    hidden,
    dispositionOf: (entry) => dispositionOf(entry.group.side),
    flagsOf: (entry) => mark(entry.group)
  });
  const tokenGroups = standing.map(({ entry }) => entry.group.id);
  const byGroup = {};
  created.forEach((token, index) => { (byGroup[tokenGroups[index]] ??= []).push(token.id); });
  const regionIds = [];
  for (const [index, entry] of wanted.entries()) {
    if (!entry.spec) continue;
    const region = await createScenarioRegion(scene, points[index], entry.spec, mark(entry.group));
    if (region) regionIds.push(region.id);
  }
  return { tokenIds: created.map((t) => t.id), regionIds, byGroup, missing, skippedTraps };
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
