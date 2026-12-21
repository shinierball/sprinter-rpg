/**
 * src/content/specs/characters-build.mjs
 * What a crawler built with no content registry needs (`build:packs`, the import's planner, the example crawlers): the catalog
 * of every bundled skill, spell, buff and item (hidden book documents included, with their redacted text) and the species
 * definitions. `characterBuildOptions(spec)` is the `buildOptions` hook of the canon characters pack entry. It imports
 * `catalog-pack-specs.mjs`, never `./index.mjs` (which imports this folder's example build options: a cycle).
 */
import { compiledCatalogResolver } from '../compiled-catalog.mjs';
import { speciesDefinition } from '../../data/crawler-creation.mjs';
import { CATALOG_PACK_SPECS } from './catalog-pack-specs.mjs';

let catalog = null;

/** The compiled bundled catalog (`{ find, list }`), built once on first use. */
export function bundledCatalog() {
  catalog ??= compiledCatalogResolver(CATALOG_PACK_SPECS);
  return catalog;
}

/**
 * The extra `buildPayload` options for a canon character spec. No `ids`: the builder seeds item ids from the spec's `_id`.
 * @returns {{ catalog: object, species: Function, missingRef: 'plain' }}
 */
export function characterBuildOptions() {
  return { catalog: bundledCatalog(), species: speciesDefinition, missingRef: 'plain' };
}
