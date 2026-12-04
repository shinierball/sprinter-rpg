/**
 * Stored-data migration for the Earthquake spell, which left the bundled spells pack for the Aftershock example set
 * (the `examples-items` pack) and kept its `_id`. A copy of it that a world made carries the pack uuid it was filled from
 * in `_stats.compendiumSource`, `flags.core.sourceId` and the `sourceUuid` link flag; each of those that names the old
 * pack now names the new one, so a later sync still finds the pack document. Any other uuid, and an item with none, is
 * left alone. Registered at import (`compendium-sync.mjs` imports this file).
 */
import { registerMigration } from '../utils/migrations/registry.mjs';
import { movedPackUuid, withMovedLinks } from '../utils/compendium/link-flags.mjs';
import { SYSTEM_ID } from '../constants.mjs';

const MOVE = Object.freeze({ from: [`${SYSTEM_ID}.spells`], to: `${SYSTEM_ID}.examples-items`, ids: ['dccspl0000000055'] });

registerMigration({
  id: 'earthquake-source',
  release: '8.5.0',
  covers: ['packId:spells/dccspl0000000055'],
  documents: {
    Item: (source) => withMovedLinks(source, (uuid) => movedPackUuid(uuid, MOVE))
  }
});
