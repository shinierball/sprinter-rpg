/**
 * src/documents/hub/run-scenario.mjs
 * Running one of a hub's fight scenarios (10.78e, D9): choose the scene, plan the groups, ask for the point the groups form up
 * around, place the tokens and, when the scenario says so, put them in the scene's combat (made or reused; never started).
 * Nothing blocks (Directive 2): a second run, a fight set on another scene and actors that cannot be found each ask first.
 * Reads neither `quarter` nor `stage`: where tokens land is the scene, the anchor and the zones (a group's `zone` names a `spawnZone` Region on the scene, 10.78f). GM only.
 */
import { hubTag } from '../../utils/hub/key.mjs';
import { WARN_NOTE, planScaledScenario } from '../../utils/hub/scenario-scale.mjs';
import { entryRowOf, parseScenarioEntry } from '../../utils/hub/scenario-entry.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { localiseKey } from '../../utils/lang-text.mjs';
import { hubMobs } from './roster.mjs';
import { placeGroups, placeScenario, scenarioTokens } from './place.mjs';
import { sceneHubTrapKeys } from './scenario-regions.mjs';
import { sceneSpawnZones } from './spawn-zone.mjs';
import { loadActors } from '../combat/sim/sim-session.mjs';
import { isGeneratorActor } from '../../utils/generator/generator-config.mjs';
import { isBossTags } from '../combat/sim/mob-pool.mjs';

const dialogApi = () => globalThis.foundry?.applications?.api?.DialogV2;

/** Whether the GM said yes to a plain question (a closed dialog is no). */
async function ask(titleKey, body) {
  const DialogV2 = dialogApi();
  if (typeof DialogV2?.confirm !== 'function') return false;
  return (await DialogV2.confirm({ window: { title: localiseKey(titleKey) }, content: `<p>${escapeAttr(body)}</p>`, modal: true, rejectClose: false })) === true;
}

/** Tell the GM something a fight did not do (never silent). */
const tellGm = (key, data) => globalThis.ui?.notifications?.info?.(localiseKey(key, data));
const warnGm = (key, data) => globalThis.ui?.notifications?.warn(localiseKey(key, data));

/** The scenario row of a hub page, or null. */
const scenarioOf = (page, scenarioId) => (Array.isArray(page?.system?.scenarios) ? page.system.scenarios : []).find((row) => row?.id === scenarioId) ?? null;

/** The party the Table 49 band is drawn for: the crawlers a player owns (never less than one). */
export function partySizeNow() {
  const crawlers = Array.from(globalThis.game?.actors ?? []).filter((a) => a.type === 'crawler' && Array.from(globalThis.game?.users ?? []).some((u) => !u.isGM && a.testUserPermission?.(u, 'OWNER')));
  return Math.max(1, crawlers.length);
}

/** What a pinned actor is for scaling: a crawler (any non-mob), a boss and a mob generator never resize (10.95 D3). */
function actorKindOf(doc) {
  if (doc.type !== 'mob') return 'character';
  if (isGeneratorActor(doc)) return 'generator';
  const tags = Array.isArray(doc.system?.tags) ? doc.system.tags.filter((t) => typeof t === 'string') : [];
  return isBossTags(tags) ? 'boss' : 'mob';
}

/**
 * The scaled preview (10.95 D3): the plan at a chosen Table 49 band, with the documents loaded once so `replan(band)` can redraw
 * synchronously for the run dialog. The same plan is then handed to `runScenario`.
 * @returns {Promise<{ scenario: object, partySize: number, band: string, plan: object, names: Map<string, string>, replan: (band: string) => object }|null>}
 *   `names` maps a uuid to the name the dialog shows; `replan` returns a fresh plan (dice rolled again) at that band
 */
