/**
 * Stored-data migration for the Night Elf's shadow: the separate Skill "Shadow Taunt" (pack `skills`, `_id` below,
 * identifier `shadow-taunt`) left the bundled pack; the race now grants a `skill_use` row naming the Taunt Skill.
 *
 * - A race or class item: each `skill` grant row naming `shadow-taunt` becomes the `skill_use` row, at the same index
 *   (so a `grantIndex` key stays stable), keeping its label.
 * - A `shadow-taunt` Skill embedded on an actor that a race gave (`grantedBy` is `race`) is removed (Question 3303 (a)).
 *   Any other `shadow-taunt` Skill stays as the world's own, with its link to the removed pack document cleared.
 * - An actor's `appliedRace` / `appliedClass` record drops its `shadow-taunt` entry from `skills` (by identifier, and by
 *   the id of a removed copy), so removing the race later does not look for the Skill.
 * Registered at import (`race-class-grants.mjs` imports this file).
 */
import { MIGRATION_REMOVE, registerMigration } from '../utils/migrations/registry.mjs';
import { readFlag, withFlags, withoutFlags } from '../utils/flags.mjs';
import { grantedByOf, appliedFlagKey } from '../utils/character/race-class-flags.mjs';
import { compendiumLinkPatch, compendiumIdOf, sourceUuidOf } from '../utils/compendium/link-flags.mjs';

const SKILL_IDENTIFIER = 'shadow-taunt';
const SKILL_PACK_ID = 'dccskl0000000156';
const REPLACEMENT_IDENTIFIER = 'taunt';
const SKILL_PACK_SUFFIX = `.skills.Item.${SKILL_PACK_ID}`;
/** The two link flag keys, taken from their owner. */
const [COMPENDIUM_ID_KEY] = Object.keys(compendiumLinkPatch({ id: 'x' }));
const [SOURCE_UUID_KEY] = Object.keys(compendiumLinkPatch({ sourceUuid: 'x' }));
const KINDS = ['race', 'class'];

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const namesPackSkill = (uuid) => typeof uuid === 'string' && uuid.startsWith('Compendium.') && uuid.endsWith(SKILL_PACK_SUFFIX);

/** The `skill_use` row the race's old `skill` row became (every other stored key kept): once per day, Rank = the Floor, no Stat Mod. */
function useRowFrom(row) {
  return {
    ...row,
    kind: 'skill_use',
    mode: 'fixed',
    identifier: REPLACEMENT_IDENTIFIER,
    rankFrom: 'floor',
    rank: 1,
    stat: 'none',
    cooldown: { ...(isRecord(row.cooldown) ? row.cooldown : {}), value: 1, unit: 'day' }
  };
}

/** Race or class item: rewrite the rows in place. */
function convertGrants(source) {
  const grants = source.system?.grants;
  if (!Array.isArray(grants) || !grants.some((row) => isRecord(row) && row.kind === 'skill' && row.identifier === SKILL_IDENTIFIER)) return source;
  return { ...source, system: { ...source.system, grants: grants.map((row) => (isRecord(row) && row.kind === 'skill' && row.identifier === SKILL_IDENTIFIER ? useRowFrom(row) : row)) } };
}

/** A kept `shadow-taunt` Skill: clear every stored link that names the removed pack document. */
function clearPackLink(source) {
  let out = source;
  const flagKeys = [];
  if (compendiumIdOf(out) === SKILL_PACK_ID) flagKeys.push(COMPENDIUM_ID_KEY);
  if (namesPackSkill(sourceUuidOf(out))) flagKeys.push(SOURCE_UUID_KEY);
  if (flagKeys.length) out = withoutFlags(out, flagKeys);
  if (namesPackSkill(out.flags?.core?.sourceId)) {
    const { sourceId, ...core } = out.flags.core;
    out = { ...out, flags: { ...out.flags, core } };
  }
  if (namesPackSkill(out._stats?.compendiumSource)) out = { ...out, _stats: { ...out._stats, compendiumSource: null } };
  return out;
}

const Item = (source, ctx) => {
  if (KINDS.includes(source?.type)) return convertGrants(source);
  if (source?.type !== 'skill' || source.system?.identifier !== SKILL_IDENTIFIER) return source;
  if (ctx?.parent && grantedByOf(source) === 'race') return MIGRATION_REMOVE;
  return clearPackLink(source);
};

const Actor = (source, ctx) => {
  const removed = new Set((ctx?.children?.Item ?? [])
    .filter((item) => item?.type === 'skill' && item.system?.identifier === SKILL_IDENTIFIER && grantedByOf(item) === 'race')
    .map((item) => item._id));
  const patch = {};
  for (const kind of KINDS) {
    const key = appliedFlagKey(kind);
    const record = readFlag(source, key);
    if (!isRecord(record) || !Array.isArray(record.skills)) continue;
    const kept = record.skills.filter((entry) => !(isRecord(entry) && (entry.identifier === SKILL_IDENTIFIER || removed.has(entry.id))));
    if (kept.length !== record.skills.length) patch[key] = { ...record, skills: kept };
  }
  return Object.keys(patch).length ? withFlags(source, patch) : source;
};

registerMigration({
  id: 'shadow-taunt-use',
  release: '8.5.0',
  covers: ['packId:skills/dccskl0000000156'],
  documents: { Actor, Item }
});
