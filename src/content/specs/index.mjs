/**
 * src/content/specs/index.mjs
 * `PACK_SPECS`: the single list `build:packs` walks and the runtime content provider compiles. Each entry is `{ pack,
 * documentName, specs, delegate?, normalize? }`.
 *
 * Every bundled dataset is a spec file in this folder (3.32) and compiles through `buildPayload` with normalisation
 * on. Pets compile through the pet builder (`buildPetPayload`); races and classes compile through the point-buy builder with the entry's `system` as an overlay
 * (point-buy-payload.mjs); the others (skills, spells, buffs, items, mobs, mercenaries) are complete payload
 * specs with no budget builder, so `delegate: false`. src/data/<pack>.mjs re-exports each list for the 5.2 clean-up.
 */
import { CATALOG_PACK_SPECS, typed, bundled } from './catalog-pack-specs.mjs';
import { COG_MOBS } from './mobs.mjs';
import { COG_CORE_MOBS } from './mobs-core.mjs';
import { COG_ALMANAC_MOBS } from './mobs-almanac.mjs';
import { COG_PETS } from './pets.mjs';
import { COG_MERCENARIES } from './mercenaries.mjs';
import { COG_ACHIEVEMENTS } from './achievements.mjs';
import { COG_CHARACTERS } from './characters.mjs';
import { characterBuildOptions } from './characters-build.mjs';
// Registers the race and class delegates (the point-buy compiler is pure, no Foundry globals).
import '../../data/builders/point-buy-payload.mjs';
import { FLOOR_TABLE_SPECS } from './floor-tables/index.mjs';
import { exampleCrawlerBuildOptions } from './examples/crawler-build.mjs';
import { backlotBuildOptions } from './examples/backlot-resolve.mjs';
import { EXAMPLE_ITEM_SPECS, EXAMPLE_ACTOR_SPECS, EXAMPLE_TABLE_SPECS, EXAMPLE_JOURNAL_SPECS, EXAMPLE_ADVENTURE_SPECS, examplePackSets } from './examples/index.mjs';

export const PACK_SPECS = Object.freeze([
  ...CATALOG_PACK_SPECS,
  { pack: 'mobs', documentName: 'Actor', delegate: false, specs: typed('mob', [...COG_MOBS, ...COG_CORE_MOBS, ...COG_ALMANAC_MOBS]) },
  { pack: 'pets', documentName: 'Actor', specs: typed('pet', COG_PETS) },
  { pack: 'mercenaries', documentName: 'Actor', delegate: false, specs: typed('mercenary', COG_MERCENARIES) },
  // Built by build:packs but not declared in system.json: the manager reads the registry catalog.
  { pack: 'achievements', documentName: 'Item', delegate: false, specs: bundled(COG_ACHIEVEMENTS) },
  // The canon pre-generated characters (10.96g2): crawler builder specs, all hidden book documents, so not declared in system.json.
  { pack: 'characters', documentName: 'Actor', specs: typed('crawler', COG_CHARACTERS), buildOptions: characterBuildOptions },
  { pack: 'floor-tables', documentName: 'RollTable', specs: FLOOR_TABLE_SPECS },
  // The example sets (declared in system.json in the "Example Content" pack folder).
  // `sets`: build:packs writes one compendium folder per set and files the set's documents in it.
  { pack: 'examples-items', documentName: 'Item', specs: EXAMPLE_ITEM_SPECS, sets: examplePackSets('examples-items') },
  { pack: 'examples-actors', documentName: 'Actor', specs: EXAMPLE_ACTOR_SPECS, buildOptions: exampleCrawlerBuildOptions, sets: examplePackSets('examples-actors') },
  { pack: 'examples-tables', documentName: 'RollTable', specs: EXAMPLE_TABLE_SPECS, sets: examplePackSets('examples-tables') },
  { pack: 'examples-journals', documentName: 'JournalEntry', specs: EXAMPLE_JOURNAL_SPECS, sets: examplePackSets('examples-journals') },
  // The Backlot (10.100c): one Adventure holding two scenes, the guide and the actors its tokens name. No `sets` folders: one document.
  { pack: 'examples-backlot', documentName: 'Adventure', delegate: false, specs: EXAMPLE_ADVENTURE_SPECS, buildOptions: backlotBuildOptions }
]);

/** @returns {object|undefined} the entry for a pack name */
export function getPackSpecs(pack) {
  return PACK_SPECS.find(entry => entry.pack === pack);
}
