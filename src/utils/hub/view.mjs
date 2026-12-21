/**
 * src/utils/hub/view.mjs
 * The read-only view of a hub page (10.78a2): `hubViewContext(system, deps)` turns the stored hub into what
 * `templates/journal/hub/summary.hbs` prints. Pure: everything that needs Foundry (words, links, buff and tag names) comes
 * in as `deps`, so a test drives it with plain objects. The kind's own list and reference field come from `hubKind`:
 * the list and the field the kind does not use are never read (10.78 D16).
 */
import { hubKind } from '../../data/hub/kinds.mjs';
import { HUB_ITEM_ROLES, QUEST_SCOPES } from '../../data/hub/states.mjs';
import { proseText } from '../first-scalar.mjs';

/** The characters a Foundry uuid is made of; anything else is shown as text and never put in a link. */
export const SAFE_UUID = /^[\w.-]+$/;

const rowsOf = (value) => (Array.isArray(value) ? value.filter((row) => row && typeof row === 'object') : []);
/** Every value the view reads is text: a comma is part of it, never a list delimiter (`proseText`, not `firstScalar`). */
const str = (value) => proseText(value);

/**
 * @typedef {object} HubViewDeps
 * @property {(key: string, data?: object) => string} t localised words
 * @property {(uuid: string) => Promise<{ name: string, icon?: string }|null>|{ name: string, icon?: string }|null} resolve the document a uuid names, null when it cannot be found
 * @property {(identifier: string) => string} buffName the name of a catalog buff, '' when it is not known
 * @property {(tagId: string) => { label: string }|null|undefined} tagDefinition
 * @property {(html: string) => Promise<string>} enrich Foundry's `enrichHTML` over stored rich text (Question 5512 b): the page's
 *   HTML fields (`summary`, quarter and stage notes, NPC and boss notes, clue text) are HTML, printed through `{{editor}}`
 * @property {boolean} [showClues] clue notes are GM-only
 */

/**
 * @param {object} system a hub page's `system`
 * @param {HubViewDeps} deps
 * @returns {Promise<object>} the template context
 */
