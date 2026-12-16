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

/** The name of the epigraph's prose page: our one generic label (D16), English as `placeholderName`'s words are. */
const EPIGRAPH_PAGE_NAME = 'Epigraph';

/** The hub fields the models of 10.78b1 make `HTMLField`s, by a representative path; used when no hub model is registered. */
const DEFAULT_HTML = new Set(['summary', 'pitch', 'quarters.0.note', 'stages.0.note', 'npcs.0.note', 'bosses.0.note', 'bosses.0.clues.0.text']);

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
 * @param {{ hubs: object[] }} file a `readHubsFile` result
 * @param {Map<string, object>} results `hydrateBookHubs`' results by hub id
 * @param {{ mobUuid: (id: string) => string, itemUuid: (item: { id: string, pack: string }) => string, tableUuid: (recipeId: string) => string|null }} links
 *   each returns '' / null for a document this run does not write: that row is dropped, never left pointing at nothing;
 *   an NPC row takes its recipe's mob link when that mob is written by this run
 * @returns {{ specs: object[], tagsByMob: Map<string, string[]> }} `specs[i].sourcery` is `{ redacted?, emptied?, unverified? }`
 *   (targets and check keys, never text) for the commit's flag; the builder ignores it
 */
export function bookHubSpecs(file, results, { mobUuid, itemUuid, tableUuid }) {
  const specs = [];
  const tagsByMob = new Map();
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

    const mobRows = hub.mobs.map(mobUuid).filter(Boolean).map((uuid, i) => ({ id: `m${i + 1}`, uuid }));
    const spec = {
      type: hub.kind, _id: hub.id, key: hub.id, hubPageId: pageIdOf(hub.id, 0),
      name: named || placeholderName(quest ? 'Quest' : 'Neighborhood', hub.id),
      floor: hub.floor, theme: stripControls(target('theme')?.name ?? ''), summary: render('summary')(target('summary')?.body ?? ''),
      ...(quest
        ? { pitch: render('pitch')(target('pitch')?.body ?? ''), stages: rows('stages', hub.counts.stages, 't'), quest: { scope: hub.scope, reward: stripControls(target('reward')?.body ?? ''), goal: '' } }
        : { quarters: rows('quarters', hub.counts.quarters, 'q') }),
      npcs: Array.from({ length: hub.counts.npcs }, (_, i) => ({ id: `n${i + 1}`, uuid: (hub.npcs?.[i] && mobUuid(hub.npcs[i])) || '', name: target(`npcs.${i}`)?.name ?? '', note: note('npcs', i) })),
      bosses,
      mobs: { rows: mobRows },
      items: hub.items.map(item => ({ uuid: itemUuid(item), role: item.role })).filter(row => row.uuid),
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
  return { specs, tagsByMob };
}
