/**
 * src/documents/hub/find.mjs
 * Finding hubs (neighborhoods and quests, 10.78 6.4). A hub is a JournalEntry whose `journalKey` flag is its hub tag
 * (`neighborhood.<key>`, `quest.<key>`, written by `buildHubPayload`) and whose first page of type `hub` holds the data.
 * Packs are read through their index alone (the flag, never a page); play state is written to world copies only.
 */
import { JOURNAL_KEY_FIELD, journalKeyOf } from '../../data/builders/journal-payload.mjs';
import { parseHubTag } from '../../data/tag-vocabulary.mjs';
import { setHubLabels } from '../../utils/hub/labels.mjs';
import { notifyTagDefinitionsChanged } from '../../data/tag-definitions.mjs';

const listOf = (collection) => (collection ? Array.from(typeof collection.values === 'function' ? collection.values() : collection) : []);

/** The page type that holds a hub. */
const HUB_PAGE_TYPE = 'hub';

/**
 * @param {JournalEntry|object} journal
 * @returns {object|null} the first page of type `hub`, or null
 */
export function hubOf(journal) {
  return listOf(journal?.pages).find((page) => page?.type === HUB_PAGE_TYPE) ?? null;
}

/**
 * Every hub a GM can see: the world's first, then the packs', a pack hub hidden when a world one has its kind and key.
 * @param {{ kind?: string }} [filter] only this kind (`neighborhood` or `quest`)
 * @returns {Promise<Array<{ kind: string, key: string, name: string, floor: number|null, uuid: string, source: 'world'|'compendium', pack?: string }>>}
 */
export async function listHubs({ kind } = {}) {
  const out = [];
  const seen = new Set();
  const add = (entry) => {
    const id = `${entry.kind}:${entry.key}`;
    if (seen.has(id) || (kind && entry.kind !== kind)) return;
    seen.add(id);
    out.push(entry);
  };
  for (const journal of listOf(globalThis.game?.journal)) {
    const parsed = parseHubTag(journalKeyOf(journal));
    if (!parsed) continue;
    const floor = Number(hubOf(journal)?.system?.floor);
    add({ ...parsed, name: String(journal.name ?? ''), floor: Number.isFinite(floor) ? floor : null, uuid: journal.uuid ?? `JournalEntry.${journal.id}`, source: 'world' });
  }
  // A world hub shadows its pack twin whichever order the loop meets them in, so the world is read in full first.
  for (const pack of listOf(globalThis.game?.packs)) {
    if (pack?.documentName !== 'JournalEntry' || typeof pack.getIndex !== 'function') continue;
    let index;
    try {
      index = await pack.getIndex({ fields: [JOURNAL_KEY_FIELD] });
    } catch (err) {
      console.warn(`Sprinter RPG | Could not read hubs in ${pack.collection}:`, err);
      continue;
    }
    for (const entry of listOf(index)) {
      const parsed = parseHubTag(journalKeyOf(entry));
      if (!parsed) continue;
      const id = entry._id ?? entry.id;
      add({ ...parsed, name: String(entry.name ?? ''), floor: null, uuid: entry.uuid ?? `Compendium.${pack.collection}.JournalEntry.${id}`, source: 'compendium', pack: pack.collection });
    }
  }
  return out;
}

/**
 * The world's hub of this kind and key (play state is written there, never to a pack).
 * @param {string} kind
 * @param {string} key
 * @returns {{ journal: JournalEntry, page: object }|null}
 */
// staged: 10.78
export function findHub(kind, key) {
  const tag = `${kind}.${key}`;
  for (const journal of listOf(globalThis.game?.journal)) {
    if (journalKeyOf(journal) !== tag) continue;
    const page = hubOf(journal);
    if (page) return { journal, page };
  }
  return null;
}

/** Rebuild the `tag -> name` map the tag definitions read, and tell the tag UI. */
export async function refreshHubLabels() {
  const labels = new Map();
  for (const hub of await listHubs()) labels.set(`${hub.kind}.${hub.key}`, hub.name);
  setHubLabels(labels);
  notifyTagDefinitionsChanged();
}
