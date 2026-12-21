/**
 * src/data/builders/hub-payload.mjs
 * `buildHubPayload(spec)`: the JournalEntry creation payload of a neighborhood or a quest (10.78 6.3). Reached as
 * `buildPayload('neighborhood', spec)` and `buildPayload('quest', spec)`. Pure: no Foundry globals needed.
 *
 * The payload is `buildJournalPayload`'s (prose pages, the `journalKey` flag) with one page of subtype `hub` put first.
 * Rules the engine and the canon importer stand on:
 *  - a given `key` is never replaced by one derived from the name (a canon spec's name is blank or a placeholder);
 *  - a row is never dropped for being blank and a blank string stays blank (a hydrator fills only paths that exist);
 *  - play state (`done`, an NPC's `status`, `defeated`, the quest's status, the handout) is never read from a spec;
 *  - an unknown id, a quest block on a neighborhood, the list or reference field the kind does not use, and a reference
 *    to a row that does not exist are kept and warned about, never dropped or moved.
 *
 * Warnings go to `options.warnings` as `buildJournalPayload` does.
 */
import { buildJournalPayload, PAGE_SORT_STEP } from './journal-payload.mjs';
import { HUB_KINDS, hubKind } from '../hub/kinds.mjs';
import { HUB_ITEM_ROLES, QUEST_SCOPES, SCENARIO_SIDES } from '../hub/states.mjs';
import { ADVERSARY_BAND_IDS } from '../rules/adversary-power.mjs';
import { entryRowOf } from '../../utils/hub/scenario-entry.mjs';
import { hubKey, hubTag } from '../../utils/hub/key.mjs';
import { finiteOrNull, firstScalar, proseText } from '../../utils/first-scalar.mjs';
import { cleanTagQuery, normalizeTagList } from '../../utils/tag/tag-query.mjs';

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** The id prefix of each list's rows, used when a spec row gives no `id`. */
export const ID_PREFIX = Object.freeze({ quarters: 'q', stages: 't', scenes: 'v', mobs: 'm', npcs: 'n', bosses: 'b', clues: 'c', items: 'i', traps: 'r', scenarios: 's', groups: 'g' });

