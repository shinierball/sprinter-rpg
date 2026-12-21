/**
 * src/apps/hub/context.mjs
 * What the Neighborhoods & Quests window prints (10.78c1): the list of hubs on the left and the selected hub on the right.
 * `hubDetailContext` builds on `hubViewContext` (the page's own view: links, "where" names, clue text) and replaces what the
 * window reads from the world instead of the page: the mobs its tag query finds (`hubMobs`) and its scenes, listed or only
 * tagged (`hubScenes`). One resolution per row: the roster functions fetch each document and the view reads it from them.
 */
import { hubKind } from '../../data/hub/kinds.mjs';
import { hubViewContext } from '../../utils/hub/view.mjs';
import { hubMobs, hubPeople, hubBosses, hubItems, hubTraps } from '../../documents/hub/roster.mjs';
import { hubScenes } from '../../documents/hub/scenes.mjs';
import { MOB_TIER_PREFIX } from '../../utils/tag/tag-mechanics.mjs';
import { NPC_HELP_STATES, QUEST_STATES } from '../../data/hub/states.mjs';
import { suggestedHelpDifficulty, hubFloor } from '../../data/rules/neighborhood-rules.mjs';
import { partyStatId, partyStatLabel } from '../../chat/party-check-card.mjs';

/** The tabs every hub has after its overview and its own division list, in order: id and label key. */
const COMMON_TABS = Object.freeze([
  ['mobs', 'COG.Hub.View.Mobs'],
  ['people', 'COG.Hub.View.People'],
  ['boss', 'COG.Hub.View.Boss'],
  ['items', 'COG.Hub.View.Items'],
  ['traps', 'COG.Hub.View.Traps'],
  ['grinding', 'COG.Hub.View.Grinding'],
  ['fights', 'COG.Hub.View.Scenarios']
]);
/** The tab shown first. */
export const FIRST_HUB_TAB = 'overview';

/**
 * The tabs of a hub kind: Overview, the kind's own division list (Quarters or Stages, never both), then the shared ones.
 * @param {string} kindId
 * @param {string} tab the active tab id; one the kind does not have reads as the first
 * @param {(key: string) => string} t
 * @returns {{ tabs: Array<{ id: string, label: string, active: boolean }>, tab: string }}
 */
export function hubTabs(kindId, tab, t) {
  const kind = hubKind(kindId);
  const all = [[FIRST_HUB_TAB, 'COG.Hub.Window.Overview'], [kind.list, kind.listLabelKey], ...COMMON_TABS];
  const active = all.some(([id]) => id === tab) ? tab : FIRST_HUB_TAB;
  return { tab: active, tabs: all.map(([id, key]) => ({ id, label: t(key), active: id === active })) };
}

/**
 * The left-hand list: neighborhoods, then quests; inside each, by floor (a pack entry has no floor until imported and goes in a
 * last group). A compendium entry carries "Import".
 * @param {Array<{ kind: string, key: string, name: string, floor: number|null, uuid: string, source: string }>} hubs
 * @param {{ selected?: { kind: string, key: string }|null, currentKey?: string, t: (key: string, data?: object) => string }} options
 */
export function hubListContext(hubs, { selected = null, currentKey = '', t }) {
  return ['neighborhood', 'quest'].map((kindId) => {
    const kind = hubKind(kindId);
    const entries = hubs.filter((h) => h.kind === kindId);
    const rowOf = (hub) => ({
      kind: hub.kind, key: hub.key, uuid: hub.uuid, name: hub.name || hub.key,
      selected: Boolean(selected) && selected.kind === hub.kind && selected.key === hub.key,
      isPack: hub.source === 'compendium',
      current: kind.place && hub.source === 'world' && hub.key === currentKey
    });
    const floors = [...new Set(entries.filter((h) => h.floor !== null).map((h) => h.floor))].sort((a, b) => a - b);
    const groups = floors.map((floor) => ({ label: t('COG.Hub.View.Floor', { floor }), hubs: entries.filter((h) => h.floor === floor).map(rowOf) }));
    const unplaced = entries.filter((h) => h.floor === null);
    if (unplaced.length) groups.push({ label: t('COG.Hub.Window.Compendium'), hubs: unplaced.map(rowOf) });
    return { kind: kindId, label: t(kind.labelKey), groups, empty: !entries.length };
  });
}