export async function previewScenario(page, scenarioId, { partySize = partySizeNow(), band, rng, rollCount } = {}) {
  const scenario = scenarioOf(page, scenarioId);
  if (!scenario) return null;
  const system = page.system ?? {};
  const hub = hubTag(String(system.kind ?? ''), String(system.key ?? ''));
  const groups = Array.isArray(scenario.groups) ? scenario.groups : [];
  const roster = groups.some((g) => g?.roster) ? await hubMobs(page) : [];
  const entries = groups.map((g) => (parseScenarioEntry(g?.entry) ? entryRowOf(system, g.entry) : null));
  const pinned = groups.filter((g, i) => !entries[i] && !g?.roster && String(g?.uuid ?? '').trim()).map((g) => String(g.uuid).trim());
  const entryUuids = entries.map((row) => String(row?.uuid ?? '').trim()).filter(Boolean);
  const docs = await loadActors([...pinned, ...entryUuids]);
  const actorKinds = new Map(pinned.filter((uuid) => docs.has(uuid)).map((uuid) => [uuid, actorKindOf(docs.get(uuid))]));
  const names = new Map(roster.filter((e) => e.uuid && e.name).map((e) => [e.uuid, e.name]));
  for (const [uuid, doc] of docs) names.set(uuid, String(doc.name ?? ''));
  entries.forEach((row) => { const uuid = String(row?.uuid ?? '').trim(); if (uuid && !names.has(uuid)) names.set(uuid, String(row.name ?? '')); });
  // A trap the scene already holds (its key is on a Region) is shown as there; a targeted trap is placed for anyone, so say so
  const trapDocs = await loadActors(entries.map((row, i) => (parseScenarioEntry(groups[i]?.entry)?.list === 'traps' ? String(row?.uuid ?? '').trim() : '')).filter(Boolean));
  const keys = sceneHubTrapKeys((await rowScene(page, scenario)) ?? globalThis.canvas?.scene);
  const replan = (chosen) => {
    const planned = planScaledScenario(scenario, { system, hub, partySize, band: chosen, roster, actorKinds, rng, rollCount });
    const warnings = [...planned.warnings];
    const marked = planned.groups.map((g) => {
      if (g.kind !== 'trap') return g;
      if (trapDocs.get(g.members[0]?.uuid)?.system?.trap?.targeted === true) warnings.push({ kind: WARN_NOTE, group: groups.findIndex((row) => row?.id === g.id) + 1, text: localiseKey('COG.Hub.Fight.Plan.TargetedTrap', { name: g.label || trapDocs.get(g.members[0]?.uuid)?.name || '' }) });
      return { ...g, present: keys.has(g.trapKey) };
    });
    return withApproaches(page, { ...planned, groups: marked, warnings });
  };
  const plan = replan(band);
  return { scenario, partySize, band: plan.band, plan, names, replan };
}

/** Each group with the approach text (10.78g, D7) of its mobs' pinned rows, so the GM sees how they deal with crawlers before choosing a side. */
function withApproaches(page, plan) {
  const rows = Array.isArray(page?.system?.mobs?.rows) ? page.system.mobs.rows : [];
  const approachOf = (uuid) => String(rows.find((r) => r?.uuid === uuid)?.approach ?? '').trim();
  return { ...plan, groups: plan.groups.map((g) => ({ ...g, approach: [...new Set(g.members.map((m) => approachOf(m.uuid)).filter(Boolean))].join(' ') })) };
}

/** The scene a scenario is set on: the scenarios's `scenes[]` row when it resolves, else null. */
async function rowScene(page, scenario) {
  const row = (Array.isArray(page.system.scenes) ? page.system.scenes : []).find((r) => r?.id === scenario.scene);
  const uuid = String(row?.uuid ?? '').trim();
  if (!uuid) return null;
  try { return (await globalThis.fromUuid(uuid)) ?? null; } catch { return null; }
}

