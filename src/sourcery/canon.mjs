/**
 * src/sourcery/canon.mjs
 * What the importer imports into: the canon packs, their Sourcery kinds, the five books that have recipes and the names of
 * the world compendiums the importer owns. Pure, no Foundry globals.
 *
 * The canon documents are the compiled specs of the bundled packs (`compilePackSpecs`, the same compile `build:packs` and
 * the bundled provider use). A redacted spec compiles to a document whose human-text fields are empty; the importer
 * hydrates those from the owner's PDFs and writes the result to world compendiums with the same document shapers the
 * system packs are built with.
 */
import { compilePackSpecs } from '../data/builders/item-payload.mjs';
import { isHiddenId } from '../content/visibility.mjs';

/** Compiled document type -> Sourcery kind (the grammar and field map). A type absent here has no grammar (pets, mercenaries). */
export const KIND_OF_TYPE = Object.freeze({
  skill: 'skill', spell: 'spell', race: 'race', class: 'class', mob: 'mob', gear: 'gear', loot: 'gear',
  buff: 'buff', debuff: 'debuff', achievement: 'achievement', space_upgrade: 'space', deity: 'deity',
  patron: 'patron', kit: 'kit', boxKind: 'boxKind'
});

/**
 * The books the importer knows. `hubs: true` marks a book that ships a `<book>.hubs.json` (10.80), `maps: true` one that ships a `<book>.maps.json` (10.94): only those are fetched.
 * `sheets: true` marks a book that ships a `<book>.sheets.json` (10.96); `anchors: false` marks a book that ships no
 * `<book>.anchors.json` / `.tables.json`, so `loadRecipes` never asks for them. A reader of `BOOKS` that acts on a book's recipes
 * filters on these marks: a `sheets` book is no rulebook with anchors.
 * `characters: true` (10.96l) marks a book that ships a heading anchors file for its canon characters only, with no tables: its file is
 * read, and the book listed, only with the canon characters.
 * A book is only ever appended: `BOOK_BLOCKS` takes each book's id block from its place here, so an insertion would move every later book.
 */
export const BOOKS = Object.freeze([
  { id: 'core', label: 'Core', hubs: true, maps: true },
  { id: 'toolkit', label: 'Toolkit', hubs: true, maps: true },
  { id: 'crawlers', label: 'Crawlers' },
  { id: 'survival', label: 'Survival' },
  { id: 'atlas', label: 'Atlas' },
  { id: 'pregens', label: 'Pre-gens', sheets: true, anchors: false },
  { id: 'par', label: 'Par for the Course', characters: true },
  { id: 'almanac', label: 'Almanac', hubs: true, maps: true }
]);

/** The registry's kind tag of a document kind (`kind.skill`). */
const kindTag = (name) => `kind.${name}`;

/**
 * The canon packs the importer rewrites. `category` and `kind` are what the bundled provider registers the system pack
 * under, so a Sourcery pack of the same category stands in for it (higher priority, same theme).
 */
export const IMPORT_PACKS = Object.freeze([
  { pack: 'skills', documentName: 'Item', category: 'skills', kind: kindTag('skill'), label: 'Skills' },
  { pack: 'spells', documentName: 'Item', category: 'spells', kind: kindTag('spell'), label: 'Spells' },
  { pack: 'buffs', documentName: 'Item', category: 'buffs', kind: kindTag('buff'), label: 'Buffs and Debuffs' },
  { pack: 'items', documentName: 'Item', category: 'items', kind: kindTag('item'), label: 'Items' },
  { pack: 'races', documentName: 'Item', category: 'races', kind: kindTag('race'), label: 'Races' },
  { pack: 'classes', documentName: 'Item', category: 'classes', kind: kindTag('class'), label: 'Classes' },
  { pack: 'mobs', documentName: 'Actor', category: 'mobs', kind: kindTag('mob'), label: 'Mobs' },
  { pack: 'achievements', documentName: 'Item', category: 'achievements', kind: kindTag('achievement'), label: 'Achievements' }
]);

/** The loadouts group of the canon: the book's sample kits, entries of the `creationLoadouts` catalog, written to a setting (not a pack). */
const LOADOUT_CANON = Object.freeze({ pack: 'loadouts', documentName: null });

