/**
 * Stored-data migration for the seven house achievements (`_id`s `dccach0000000004` to `10`), which left the bundled
 * achievements pack and the Sourcery import for the Trophy Case example set (the `examples-items` pack), kept their `_id`s and
 * took new kebab identifiers. In a world:
 * - a copy filled from the old pack (the system pack, or the Sourcery import's world pack) points at the examples pack in
 *   `_stats.compendiumSource`, `flags.core.sourceId` and the `sourceUuid` link flag;
 * - an achievement item (a world item, a copy dragged onto an actor) whose identifier is one of the seven takes the new one;
 * - an `achievement` requirement row (a race, class or gear requirement, a recipe book's visibility row, and the copies of
 *   those inside a crawler, a trap or a cache) naming one of the seven in `identifier` or `options[]` names the new one;
 * - an identity tag id `id.achievement.<old>` (with a role prefix or not) stored in a tag query, a row condition or one of
 *   three settings becomes `id.achievement.<new>`.
 * The map below is frozen data: a later edit of the example content never changes what this migration writes. Registered at
 * import (`compendium-sync.mjs` imports this file).
 */
import { registerMigration } from '../utils/migrations/registry.mjs';
import { movedPackUuid, withMovedLinks } from '../utils/compendium/link-flags.mjs';
import { renameDeep, roleRenamer, mapRequirementRows } from '../utils/migrations/rename-deep.mjs';
import { worldPackId } from '../sourcery/canon.mjs';
import { SYSTEM_ID } from '../constants.mjs';

/** Old identifier (the pack `_id`) to the identifier the example set gives it. */
const RENAMED = Object.freeze({
  dccach0000000004: 'loudest-in-the-room',
  dccach0000000005: 'walked-it-off',
  dccach0000000006: 'stuck-the-landing',
  dccach0000000007: 'read-fine-print',
  dccach0000000008: 'caught-on-the-kiss-cam',
  dccach0000000009: 'understudy-steps-up',
  dccach0000000010: 'not-our-malfunction'
});

const MOVE = Object.freeze({
  from: [worldPackId('achievements'), `${SYSTEM_ID}.achievements`],
  to: `${SYSTEM_ID}.examples-items`,
  ids: Object.keys(RENAMED)
});

const renameIdentityTag = roleRenamer(RENAMED, 'id.achievement.');

/** The new identifier of an old one (case does not matter), or '' when it is not one of the seven. */
const renamedIdentifier = (value) => {
  const key = typeof value === 'string' ? value.toLowerCase() : '';
  return Object.hasOwn(RENAMED, key) ? RENAMED[key] : '';
};

/** One requirement row: an `achievement` row naming an old identifier (in `identifier` or `options`) names the new one. */
function renamedRow(row) {
  if (row.kind !== 'achievement') return row;
  const identifier = renamedIdentifier(row.identifier);
  const options = Array.isArray(row.options) ? row.options.map((option) => renamedIdentifier(option) || option) : row.options;
  const optionsChanged = Array.isArray(options) && options.some((option, at) => option !== row.options[at]);
  if (!identifier && !optionsChanged) return row;
  return { ...row, ...(identifier ? { identifier } : {}), ...(optionsChanged ? { options } : {}) };
}

/** A stored value with its achievement requirement rows and its identity tag ids converted (the value itself when none changes). */
const renamedReferences = (value) => renameDeep(mapRequirementRows(value, renamedRow), renameIdentityTag);

/** A setting value converted, or the value itself when it holds no old id (the runner skips an unchanged one). */
const renameSetting = (value) => ({ value: renameDeep(value, renameIdentityTag) });

function convertItem(source) {
  let out = withMovedLinks(source, (uuid) => movedPackUuid(uuid, MOVE));
  const identifier = source.type === 'achievement' ? renamedIdentifier(out.system?.identifier) : '';
  if (identifier && out.system.identifier !== identifier) out = { ...out, system: { ...out.system, identifier } };
  return renamedReferences(out);
}

registerMigration({
  id: 'achievement-examples-source',
  release: '8.5.0',
  covers: [
    'packId:achievements/dccach0000000004', 'packId:achievements/dccach0000000005', 'packId:achievements/dccach0000000006',
    'packId:achievements/dccach0000000007', 'packId:achievements/dccach0000000008', 'packId:achievements/dccach0000000009',
    'packId:achievements/dccach0000000010'
  ],
  documents: {
    Item: convertItem,
    Actor: renamedReferences,
    RegionBehavior: renamedReferences
  },
  settings: {
    tagOverrides: renameSetting,
    customTags: renameSetting,
    pendingSecrets: renameSetting
  }
});
