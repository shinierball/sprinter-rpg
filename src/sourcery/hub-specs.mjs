/**
 * src/sourcery/hub-specs.mjs
 * `bookHubSpecs`: from a hubs recipe and its hydrated results to the specs `buildPayload('neighborhood' | 'quest', spec)` builds
 * (10.80 6.5). Pure but for `schemaFieldKind`'s read of `CONFIG`. The recipe is the structure (kind, floor, ids, row counts, links);
 * the book's words fill names, notes and prose pages. A paragraph field gets escaped `<p>` paragraphs when the hub model says
 * the field is an `HTMLField`, the book's characters when it says string (D14).
 */
import { schemaFieldKind } from './schema-kind.mjs';
import { escapeHtml, paragraphsHtml, stripControls } from './text.mjs';
import { placeholderName } from './redacted.mjs';
import { hubTag } from '../utils/hub/key.mjs';
import { ID_PREFIX } from '../data/builders/hub-payload.mjs';
import { parseScenarioEntry, scenarioEntryValue } from '../utils/hub/scenario-entry.mjs';

/** The name of the epigraph's prose page: our one generic label (D16), English as `placeholderName`'s words are. */
const EPIGRAPH_PAGE_NAME = 'Epigraph';

/** The hub fields the models of 10.78b1 make `HTMLField`s, by a representative path; used when no hub model is registered. */
const DEFAULT_HTML = new Set(['summary', 'pitch', 'quarters.0.note', 'stages.0.note', 'npcs.0.note', 'bosses.0.note', 'bosses.0.clues.0.text', 'scenarios.0.text']);

/** `render(path)(text)`: the field's form by the hub model's schema, else the default table's. */
function renderer() {
  const form = new Map();
  return (path) => {
    if (!form.has(path)) {
      const kind = schemaFieldKind({ type: 'hub', system: {} }, `system.${path}`);
      form.set(path, kind === null ? (DEFAULT_HTML.has(path) ? 'html' : 'string') : kind);
    }
    return text => (form.get(path) === 'html' ? paragraphsHtml(text) : stripControls(text));
  };
}

/** The ids of a hub's journal pages: `dcchub<NN>page<MMMM>` from the hub id's last two digits (16 characters each). */
const pageIdOf = (hubId, m) => `${hubId.slice(0, 6)}${hubId.slice(-2)}page${String(m).padStart(4, '0')}`;

/**
 * A hub's recipe scenarios as spec `scenarios` rows (10.95k D11). A group's `mob` row names the hub's `mobs` list by position and is
 * written as that mob's uuid; an `entry` is rewritten to the id the spec gives that row (`items` rows are numbered after the ones
 * this run does not write are dropped). A group whose row this run does not write is dropped with a problem line, and a scenario
 * left with no group goes with it. The name and text are the book's words from the `scenarios.<at>` target, else a neutral name.
 */