/** @param {{ name?: string, icon?: string }|null|undefined} doc @returns {{ icon: string }} */
const iconOf = (doc) => ({ icon: String(doc?.icon ?? '') });

/**
 * A status select's options: the known ids, plus the stored id when it is none of them ("Unknown (<id>)", kept, Principle 4).
 * @param {string[]} ids
 * @param {string} current the stored status
 * @param {(id: string) => string} label
 * @param {(key: string, data?: object) => string} t
 */
function statusOptions(ids, current, label, t) {
  const known = ids.includes(current) || current === '';
  const all = known ? ids.map((id) => ({ id, label: label(id) })) : [...ids.map((id) => ({ id, label: label(id) })), { id: current, label: t('COG.Hub.View.Unknown', { id: current }) }];
  return all.map((option) => ({ ...option, selected: option.id === current }));
}

/**
 * The People tab's rows: each NPC row with its status select, the check and Difficulty it calls for, its boon block (only when
 * the row names a boon) and the buttons its actor allows. The book's Difficulty for the floor is the field's placeholder.
 * @param {Array<object>} viewPeople `hubViewContext`'s rows (links, names, boon name)
 * @param {Array<object>} people `hubPeople`'s rows (`doc`, stored `help`, `boon`, `status`)
 * @param {{ floor: number, t: Function, holders: (npcId: string) => number, canTrade: (doc: object) => boolean }} env
 */
export function peopleContext(viewPeople, people, { floor, t, holders, canTrade }) {
  const raw = new Map(people.map((p) => [String(p.id ?? ''), p]));
  return viewPeople.map((row) => {
    const src = raw.get(row.id) ?? {};
    const doc = src.doc ?? null;
    const status = String(src.status ?? '');
    const check = String(src.help?.check ?? '').trim();
    const suggested = suggestedHelpDifficulty(floor);
    const held = row.boon ? holders(row.id) : 0;
    return {
      ...row,
      status,
      statusOptions: statusOptions(NPC_HELP_STATES, status || NPC_HELP_STATES[0], (id) => t(`COG.Hub.Status.${id}`), t),
      check,
      checkLabel: partyStatId(check) ? partyStatLabel(check) : check,
      difficulty: src.help?.difficulty ?? '',
      difficultyPlaceholder: suggested === null ? '' : String(suggested),
      canCheck: check !== '',
      canOpen: Boolean(doc),
      canPlace: Boolean(doc),
      canContract: doc?.type === 'mercenary',
      canTrade: Boolean(doc) && canTrade(doc),
      hasBoon: Boolean(row.boon),
      boonHolders: held,
      boonHeld: held > 0,
      boonOn: held > 0 ? t('COG.Hub.Window.BoonOn', { count: held }) : ''
    };
  });
}

/** A pinned mob row's suggested check (10.78g): the Skill or Stat and Difficulty it calls for, and whether the button shows. */
function swayContext(row, floor) {
  const check = String(row?.sway?.check ?? '').trim();
  const own = row?.sway?.difficulty;
  const suggested = suggestedHelpDifficulty(floor);
  return {
    swayCheck: check,
    swayLabel: partyStatId(check) ? partyStatLabel(check) : check,
    swayDifficulty: own === null || own === undefined || own === '' ? (suggested === null ? '' : String(suggested)) : String(own),
    canSway: check !== '' && Boolean(row?.id)
  };
}

/** The Overview tab's quest block: the stored status, its select and which buttons to offer. */
function questContext(system, t) {
  const status = String(system.quest?.status ?? '') || QUEST_STATES[0];
  return {
    status,
    canLog: status === 'active',
    options: statusOptions(QUEST_STATES, status, (id) => t(`COG.Hub.QuestStatus.${id}`), t),
    label: QUEST_STATES.includes(status) ? t(`COG.Hub.QuestStatus.${status}`) : t('COG.Hub.View.Unknown', { id: status })
  };
}