/** The box-kinds group of the canon: the loot-box kinds a book's quest achievements name, tags of a registry, words only, written to a setting (not a pack). */
const BOX_KIND_CANON = Object.freeze({ pack: 'boxKinds', documentName: null });

/** The world compendiums holding the imported tables and the per-book table journals. */
export const TABLE_PACK = Object.freeze({ pack: 'tables', documentName: 'RollTable', category: 'sourceryTables', kind: kindTag('rolltable'), label: 'Tables' });
export const JOURNAL_PACK = Object.freeze({ pack: 'journals', documentName: 'JournalEntry', category: 'sourceryJournals', kind: kindTag('journal'), label: 'Table Journals' });

/** The world compendium of rulebook journal entries another source writes (17.10). The PDF import never writes it, and a re-import keeps every document of it (`keptIds`). */
export const RULEBOOK_PACK = Object.freeze({ pack: 'rulebook', documentName: 'JournalEntry', category: 'sourceryRulebook', kind: kindTag('journal'), label: 'Rulebook' });

/** The world compendium holding the neighborhoods and quests a book prints (10.80): one JournalEntry per hub. */
export const HUB_PACK = Object.freeze({ pack: 'hubs', documentName: 'JournalEntry', category: 'sourceryHubs', kind: kindTag('hub'), label: 'Neighborhoods and Quests' });

/** The world compendium holding the vehicles built from a book's vehicle table (3.44j). */
export const VEHICLE_PACK = Object.freeze({ pack: 'vehicles', documentName: 'Actor', category: 'sourceryVehicles', kind: kindTag('vehicle'), label: 'Vehicles' });

/** The world compendium holding the canon characters (10.96): one crawler Actor per printed level, written from the pre-gens sheets. `kind.crawler` is the registered kind word. */
export const CHARACTER_PACK = Object.freeze({ pack: 'characters', documentName: 'Actor', category: 'sourceryCharacters', kind: kindTag('crawler'), label: 'Canon Characters' });

/** Prefix of every world pack name the importer owns. */
export const WORLD_PACK_PREFIX = 'sourcery-';

/** `sourcery-skills`. */
export const worldPackName = (pack) => `${WORLD_PACK_PREFIX}${pack}`;

/** `world.sourcery-skills`. */
export const worldPackId = (pack) => `world.${worldPackName(pack)}`;

/**
 * Compile the canon documents of the importable packs.
 * @param {object[]} packSpecs `PACK_SPECS`-shaped entries `{ pack, documentName, specs, delegate? }`
 * @param {{ kits?: object[], boxKinds?: object[] }} [options] `kits`: the redacted sample kits; they join as the `loadouts` group (no pack, no documentName);
 *   `boxKinds`: the redacted loot-box kinds, the `boxKinds` group
 * @returns {{ pack: string, documentName: string, docs: { id: string, type: string, kind: string|null, hidden: boolean, doc: object }[] }[]}
 *   `hidden`: a book document, written by the import only when its entry was found
 *   one entry per importable pack present in `packSpecs`
 */
export function compileCanon(packSpecs, { kits, boxKinds } = {}) {
  const out = [];
  for (const def of IMPORT_PACKS) {
    const entry = (packSpecs ?? []).find(e => e.pack === def.pack);
    if (!entry) continue;
    const docs = compilePackSpecs(entry, { warnings: [], dataModel: false }).map(doc => ({
      id: doc._id, type: doc.type, kind: KIND_OF_TYPE[doc.type] ?? null, hidden: isHiddenId(doc._id), doc
    }));
    out.push({ pack: def.pack, documentName: def.documentName, docs });
  }
  if (Array.isArray(kits)) {
    out.push({
      ...LOADOUT_CANON,
      docs: kits.map(doc => ({ id: doc.id, type: 'kit', kind: KIND_OF_TYPE.kit, hidden: isHiddenId(doc.id), doc }))
    });
  }
  if (Array.isArray(boxKinds)) {
    out.push({
      ...BOX_KIND_CANON,
      docs: boxKinds.map(doc => ({ id: doc.id, type: 'boxKind', kind: KIND_OF_TYPE.boxKind, hidden: isHiddenId(doc.id), doc }))
    });
  }
  return out;
}
