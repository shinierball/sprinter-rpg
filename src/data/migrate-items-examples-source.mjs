/**
 * Stored-data migration for the thirty-eight house items (`_id`s `dccwpn0000000001` to `07`, `dccamr0000000001` to `05`,
 * `dccacc0000000001` to `04`, `dccitm0000000001` to `11` and `13`, `dccsad0000000001` to `05`, `dcctth0000000001` to `05`),
 * which left the bundled items pack for the Pawn Counter example set (the `examples-items` pack) and kept their `_id`s. A
 * copy of one that a world made carries the pack uuid it was filled from in `_stats.compendiumSource`, `flags.core.sourceId`
 * and the `sourceUuid` link flag; each of those that names the system items pack, or the Sourcery import's world items pack,
 * for one of the thirty-eight now names the examples pack, so a later sync still finds the pack document. Any other uuid
 * (a book item that stays in the items pack, another pack, an Actor uuid), and an item with none, is left alone. The id list
 * is frozen data: a later edit of the example content never changes what this migration writes. Registered at import
 * (`compendium-sync.mjs` imports this file).
 */
import { registerMigration } from '../utils/migrations/registry.mjs';
import { movedPackUuid, withMovedLinks } from '../utils/compendium/link-flags.mjs';
import { worldPackId } from '../sourcery/canon.mjs';
import { SYSTEM_ID } from '../constants.mjs';

const MOVED_IDS = Object.freeze([
  'dccwpn0000000001', 'dccwpn0000000002', 'dccwpn0000000003', 'dccwpn0000000004', 'dccwpn0000000005', 'dccwpn0000000006', 'dccwpn0000000007',
  'dccamr0000000001', 'dccamr0000000002', 'dccamr0000000003', 'dccamr0000000004', 'dccamr0000000005',
  'dccacc0000000001', 'dccacc0000000002', 'dccacc0000000003', 'dccacc0000000004',
  'dccitm0000000001', 'dccitm0000000002', 'dccitm0000000003', 'dccitm0000000004', 'dccitm0000000005', 'dccitm0000000006',
  'dccitm0000000007', 'dccitm0000000008', 'dccitm0000000009', 'dccitm0000000010', 'dccitm0000000011', 'dccitm0000000013',
  'dccsad0000000001', 'dccsad0000000002', 'dccsad0000000003', 'dccsad0000000004', 'dccsad0000000005',
  'dcctth0000000001', 'dcctth0000000002', 'dcctth0000000003', 'dcctth0000000004', 'dcctth0000000005'
]);

const MOVE = Object.freeze({
  from: [worldPackId('items'), `${SYSTEM_ID}.items`],
  to: `${SYSTEM_ID}.examples-items`,
  ids: MOVED_IDS
});

registerMigration({
  id: 'items-examples-source',
  release: '8.5.0',
  covers: [
    'packId:items/dccwpn0000000001', 'packId:items/dccwpn0000000002', 'packId:items/dccwpn0000000003',
    'packId:items/dccwpn0000000004', 'packId:items/dccwpn0000000005', 'packId:items/dccwpn0000000006',
    'packId:items/dccwpn0000000007', 'packId:items/dccamr0000000001', 'packId:items/dccamr0000000002',
    'packId:items/dccamr0000000003', 'packId:items/dccamr0000000004', 'packId:items/dccamr0000000005',
    'packId:items/dccacc0000000001', 'packId:items/dccacc0000000002', 'packId:items/dccacc0000000003',
    'packId:items/dccacc0000000004', 'packId:items/dccitm0000000001', 'packId:items/dccitm0000000002',
    'packId:items/dccitm0000000003', 'packId:items/dccitm0000000004', 'packId:items/dccitm0000000005',
    'packId:items/dccitm0000000006', 'packId:items/dccitm0000000007', 'packId:items/dccitm0000000008',
    'packId:items/dccitm0000000009', 'packId:items/dccitm0000000010', 'packId:items/dccitm0000000011',
    'packId:items/dccitm0000000013', 'packId:items/dccsad0000000001', 'packId:items/dccsad0000000002',
    'packId:items/dccsad0000000003', 'packId:items/dccsad0000000004', 'packId:items/dccsad0000000005',
    'packId:items/dcctth0000000001', 'packId:items/dcctth0000000002', 'packId:items/dcctth0000000003',
    'packId:items/dcctth0000000004', 'packId:items/dcctth0000000005'
  ],
  documents: {
    Item: (source) => withMovedLinks(source, (uuid) => movedPackUuid(uuid, MOVE))
  }
});