/**
 * The selected hub, for the right-hand side.
 * @param {object} page the world hub page
 * @param {{ name: string, tab?: string, currentKey?: string, deps: import('../../utils/hub/view.mjs').HubViewDeps, floor?: number }} options
 *   `placed(scenarioId)` is how many of that fight's tokens stand on the viewed scene; `deps` are the view's dependencies (words, resolver, buff names, tag definitions, enrichment); `floor` is the floor the mob list is read at
 */
export async function hubDetailContext(page, { name, tab = FIRST_HUB_TAB, currentKey = '', deps, floor, holders = () => 0, canTrade = () => false, grindPick = null, placed = () => 0 }) {
  const system = page.system ?? {};
  const kind = hubKind(system.kind);
  const [mobs, people, bosses, items, traps, scenes] = await Promise.all([
    hubMobs(page, floor === undefined ? undefined : { floor }), hubPeople(page), hubBosses(page), hubItems(page), hubTraps(page), hubScenes(page)
  ]);
  const docs = new Map();
  for (const row of [...people, ...bosses, ...items, ...traps]) if (row.uuid && row.doc) docs.set(row.uuid, row.doc);
  for (const entry of scenes) if (entry.scene) docs.set(String(entry.scene.uuid ?? ''), entry.scene);
  const resolve = (uuid) => (docs.has(uuid) ? docs.get(uuid) : deps.resolve(uuid));
  // The window is the GM's: clue text is shown.
  const view = await hubViewContext(system, { ...deps, resolve, showClues: true });
  const { t } = deps;

  const viewScenes = new Map(view.scenes.map((row) => [row.id, row]));
  const sceneRows = scenes.map(({ row, scene, listed, missing }) => (row
    ? { ...viewScenes.get(String(row.id ?? '')), listed, missing, hasScene: Boolean(scene) }
    : { id: '', uuid: String(scene.uuid ?? ''), label: String(scene.name ?? ''), broken: false, icon: '', where: '', note: '', listed, missing, hasScene: true }));

  const tierLabel = (tier) => (tier === 'none' ? '' : (deps.tagDefinition(`${MOB_TIER_PREFIX}${tier}`)?.label || tier));
  const bossTiers = new Map(bosses.map((b) => [String(b.id ?? ''), tierLabel(b.tier)]));
  const mobRows = mobs.map((m) => ({
    uuid: m.uuid, label: m.name || m.uuid, broken: m.missing === true, level: m.level ?? null, pinned: m.pinned, missing: m.missing === true,
    approach: String(m.row?.approach ?? ''), ...swayContext(m.row, hubFloor(system)), id: String(m.row?.id ?? ''), floor: m.designFloor ?? null, ...iconOf(docs.get(m.uuid))
  }));

  const { tabs, tab: active } = hubTabs(kind.id, tab, t);
  return {
    ...view,
    name,
    scenes: sceneRows,
    hasScenes: sceneRows.length > 0,
    scenarios: view.scenarios.map((row) => {
      const count = placed(row.id);
      return { ...row, placed: count, hasPlaced: count > 0, placedLabel: t('COG.Hub.Window.FightPlaced', { count }) };
    }),
    people: peopleContext(view.people, people, { floor: hubFloor(system), t, holders, canTrade }),
    mobs: mobRows,
    hasMobs: mobRows.length > 0,
    questStatus: kind.id === 'quest' ? questContext(system, t) : null,
    bosses: view.bosses.map((b) => ({ ...b, tier: bossTiers.get(b.id) ?? '' })),
    tabs,
    tab: active,
    tabIs: Object.fromEntries(tabs.map((entry) => [entry.id, entry.active])),
    divisionList: kind.list,
    showDivision: active === kind.list,
    isCurrent: kind.place && Boolean(system.key) && system.key === currentKey,
    canHaveParty: kind.place,
    // A quest can lend its table to the grind (10.78d D5); `using` is whether the GM's neighborhood pick is that table.
    grindUse: kind.id === 'quest' && view.grind?.ref ? { using: grindPick !== null && grindPick === view.grind.ref } : null
  };
}
