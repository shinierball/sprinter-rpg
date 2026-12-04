/**
 * src/content/specs/examples/crawler-build.mjs
 * What an example crawler with a `floorStart` needs that a pack build does not have: the floor tables its answers read
 * and the Race and Class it takes. `build:packs` registers no content, so both come from the example specs themselves,
 * compiled the way their own packs compile them. `exampleCrawlerBuildOptions(spec)` is the `buildOptions` hook of the
 * `examples-actors` pack entry (and of any test that builds an example crawler). A mob with a `nature` needs a debuff
 * lookup too (10.29d2): the example debuffs, compiled the way their own pack compiles them, found by `_id`, identifier or name.
 */
import '../../../data/builders/point-buy-payload.mjs'; // registers the race and class delegates (pure)
import { buildPayload } from '../../../data/builders/item-payload.mjs';
import { tableSnapshotFromRollTable } from '../../../data/floor-simulator/tables.mjs';
import { FLOOR_TABLE_SPECS } from '../floor-tables/index.mjs';
import { contentIds } from '../../../utils/stable-id.mjs';
import { EXAMPLE_SETS } from './index.mjs';

/** The Base Set's item specs as the set collector stamps them, so a Race or Class copy carries the stamp. */
const baseSetSpecs = () => EXAMPLE_SETS.find((set) => set.id === 'base-set')?.kinds.items ?? [];

let tables = null;
let definitions = null;

/** The shipped floor tables as snapshots by key, built once. */
export function exampleFloorTables() {
  if (!tables) {
    tables = Object.fromEntries(FLOOR_TABLE_SPECS.map((spec) => {
      const snapshot = tableSnapshotFromRollTable(buildPayload('rolltable', structuredClone(spec), { warnings: [] }));
      return [snapshot.key, snapshot];
    }));
  }
  return tables;
}

/** The example Race and Class definitions, found by `_id` or `system.identifier`. */
export function exampleRaceClassDefinitions() {
  if (!definitions) {
    const compile = (type) => baseSetSpecs().filter((spec) => spec.type === type)
      .map((spec) => buildPayload(type, structuredClone(spec), { warnings: [] }));
    const finder = (docs) => (ref) => docs.find((doc) => doc._id === ref || (doc.system?.identifier && doc.system.identifier === ref)) ?? null;
    definitions = { race: finder(compile('race')), class: finder(compile('class')) };
  }
  return definitions;
}

let debuffLookup = null;

/** The example debuffs' creation data, found by `_id`, `system.identifier` or name; null when none matches. */
export function exampleDebuffLookup() {
  if (!debuffLookup) {
    const docs = EXAMPLE_SETS.flatMap((set) => set.kinds.items ?? []).filter((spec) => spec.type === 'debuff')
      .map((spec) => buildPayload('debuff', structuredClone(spec), { warnings: [] }));
    debuffLookup = (ref) => docs.find((doc) => doc._id === ref || doc.system?.identifier === ref || doc.name === ref) ?? null;
  }
  return debuffLookup;
}

/** A pack build lands a mob's nature on Floor 1 at world time 0, the pending stamp a world's copy keeps. */
const PACK_LANDING = Object.freeze({ landedAt: 0, landedFloor: 1 });

/**
 * The extra `buildPayload` options for one example spec: floor tables and definitions for a crawler, the debuff lookup
 * and the landing stamp for a mob with a nature, nothing else.
 */
export function exampleCrawlerBuildOptions(spec) {
  if (spec?.type === 'mob' && Array.isArray(spec.nature) && spec.nature.length) {
    return { debuffs: exampleDebuffLookup(), landed: { ...PACK_LANDING } };
  }
  if (spec?.type !== 'crawler' || !spec.floorStart) return {};
  return { tables: exampleFloorTables(), definitions: exampleRaceClassDefinitions(), ...keptIdOptions(spec) };
}

/**
 * `spec.keptIds` is `[{ type, identifier, _id }]`: the item of that type and identifier the build makes takes that `_id`
 * instead of its content-derived one. A crawler whose loot item changed (a release gave a book item the place of an
 * invented one) keeps the id the world imported; every other item keeps `contentIds` of the crawler's name.
 */
function keptIdOptions(spec) {
  const kept = Array.isArray(spec.keptIds) ? spec.keptIds.filter((row) => row?._id) : [];
  if (!kept.length) return {};
  const derived = contentIds(String(spec.name ?? '').trim() || 'New Crawler');
  return {
    ids: (item) => {
      const row = kept.find((r) => r.type === item?.type && r.identifier === String(item?.system?.identifier ?? '').trim());
      return row ? row._id : derived(item);
    }
  };
}