function scenarioRows(hub, { target, render, mobUuid, specItems, sceneCount, unlinkedNpcs, problems }) {
  const itemId = new Map();
  specItems.forEach(({ source }, k) => itemId.set(source, `${ID_PREFIX.items}${k + 1}`));
  const rows = [];
  for (const sc of hub.scenarios ?? []) {
    const lead = `${hub.id}.scenarios[${sc.at}]`;
    const groups = [];
    for (const g of sc.groups) {
      const row = { id: `${ID_PREFIX.groups}${g.at}`, uuid: '', roster: false, count: g.count === null ? '' : String(g.count), band: g.band, side: g.side, zone: g.zone, entry: '', fixed: g.fixed };
      if (g.mob) {
        row.uuid = mobUuid(hub.mobs[Number(g.mob.slice(ID_PREFIX.mobs.length)) - 1]);
        if (!row.uuid) { problems.push(`${lead}.groups[${g.at - 1}]: group dropped, its mob is not written by this run`); continue; }
      } else {
        const { list, id } = parseScenarioEntry(g.entry);
        const n = Number(id.slice(ID_PREFIX[list].length));
        const specId = list === 'items' ? itemId.get(n - 1) : (list === 'traps' ? null : id);
        if (!specId) { problems.push(`${lead}.groups[${g.at - 1}]: group dropped, ${g.entry} has no row in the spec`); continue; }
        // A person row the recipe links but this run did not write (a character with the importer off) is kept, with a blank uuid: the group has nothing to place.
        if (list === 'npcs' && unlinkedNpcs.has(n)) problems.push(`${lead}.groups[${g.at - 1}]: ${g.entry} is listed with no link, its document is not written by this run`);
        row.entry = scenarioEntryValue(list, specId);
      }
      groups.push(row);
    }
    if (!groups.length) { problems.push(`${lead}: scenario dropped, no group is left`); continue; }
    const words = target(`scenarios.${sc.at}`);
    const scene = sc.scene && Number(sc.scene.slice(ID_PREFIX.scenes.length)) <= sceneCount ? sc.scene : '';
    if (sc.scene && !scene) problems.push(`${lead}: scene ${sc.scene} is not a scene row of this hub, left blank`);
    rows.push({
      id: sc.id, name: stripControls(words?.name ?? '') || placeholderName('Encounter', sc.id.slice(ID_PREFIX.scenarios.length)), text: render('scenarios.0.text')(words?.body ?? ''),
      scene, band: sc.band, boss: sc.boss, startCombat: sc.startCombat, groups
    });
  }
  return rows;
}

/**
 * @param {{ hubs: object[] }} file a `readHubsFile` result
 * @param {Map<string, object>} results `hydrateBookHubs`' results by hub id
 * @param {{ mobUuid: (id: string) => string, npcUuid?: (id: string) => string, itemUuid: (item: { id: string, pack: string }) => string, tableUuid: (recipeId: string) => string|null, sceneOf?: (hubId: string) => { uuid: string }[] }} links
 *   each returns '' / null for a document this run does not write: that row is dropped, never left pointing at nothing;
 *   an NPC row takes its recipe's link through `npcUuid` (a mob or a character; default `mobUuid`) when that document is written by this run; `sceneOf` (optional, 10.94) lists the book-map
 *   scenes of a hub, each a `scenes` row `v<n>` linked by uuid; without it the spec has no `scenes` key
 * @returns {{ specs: object[], tagsByMob: Map<string, string[]>, problems: string[] }} `specs[i].sourcery` is `{ redacted?, emptied?, unverified? }`
 *   (targets and check keys, never text) for the commit's flag; the builder ignores it
 */
