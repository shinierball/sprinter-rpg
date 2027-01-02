/**
 * tools/official-import/engine/ids.mjs
 * PLAN 17.1 (design D3). The package ids of the module transfer: the importer module that
 * runs in a `sprinter-rpg` world, the exporter module that runs in a world of the official system, and the official
 * system itself. Package ids only, never book or module text.
 */
export const IMPORTER_MODULE_ID = 'sprinter-official-import';
export const EXPORTER_MODULE_ID = 'sprinter-official-exporter';
export const OFFICIAL_SYSTEM_ID = 'dungeon-crawler-carl';