/** Where on the viewed scene to form up: the GM's click, else the scene's centre when no click can be had. null when dismissed. */
async function pickAnchor(scene) {
  const grid = Number(scene.grid?.size) || Number(globalThis.canvas?.grid?.size) || 0;
  const viewed = scene.id === globalThis.canvas?.scene?.id;
  if (viewed && typeof globalThis.canvas?.regions?.placeRegion === 'function') {
    tellGm('COG.Hub.Fight.ClickScene');
    const placed = await globalThis.canvas.regions.placeRegion(
      { name: scene.name, shapes: [{ type: 'circle', x: 0, y: 0, radius: grid / 2 }] },
      { create: false, allowRotation: false }
    );
    const shape = placed?.shapes?.[0];
    if (!shape || !Number.isFinite(Number(shape.x)) || !Number.isFinite(Number(shape.y))) return null;
    return { x: Number(shape.x), y: Number(shape.y) };
  }
  const rect = scene.dimensions?.sceneRect ?? { x: 0, y: 0, width: Number(scene.width) || 0, height: Number(scene.height) || 0 };
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

/** The scene's combat, made when there is none (not started). */
async function combatFor(scene) {
  const found = Array.from(globalThis.game?.combats ?? []).find((c) => (c.scene?.id ?? c.sceneId) === scene.id);
  return found ?? (await globalThis.Combat.create({ scene: scene.id }));
}

/**
 * @param {{ page: object, scenarioId: string, scene?: object, sides?: Record<string, string>, anchor?: { x: number, y: number }, plan?: object, partySize?: number, band?: string, rng?: object, rollCount?: Function }} request
 *   `sides` maps a group id to the side the GM chose for it; `plan` is a `previewScenario` plan to place as it is
 * @returns {Promise<{ tokenIds: string[], combat: object|null }|null>} null for a non-GM, an unknown scenario, or when the GM cancelled
 */
export async function runScenario({ page, scenarioId, scene, sides = {}, anchor, plan, partySize, band, rng, rollCount } = {}) {
  if (globalThis.game?.user?.isGM !== true) return null;
  const preview = plan ? { scenario: scenarioOf(page, scenarioId), plan } : await previewScenario(page, scenarioId, { partySize, band, rng, rollCount });
  const scenario = preview?.scenario;
  if (!scenario) { warnGm('COG.Hub.Fight.ScenarioGone'); return null; }
  // With no run dialog (a chat button), the plan's warnings have not been shown yet
  const planWarnings = preview.plan.warnings ?? [];
  if (!plan && planWarnings.length) warnGm('COG.Hub.Fight.PlanWarnings', { name: scenario.name, warnings: planWarnings.map((w) => w.text).join('; ') });
  if (!preview.plan.groups.some((g) => g.members.some((m) => m.count > 0))) { warnGm('COG.Hub.Fight.NoTokens', { name: scenario.name }); return null; }
  const viewed = globalThis.canvas?.scene ?? null;

  let target = scene ?? null;
  if (!target) {
    const set = await rowScene(page, scenario);
    target = set ?? viewed;
    if (set && viewed && set.id !== viewed.id) {
      const DialogV2 = dialogApi();
      const answer = await DialogV2?.wait?.({
        window: { title: localiseKey('COG.Hub.Fight.OtherSceneTitle') },
        content: `<p>${escapeAttr(localiseKey('COG.Hub.Fight.OtherScene', { scene: set.name }))}</p>`,
        buttons: [
          { action: 'view', label: localiseKey('COG.Hub.Fight.ViewIt'), default: true },
          { action: 'here', label: localiseKey('COG.Hub.Fight.PlaceHere') }
        ],
        modal: true,
        rejectClose: false
      });
      if (answer === 'view') await set.view?.();
      else if (answer === 'here') target = viewed;
      else return null;
    }
  }
  if (!target) { warnGm('COG.Hub.Fight.NoScene'); return null; }

  const hub = hubTag(String(page.system.kind ?? ''), String(page.system.key ?? ''));
  const groups = preview.plan.groups.map((g) => ({ ...g, side: sides[g.id] || g.side }));
  const asked = groups.flatMap((g) => g.members);
  const found = await loadActors(asked.map((m) => m.uuid));
  const lost = asked.filter((m) => !found.has(m.uuid)).reduce((sum, m) => sum + m.count, 0);
  if (lost > 0) {
    const all = asked.reduce((sum, m) => sum + m.count, 0);
    if (!(await ask('COG.Hub.Fight.LostTitle', localiseKey('COG.Hub.Fight.Lost', { lost, all })))) return null;
  }
  if (scenarioTokens(target, hub, scenarioId).length && !(await ask('COG.Hub.Fight.AgainTitle', localiseKey('COG.Hub.Fight.Again', { name: scenario.name })))) return null;

  // A group whose `zone` names a spawn zone on the scene stands in it; only the others need the GM's click (10.78f)
  const zones = sceneSpawnZones(target);
  const needsAnchor = groups.some((g) => g.members.length && !Object.hasOwn(zones, g.zone));
  const point = anchor ?? (needsAnchor ? await pickAnchor(target) : { x: 0, y: 0 });
  if (!point) return null;
  const options = { anchor: point, hub, scenario: scenarioId, hidden: scenario.hidden === true, zones };
  const placed = await placeScenario(target, { groups }, options);
  if (!placed) return null;
  if (placed.skippedTraps?.length) tellGm('COG.Hub.Fight.TrapsSkipped', { traps: placed.skippedTraps.map((key) => { const g = groups.find((row) => row.trapKey === key); return g?.label || found.get(g?.members?.[0]?.uuid)?.name || key; }).join(', ') });

  let combat = null;
  if (scenario.startCombat === true && placed.tokenIds.length) {
    combat = await combatFor(target);
    // A hidden token's combatant is hidden too, as Foundry's own "toggle combat" does, or the tracker names the ambush to every player
    const rows = placed.tokenIds.map((id) => {
      const token = target.tokens.get(id);
      return { tokenId: id, sceneId: target.id, actorId: token?.actorId, hidden: token?.hidden === true };
    });
    await combat.createEmbeddedDocuments('Combatant', rows);
  }
  return { tokenIds: placed.tokenIds, combat };
}

/**
 * "Place on scene" for a People row: the NPC's actor as one friendly token, on the viewed scene, where the GM clicks. GM only.
 * @param {{ page: object, npcId: string, anchor?: { x: number, y: number } }} request
 * @returns {Promise<string|null>} the token's id; null for a non-GM, a walk-on with no actor, or a dismissed click
 */
export async function placeNpc({ page, npcId, anchor } = {}) {
  const scene = globalThis.canvas?.scene;
  const row = (Array.isArray(page?.system?.npcs) ? page.system.npcs : []).find((r) => r?.id === npcId);
  const uuid = String(row?.uuid ?? '').trim();
  if (globalThis.game?.user?.isGM !== true || !uuid) return null;
  if (!scene) { warnGm('COG.Hub.Fight.NoScene'); return null; }
  const point = anchor ?? (await pickAnchor(scene));
  if (!point) return null;
  const hub = hubTag(String(page.system.kind ?? ''), String(page.system.key ?? ''));
  const plan = { groups: [{ id: String(npcId), side: 'friendly', members: [{ uuid, count: 1 }] }] };
  const placed = await placeGroups(scene, plan, { anchor: point, hub, scenario: '' });
  return placed?.tokenIds[0] ?? null;
}