export function bookHubSpecs(file, results, { mobUuid, npcUuid = mobUuid, itemUuid, tableUuid, sceneOf }) {
  const specs = [];
  const tagsByMob = new Map();
  const problems = [];
  const render = renderer();
  for (const hub of file.hubs) {
    const result = results.get(hub.id);
    if (!result || result.resolution?.status !== 'resolved') continue;
    const target = t => result.parts.get(t);
    const quest = hub.kind === 'quest';
    const emptied = [...result.emptied];
    const named = target('name')?.name ?? '';
    const note = (root, i, field = 'note') => render(`${root}.0.${field}`)(target(`${root}.${i}`)?.body ?? '');
    const rows = (root, count, prefix) => Array.from({ length: count }, (_, i) => ({ id: `${prefix}${i + 1}`, name: target(`${root}.${i}`)?.name ?? '', note: note(root, i) }));

    const bosses = hub.bosses.map((mob, i) => {
      const uuid = mob ? mobUuid(mob) : '';
      const lines = target(`bosses.${i}.clues`)?.lines ?? [];
      const wanted = hub.counts.clues[i] ?? 0;
      // A clue list that does not hold the recipe's count would put words in the wrong row: all blank, the target emptied.
      const fits = lines.length === wanted;
      if (wanted && !fits && !emptied.includes(`bosses.${i}.clues`)) emptied.push(`bosses.${i}.clues`);
      return {
        id: `b${i + 1}`, uuid, name: uuid ? '' : (target(`bosses.${i}`)?.name ?? ''), note: note('bosses', i),
        clues: Array.from({ length: wanted }, (_, j) => ({ id: `c${j + 1}`, text: fits ? render('bosses.0.clues.0.text')(lines[j]) : '' }))
      };
    });

    const pages = [];
    const epigraph = target('epigraph');
    if (epigraph?.body) pages.push({ _id: pageIdOf(hub.id, 1), name: EPIGRAPH_PAGE_NAME, level: 1, html: paragraphsHtml(epigraph.body) });
    const pageNs = [...new Set([...result.parts.keys()].map(t => /^pages\.(\d+)$/.exec(t)?.[1]).filter(Boolean).map(Number))].sort((a, b) => a - b);
    for (const n of pageNs) {
      const page = target(`pages.${n}`);
      const subs = [...result.parts.keys()].map(t => new RegExp(`^pages\\.${n}\\.(\\d+)$`).exec(t)?.[1]).filter(Boolean).map(Number).sort((a, b) => a - b);
      const html = paragraphsHtml(page.body) + subs.map(m => `<h2>${escapeHtml(target(`pages.${n}.${m}`).name)}</h2>${paragraphsHtml(target(`pages.${n}.${m}`).body)}`).join('');
      pages.push({ _id: pageIdOf(hub.id, n + 2), name: page.name, level: 1, html });
    }

    const sceneRows = (sceneOf?.(hub.id) ?? []).map(({ uuid }, i) => ({ id: `v${i + 1}`, uuid, name: '' }));
    const mobRows = hub.mobs.map(mobUuid).filter(Boolean).map((uuid, i) => ({ id: `m${i + 1}`, uuid }));
    const specItems = hub.items.map((item, source) => ({ source, uuid: itemUuid(item), role: item.role })).filter(row => row.uuid);
    const unlinkedNpcs = new Set((hub.npcs ?? []).flatMap((id, i) => (id && !npcUuid(id) ? [i + 1] : [])));
    const scenarios = hub.scenarios?.length ? scenarioRows(hub, { target, render, mobUuid, specItems, sceneCount: sceneRows.length, unlinkedNpcs, problems }) : [];
    const spec = {
      type: hub.kind, _id: hub.id, key: hub.id, hubPageId: pageIdOf(hub.id, 0),
      name: named || placeholderName(quest ? 'Quest' : 'Neighborhood', hub.id),
      floor: hub.floor, theme: stripControls(target('theme')?.name ?? ''), summary: render('summary')(target('summary')?.body ?? ''),
      ...(quest
        ? { pitch: render('pitch')(target('pitch')?.body ?? ''), stages: rows('stages', hub.counts.stages, 't'), quest: { scope: hub.scope, reward: stripControls(target('reward')?.body ?? ''), goal: '' } }
        : { quarters: rows('quarters', hub.counts.quarters, 'q') }),
      npcs: Array.from({ length: hub.counts.npcs }, (_, i) => ({ id: `n${i + 1}`, uuid: (hub.npcs?.[i] && npcUuid(hub.npcs[i])) || '', name: target(`npcs.${i}`)?.name ?? '', note: note('npcs', i) })),
      bosses,
      ...(sceneRows.length ? { scenes: sceneRows } : {}),
      mobs: { rows: mobRows },
      items: specItems.map(({ uuid, role }) => ({ uuid, role })),
      ...(scenarios.length ? { scenarios } : {}),
      grind: { table: (hub.table && tableUuid(hub.table)) || '' },
      pages,
      sourcery: {
        ...(named ? {} : { redacted: true }),
        ...(emptied.length ? { emptied } : {}),
        ...(result.unverified.length ? { unverified: [...result.unverified] } : {})
      }
    };
    specs.push(spec);
    const tag = hubTag(hub.kind, hub.id);
    for (const id of [...hub.mobs, ...hub.bosses].filter(id => id && mobUuid(id))) {
      const tags = tagsByMob.get(id) ?? [];
      if (!tags.includes(tag)) tagsByMob.set(id, [...tags, tag]);
    }
  }
  return { specs, tagsByMob, problems };
}
