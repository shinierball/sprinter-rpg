/**
 * src/utils/hub/edit.mjs
 * The edit sheet's context (10.78b1): `hubEditContext(system, deps)` turns the stored hub into what the edit templates
 * print. Pure: everything that needs Foundry comes in as `deps` (the same ones `hubViewContext` takes). Every list row
 * carries its list path (`list`) and its `id`, which the row buttons and inputs hand back to `src/utils/hub/rows.mjs`.
 * The kind's own division list and reference field come from `hubKind`; the other pair is never read (10.78 D16), and a
 * row whose reference names no division keeps it as a selected "Unknown quarter/stage" option.
 */
import { hubKind } from '../../data/hub/kinds.mjs';
import { HUB_ITEM_ROLES, QUEST_SCOPES, SCENARIO_SIDES } from '../../data/hub/states.mjs';
import { ADVERSARY_BAND_IDS } from '../../data/rules/adversary-power.mjs';
import { proseText } from '../first-scalar.mjs';
import { SCENARIO_ENTRY_LISTS, scenarioEntryValue } from './scenario-entry.mjs';
import { SAFE_UUID } from './view.mjs';

const rowsOf = (value) => (Array.isArray(value) ? value.filter((row) => row && typeof row === 'object') : []);
const str = (value) => proseText(value);

/** The tab ids of the edit sheet in order; the division tab is the kind's own list. */
function hubTabIds(kindId) {
  return ['identity', hubKind(kindId).list, 'scenes', 'mobs', 'people', 'boss', 'items', 'traps', 'grinding', 'fights'];
}

/**
 * @param {object} system a hub page's `system`
 * @param {import('./view.mjs').HubViewDeps} deps
 * @returns {Promise<object>} the template context
 */