export async function hubViewContext(system, deps) {
  const { t, resolve, buffName, tagDefinition, enrich, showClues = false } = deps;
  const hub = system && typeof system === 'object' ? system : {};
  const kind = hubKind(hub.kind);
  const divisions = rowsOf(hub[kind.list]);
  const refLabel = t(kind.rowLabelKey);
  const unknown = (id) => t('COG.Hub.View.Unknown', { id });

  /** Where a row sits: the name of the kind's own division it points at, '' for none, "Unknown (id)" for a row that is gone. */
  const where = (row) => {
    const id = str(row?.[kind.ref]);
    if (!id) return '';
    const division = divisions.find((d) => d.id === id);
    return division ? (str(division.name) || id) : t(kind.ref === 'quarter' ? 'COG.Hub.View.UnknownQuarter' : 'COG.Hub.View.UnknownStage');
  };
  /**
   * What the template prints for a row's document: a content link (Foundry's own `a[data-link]` anchor, printed by
   * `link.hbs` with every value escaped) when the row has a uuid of safe characters, else the row's own name.
   */
  const link = async (uuid, fallbackName = '') => {
    const id = str(uuid);
    if (!id || !SAFE_UUID.test(id)) return { uuid: '', label: fallbackName, broken: false, icon: '' };
    const doc = await resolve(id);
    return { uuid: id, label: str(doc?.name) || fallbackName || id, broken: !doc, icon: str(doc?.icon) };
  };
  const named = async (row, extra = {}) => ({ id: str(row.id), ...(await link(row.uuid, str(row.name))), name: str(row.name), where: where(row), ...extra });

  const scope = str(hub.quest?.scope);
  const query = hub.mobs?.query ?? {};
  const chip = (tagId) => {
    const def = tagDefinition(tagId);
    return { id: tagId, label: def?.label || tagId, defined: Boolean(def) };
  };
  const queryChips = (list) => (Array.isArray(list) ? list.map((id) => chip(str(id))).filter((c) => c.id) : []);

  const itemRows = [];
  for (const row of rowsOf(hub.items)) itemRows.push(await named(row, { note: str(row.note), role: str(row.role) || HUB_ITEM_ROLES[0] }));
  const roleGroups = HUB_ITEM_ROLES.map((role) => ({ id: role, label: t(`COG.Hub.View.Role.${role}`), rows: itemRows.filter((r) => r.role === role) }));
  // A role the list does not know is kept and shown under its own id (Principle 4).
  for (const role of [...new Set(itemRows.map((r) => r.role))].filter((r) => !HUB_ITEM_ROLES.includes(r))) {
    roleGroups.push({ id: role, label: unknown(role), rows: itemRows.filter((r) => r.role === role) });
  }

  const trapRows = [];
  for (const row of rowsOf(hub.traps)) trapRows.push(await named(row, { note: str(row.note) }));

  const html = (value) => enrich(str(value));

  const people = [];
  for (const row of rowsOf(hub.npcs)) {
    const boonId = str(row.boon?.buff);
    people.push(await named(row, {
      wants: str(row.wants), offers: str(row.offers), note: await html(row.note),
      boon: boonId ? (buffName(boonId) || t('COG.Hub.View.UnknownBuff', { id: boonId })) : ''
    }));
  }

  const bosses = [];
  for (const row of rowsOf(hub.bosses)) {
    const clues = [];
    if (showClues) for (const c of rowsOf(row.clues)) clues.push({ id: str(c.id), text: await html(c.text) });
    bosses.push(await named(row, { wants: str(row.wants), note: await html(row.note), defeated: row.defeated === true, clues }));
  }

  const mobRows = [];
  for (const row of rowsOf(hub.mobs?.rows)) mobRows.push(await named(row, { approach: str(row.approach) }));

  const sceneRows = [];
  for (const row of rowsOf(hub.scenes)) sceneRows.push(await named(row, { note: str(row.note) }));

  const scenarios = rowsOf(hub.scenarios).map((row) => ({ id: str(row.id), name: str(row.name), text: str(row.text), where: where(row) }));

  const list = [];
  for (const row of divisions) list.push({ id: str(row.id), name: str(row.name), note: await html(row.note), done: row.done === true });
  const sections = {
    list,
    scenes: sceneRows,
    mobs: mobRows,
    people,
    bosses,
    items: roleGroups.filter((group) => group.rows.length),
    traps: trapRows,
    scenarios
  };
  const grindRef = str(hub.grind?.table);

  return {
    kind: kind.id,
    kindLabel: t(kind.labelKey),
    isPlace: kind.place,
    showQuest: kind.id === 'quest',
    floorLabel: t('COG.Hub.View.Floor', { floor: Number(hub.floor) || 1 }),
    theme: str(hub.theme),
    summary: await html(hub.summary),
    pitch: await html(hub.pitch),
    quest: {
      scopeLabel: !scope ? '' : (QUEST_SCOPES.includes(scope) ? t(`COG.Hub.View.Scope.${scope}`) : unknown(scope)),
      goal: str(hub.quest?.goal),
      reward: str(hub.quest?.reward)
    },
    listLabel: t(kind.listLabelKey),
    refLabel,
    ...sections,
    queryChips: { all: queryChips(query.all), any: queryChips(query.any), none: queryChips(query.none) },
    hasQuery: ['all', 'any', 'none'].some((k) => queryChips(query[k]).length),
    grind: { ref: grindRef, ...(await link(grindRef, grindRef)) },
    vocabulary: (Array.isArray(hub.vocabulary) ? hub.vocabulary : []).map((id) => chip(str(id))).filter((c) => c.id),
    showClues
  };
}