export function buildHubPayload(spec = {}, options = {}) {
  const warnings = Array.isArray(options?.warnings) ? options.warnings : null;
  const warn = (path, message, code = 'spec') => {
    if (warnings) warnings.push({ path, message, code });
    else console.warn(`Sprinter RPG | ${path}: ${message}`);
  };
  const input = isPlainObject(spec) ? spec : {};

  const typeWord = proseText(firstScalar(input.type));
  const kindId = Object.hasOwn(HUB_KINDS, typeWord) ? typeWord : 'neighborhood';
  if (kindId !== typeWord) warn('type', `"${typeWord}" is not a hub kind; built as a neighborhood`);
  const kind = hubKind(kindId);
  const other = kind.id === 'quest' ? hubKind('neighborhood') : hubKind('quest');

  const name = proseText(input.name);
  if (!name) warn('name', 'hub has no name');
  let key = hubKey(input.key);
  if (!key) key = hubKey(name);
  if (!key) { warn('key', 'hub has no key and no name to derive one from; using "hub"'); key = 'hub'; }
  const tag = hubTag(kind.id, key);

  const id = (row, prefix, index) => proseText(firstScalar(row.id)) || `${prefix}${index + 1}`;
  const str = (raw) => proseText(raw);
  /** The rows of one list: a non-array is warned about and read as empty, a non-object row is skipped. */
  const listOf = (raw, path, build) => {
    if (raw === undefined || raw === null) return [];
    if (!Array.isArray(raw)) { warn(path, 'must be an array; treated as empty'); return []; }
    const out = [];
    raw.forEach((row, i) => {
      if (!isPlainObject(row)) { warn(`${path}[${i}]`, 'row is not an object; skipped'); return; }
      out.push(build(row, i, `${path}[${i}]`));
    });
    return out;
  };
  const checkOf = (raw) => {
    const c = isPlainObject(raw) ? raw : {};
    return { check: str(c.check), difficulty: finiteOrNull(firstScalar(c.difficulty, null)) };
  };
  const knownOrWarn = (value, list, path, label) => {
    if (value && !list.includes(value)) warn(path, `unknown ${label} "${value}"; kept`);
    return value;
  };
  /** A referring row's two reference fields; the field the kind does not use is kept and warned about. */
  const refsOf = (row, path) => {
    const refs = { quarter: str(row.quarter), stage: str(row.stage) };
    if (refs[other.ref]) warn(`${path}.${other.ref}`, `a ${kind.id} has no ${other.ref}; kept as given`);
    return refs;
  };

  const divisions = (listName) => listOf(input[listName], listName, (row, i) => ({
    id: id(row, ID_PREFIX[listName], i), name: str(row.name), note: str(row.note), done: false
  }));
  const quarters = divisions('quarters');
  const stages = divisions('stages');
  const unusedList = kind.id === 'quest' ? quarters : stages;
  if (unusedList.length) warn(other.list, `a ${kind.id} has no ${other.list}; kept as given`);

  const scenes = listOf(input.scenes, 'scenes', (row, i, path) => ({
    id: id(row, ID_PREFIX.scenes, i), uuid: str(row.uuid), name: str(row.name), note: str(row.note), ...refsOf(row, path)
  }));

  const mobsIn = isPlainObject(input.mobs) ? input.mobs : {};
  const mobs = {
    query: isPlainObject(mobsIn.query) ? cleanTagQuery(mobsIn.query) : { all: [], any: [tag], none: [] },
    rows: listOf(mobsIn.rows, 'mobs.rows', (row, i) => ({
      id: id(row, ID_PREFIX.mobs, i), uuid: str(row.uuid), approach: str(row.approach), sway: checkOf(row.sway)
    }))
  };

  const npcs = listOf(input.npcs, 'npcs', (row, i, path) => ({
    id: id(row, ID_PREFIX.npcs, i), uuid: str(row.uuid), name: str(row.name), wants: str(row.wants), offers: str(row.offers), note: str(row.note),
    ...refsOf(row, path),
    help: checkOf(row.help),
    boon: { buff: str(isPlainObject(row.boon) ? row.boon.buff : '') },
    status: 'unmet'
  }));

  const bosses = listOf(input.bosses, 'bosses', (row, i, path) => ({
    id: id(row, ID_PREFIX.bosses, i), uuid: str(row.uuid), name: str(row.name), note: str(row.note), ...refsOf(row, path), wants: str(row.wants), defeated: false,
    clues: listOf(row.clues === undefined ? undefined : (Array.isArray(row.clues) ? row.clues.map((c) => (isPlainObject(c) ? c : { text: c })) : row.clues), `${path}.clues`, (clue, j) => ({
      id: id(clue, ID_PREFIX.clues, j), text: str(clue.text)
    }))
  }));

  const items = listOf(input.items, 'items', (row, i, path) => ({
    id: id(row, ID_PREFIX.items, i), uuid: str(row.uuid), name: str(row.name), note: str(row.note), ...refsOf(row, path),
    role: knownOrWarn(str(row.role), HUB_ITEM_ROLES, `${path}.role`, 'item role') || 'found'
  }));

  const traps = listOf(input.traps, 'traps', (row, i, path) => ({
    id: id(row, ID_PREFIX.traps, i), uuid: str(row.uuid), name: str(row.name), note: str(row.note), ...refsOf(row, path)
  }));

  const scenarios = listOf(input.scenarios, 'scenarios', (row, i, path) => ({
    id: id(row, ID_PREFIX.scenarios, i), name: str(row.name), text: str(row.text), ...refsOf(row, path), scene: str(row.scene),
    band: knownOrWarn(str(row.band), ADVERSARY_BAND_IDS, `${path}.band`, 'band'),
    boss: Boolean(row.boss), startCombat: Boolean(row.startCombat), hidden: Boolean(row.hidden),
    side: knownOrWarn(str(row.side), SCENARIO_SIDES, `${path}.side`, 'side') || 'hostile',
    groups: listOf(row.groups, `${path}.groups`, (group, j, groupPath) => ({
      id: id(group, ID_PREFIX.groups, j), uuid: str(group.uuid), roster: Boolean(group.roster), count: str(group.count), band: knownOrWarn(str(group.band), ADVERSARY_BAND_IDS, `${groupPath}.band`, 'band'),
      side: knownOrWarn(str(group.side), SCENARIO_SIDES, `${groupPath}.side`, 'side'), zone: str(group.zone),
      entry: str(group.entry), fixed: Boolean(group.fixed)
    }))
  }));

  // A reference names a row of this hub's own list for the kind; the kind's unused field was warned about above.
  const known = { quarter: new Set(quarters.map((r) => r.id)), stage: new Set(stages.map((r) => r.id)) };
  const checkRefs = (rowsList, listName) => rowsList.forEach((row, i) => {
    const value = row[kind.ref];
    if (value && !known[kind.ref].has(value)) warn(`${listName}[${i}].${kind.ref}`, `no ${kind.ref} has id "${value}"; kept`);
  });
  [['scenes', scenes], ['npcs', npcs], ['bosses', bosses], ['items', items], ['traps', traps], ['scenarios', scenarios]].forEach(([listName, rowsList]) => checkRefs(rowsList, listName));
  scenarios.forEach((row, i) => {
    if (row.scene && !scenes.some((s) => s.id === row.scene)) warn(`scenarios[${i}].scene`, `no scenes row has id "${row.scene}"; kept`);
  });

  // An entry names one row of this hub's own npcs, bosses, items or traps (D5); one that does not is kept and warned about.
  scenarios.forEach((row, i) => row.groups.forEach((group, j) => {
    if (group.entry && !entryRowOf({ npcs, bosses, items, traps }, group.entry)) {
      warn(`scenarios[${i}].groups[${j}].entry`, `no row matches entry "${group.entry}"; kept`);
    }
  }));

  const questIn = isPlainObject(input.quest) ? input.quest : {};
  if (input.quest !== undefined && kind.id !== 'quest') warn('quest', 'a neighborhood has no quest block; kept as given');
  const quest = {
    scope: knownOrWarn(str(questIn.scope), QUEST_SCOPES, 'quest.scope', 'quest scope'),
    goal: str(questIn.goal), reward: str(questIn.reward), status: 'unannounced'
  };

  const floorRaw = firstScalar(input.floor, null);
  let floor = 1;
  if (floorRaw !== null && floorRaw !== '') {
    const n = finiteOrNull(floorRaw);
    if (n !== null && Number.isInteger(n) && n >= 1) floor = n;
    else warn('floor', `floor "${floorRaw}" is not a whole number of 1 or more; using 1`);
  }

  const system = {
    kind: kind.id, key, floor,
    theme: str(input.theme), summary: str(input.summary), pitch: str(input.pitch),
    tags: normalizeTagList(input.tags), vocabulary: normalizeTagList(input.vocabulary),
    quarters, stages, scenes, mobs, npcs, bosses, items, traps,
    grind: { table: str(isPlainObject(input.grind) ? input.grind.table : '') },
    scenarios, quest, handout: ''
  };

  const payload = buildJournalPayload({ _id: input._id, name, key: tag, folder: input.folder, pages: input.pages }, { warnings });
  const page = { name: name || tag, type: 'hub', title: { show: false, level: 1 }, system, sort: PAGE_SORT_STEP / 2 };
  const pageId = proseText(firstScalar(input.hubPageId));
  if (pageId) page._id = pageId;
  payload.pages.unshift(page);
  return payload;
}