export async function hubEditContext(system, deps) {
  const { t, resolve, buffName, tagDefinition, enrich } = deps;
  const hub = system && typeof system === 'object' ? system : {};
  const kind = hubKind(hub.kind);
  /** A stored HTML field and its enriched text (the editor shows the enriched text while it is closed). */
  const htmlOf = async (value, key = 'note') => ({ [key]: str(value), [`${key}Html`]: await enrich(str(value)) });
  const divisions = [];
  for (const row of rowsOf(hub[kind.list])) divisions.push({ id: str(row.id), name: str(row.name), ...(await htmlOf(row.note)), done: row.done === true });
  const refLabel = t(kind.rowLabelKey);
  const unknownRef = t(kind.ref === 'quarter' ? 'COG.Hub.View.UnknownQuarter' : 'COG.Hub.View.UnknownStage');
  const unknown = (id) => t('COG.Hub.View.Unknown', { id });

  /** The one reference select every referring row has: the kind's rows plus a blank (D16). */
  const refOf = (row, list) => {
    const current = str(row?.[kind.ref]);
    const known = !current || divisions.some((d) => d.id === current);
    const options = [{ id: '', name: '', selected: !current }, ...divisions.map((d) => ({ id: d.id, name: d.name || d.id, selected: d.id === current }))];
    if (!known) options.push({ id: current, name: unknownRef, selected: true });
    return { field: kind.ref, label: refLabel, options, unknown: !known, list, row: str(row?.id) };
  };
  /** A row's linked document: what `link.hbs` prints (a content link, `uuid` blank when the text is not a safe uuid), '' label for none, `broken` when it resolves to nothing. */
  const docOf = async (uuid) => {
    const id = str(uuid);
    if (!id) return { uuid: '', label: '', broken: false, icon: '' };
    if (!SAFE_UUID.test(id)) return { uuid: '', label: id, broken: true, icon: '' };
    const doc = await resolve(id);
    return { uuid: id, label: str(doc?.name) || id, broken: !doc, icon: str(doc?.icon) };
  };
  const options = (ids, current, labelOf) => {
    const list = ids.includes(current) || !current ? ids : [...ids, current];
    return list.map((id) => ({ id, label: ids.includes(id) ? labelOf(id) : unknown(id), selected: id === current }));
  };
  const checkOf = (c) => ({ check: str(c?.check), difficulty: Number.isFinite(Number(c?.difficulty)) && c?.difficulty !== null && c?.difficulty !== '' ? Number(c.difficulty) : '' });

  const base = (row, list) => ({ id: str(row.id), list });

  const scenes = [];
  for (const row of rowsOf(hub.scenes)) {
    scenes.push({ ...base(row, 'scenes'), uuid: str(row.uuid), name: str(row.name), note: str(row.note), ref: refOf(row, 'scenes'), unlink: true, doc: await docOf(row.uuid) });
  }
  const mobRows = [];
  for (const row of rowsOf(hub.mobs?.rows)) {
    mobRows.push({ ...base(row, 'mobs.rows'), uuid: str(row.uuid), approach: str(row.approach), sway: checkOf(row.sway), doc: await docOf(row.uuid) });
  }
  const query = hub.mobs?.query ?? {};
  const bucket = (id) => (Array.isArray(query[id]) ? query[id].map(str).filter(Boolean) : [])
    .map((tag) => ({ id: tag, label: tagDefinition(tag)?.label || tag, defined: Boolean(tagDefinition(tag)) }));
  const people = [];
  for (const row of rowsOf(hub.npcs)) {
    const boon = str(row.boon?.buff);
    people.push({
      ...base(row, 'npcs'), uuid: str(row.uuid), name: str(row.name), wants: str(row.wants), offers: str(row.offers), ...(await htmlOf(row.note)),
      ref: refOf(row, 'npcs'), help: checkOf(row.help), status: str(row.status), doc: await docOf(row.uuid),
      boon: { id: boon, name: boon ? (buffName(boon) || unknown(boon)) : '' }
    });
  }
  const bosses = [];
  for (const [i, row] of rowsOf(hub.bosses).entries()) {
    bosses.push({
      ...base(row, 'bosses'), uuid: str(row.uuid), name: str(row.name), ...(await htmlOf(row.note)), wants: str(row.wants), ref: refOf(row, 'bosses'),
      defeated: row.defeated === true, doc: await docOf(row.uuid),
      cluesList: `bosses.${i}.clues`,
      clues: await Promise.all(rowsOf(row.clues).map(async (c) => ({ ...base(c, `bosses.${i}.clues`), ...(await htmlOf(c.text, 'text')) })))
    });
  }
  const items = [];
  for (const row of rowsOf(hub.items)) {
    const role = str(row.role) || HUB_ITEM_ROLES[0];
    items.push({
      ...base(row, 'items'), uuid: str(row.uuid), name: str(row.name), note: str(row.note), ref: refOf(row, 'items'), doc: await docOf(row.uuid),
      roles: options([...HUB_ITEM_ROLES], role, (id) => t(`COG.Hub.View.Role.${id}`))
    });
  }
  const traps = [];
  for (const row of rowsOf(hub.traps)) {
    traps.push({ ...base(row, 'traps'), uuid: str(row.uuid), name: str(row.name), note: str(row.note), ref: refOf(row, 'traps'), doc: await docOf(row.uuid) });
  }
  // The band selects (10.95 D8): a blank first, then Table 49's four bands; a stored id the table does not know stays, selected.
  const bandOptions = (current, blankKey) => [
    { id: '', label: t(blankKey), selected: !current },
    ...options([...ADVERSARY_BAND_IDS], current, (id) => t(`COG.CombatSim.Band.${id}`)).filter((o) => o.id !== '')
  ];
  // The entry select: one optgroup per hub list, each option `<list>:<rowId>`; a stored value that names no listed row stays, selected.
  const entryLists = { npcs: people, bosses, items, traps };
  const entryTabKey = { npcs: 'COG.Hub.View.People', bosses: 'COG.Hub.View.Boss', items: 'COG.Hub.View.Items', traps: 'COG.Hub.View.Traps' };
  const entryOptions = (current) => {
    const groups = SCENARIO_ENTRY_LISTS.map((list) => ({
      label: t(entryTabKey[list]),
      options: entryLists[list].map((row) => {
        const id = scenarioEntryValue(list, row.id);
        return { id, label: row.name || row.doc.label || row.id, selected: id === current };
      })
    }));
    const known = !current || groups.some((g) => g.options.some((o) => o.selected));
    return { blank: { id: '', label: t('COG.Hub.Edit.EntryNone'), selected: !current }, groups: groups.filter((g) => g.options.length), unknown: known ? null : { id: current, label: unknown(current), selected: true } };
  };
  const sceneIds = rowsOf(hub.scenes).map((r) => str(r.id));
  const sceneLabel = (id) => str(rowsOf(hub.scenes).find((r) => str(r.id) === id)?.name) || id;
  const scenarios = [];
  for (const [i, row] of rowsOf(hub.scenarios).entries()) {
    scenarios.push({
      ...base(row, 'scenarios'), name: str(row.name), text: str(row.text), ref: refOf(row, 'scenarios'), bands: bandOptions(str(row.band), 'COG.Hub.Edit.BandDefault'),
      boss: row.boss === true, startCombat: row.startCombat === true, hidden: row.hidden === true,
      sceneOptions: [{ id: '', label: '', selected: !str(row.scene) }, ...options(sceneIds, str(row.scene), sceneLabel).filter((o) => o.id !== '' )],
      sides: options([...SCENARIO_SIDES], str(row.side) || SCENARIO_SIDES[0], (id) => t(`COG.Hub.Edit.Side.${id}`)),
      groupsList: `scenarios.${i}.groups`,
      groups: rowsOf(row.groups).map((g) => ({
        ...base(g, `scenarios.${i}.groups`), uuid: str(g.uuid), roster: g.roster === true, count: str(g.count), band: str(g.band), zone: str(g.zone),
        isEntry: Boolean(str(g.entry)), fixed: g.fixed === true,
        bands: bandOptions(str(g.band), 'COG.Hub.Edit.BandFollows'), entries: entryOptions(str(g.entry)),
        sides: [{ id: '', label: '', selected: !str(g.side) }, ...options([...SCENARIO_SIDES], str(g.side), (id) => t(`COG.Hub.Edit.Side.${id}`)).filter((o) => o.id !== '')]
      }))
    });
  }
  const scope = str(hub.quest?.scope);
  const scopeIds = [...QUEST_SCOPES];
  const grindRef = str(hub.grind?.table);

  return {
    kind: kind.id,
    kindLabel: t(kind.labelKey),
    key: str(hub.key),
    isPlace: kind.place,
    showQuest: kind.id === 'quest',
    listName: kind.list,
    listLabel: t(kind.listLabelKey),
    refLabel,
    floor: Number(hub.floor) || 1,
    theme: str(hub.theme),
    ...(await htmlOf(hub.summary, 'summary')),
    ...(await htmlOf(hub.pitch, 'pitch')),
    quest: {
      goal: str(hub.quest?.goal),
      reward: str(hub.quest?.reward),
      scopes: [{ id: '', label: '', selected: !scope }, ...options(scopeIds, scope, (id) => t(`COG.Hub.View.Scope.${id}`)).filter((o) => o.id !== '')]
    },
    division: { list: kind.list, label: t(kind.listLabelKey), rows: divisions.map((d) => ({ ...d, list: kind.list })) },
    scenes, mobRows, people, bosses, items, traps, scenarios,
    queryBuckets: ['all', 'any', 'none'].map((id) => ({ id, label: t(`COG.Hub.View.Query${id[0].toUpperCase()}${id.slice(1)}`), tags: bucket(id) })),
    grind: { ref: grindRef, ...(await docOf(grindRef)) },
    vocabulary: (Array.isArray(hub.vocabulary) ? hub.vocabulary : []).map(str).filter(Boolean).map((id) => {
      const def = tagDefinition(id);
      return { id, label: def?.label || id, description: str(def?.description), defined: Boolean(def) };
    }),
    tabs: hubTabIds(kind.id).map((id) => ({ id, label: id === kind.list ? t(kind.listLabelKey) : t(`COG.Hub.Edit.Tab.${id}`) }))
  };
}
