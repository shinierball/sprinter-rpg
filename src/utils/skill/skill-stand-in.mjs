/**
 * src/utils/skill/skill-stand-in.mjs
 * The skill-shaped object `rollSkill` rolls for a skill id.
 *
 * An actor may be asked to roll a skill it does not own: a race leg that names Running, or a gear-granted skill on
 * the crawler sheet. `skillStandIn` answers with the owned skill if there is one; else a plain object built from the
 * catalog entry whose rank is the bonus equipped gear grants (a gear-granted skill; a pet's role buff adds the Floor); else the same object at rank 0,
 * which `rollSkill` rolls untrained (stat Mod only, at Disadvantage). The object has no `update`, so `markSkillUsed`
 * skips it. Skills are matched by `system.identifier` only, never by name.
 */
import { catalogEntries, findCatalogEntry } from '../../content/catalog-lookup.mjs';
import { contentRegistry } from '../../content/registry.mjs';
import { worldSkillResolver } from './weapon-skill-options.mjs';
import { collectGearSkillBonuses, collectRankRaiseGrants, deriveSkillRanks, gearGrantKey, skillRankRows } from '../../models/actors/actor-derivation.mjs';
import { SKILL_GROUP_TAGS } from '../tag/tag-mechanics.mjs';
import { matchesTagQuery } from '../tag/tag-query.mjs';
import { workingGear } from '../effects/gear-suppression.mjs';
import { rankGrantSources } from './rank-grant-sources.mjs';
import { highRankActive } from './rank-limits.mjs';
import { identityTag } from '../../data/tag-vocabulary.mjs';
import { getItemAllTags } from '../../documents/active-tags.mjs';
import { getCurrentFloor } from '../floor/current-floor.mjs';
import { roleIdFromTags } from '../../data/rules/pet-rules.mjs';

const signed = (n) => (n >= 0 ? `+${n}` : `${n}`);

/** The gear bonus entry (see `collectGearSkillBonuses`) equipped gear gives for a skill id, or null. */
function gearEntryFor(actor, identifier) {
  const items = actor?.items;
  if (!items || typeof items.filter !== 'function') return null;
  const equipped = items.filter((i) => i?.type === 'gear' && i.system?.equipped);
  return collectGearSkillBonuses(rankGrantSources(actor, equipped), { tags: actor.system?.selfTags }).get(gearGrantKey('skill', identifier)) ?? null;
}

/**
 * The grant entry a rank_raise row that takes its Rank from its carrier and opts in (`giveIfMissing`) gives for a skill id the actor does not own: a
 * buff such as Party Regeneration gives the skill at the buff's Rank (the row's own raise then lifts it), or null.
 */
function carrierEntryFor(actor, identifier) {
  const items = actor?.items;
  if (!items || typeof items.filter !== 'function') return null;
  const equipped = items.filter((i) => i?.type === 'gear' && i.system?.equipped);
  const rows = collectRankRaiseGrants({ sources: rankGrantSources(actor, equipped), tags: actor?.system?.selfTags });
  return rows.some((row) => row.fromCarrier && row.identifier === identifier) ? { bonus: 0, sources: [] } : null;
}

/**
 * What a pet's role buff adds to a Skill the pet does not own: the Floor, so the granted attack starts at Rank = Floor + grant.
 * Only a buff tagged `pet.role.<id>` that grants the Skill counts; any other buff's grant stays the bare value.
 * @returns {number} the current Floor, or 0
 */
function roleFloorStart(actor, identifier) {
  if (actor?.type !== 'pet') return 0;
  const roleBuffs = (actor.getActiveBuffs?.() ?? []).filter((buff) => roleIdFromTags(buff?.system?.tags));
  return collectGearSkillBonuses(roleBuffs, { tags: actor.system?.selfTags }).has(gearGrantKey('skill', identifier)) ? getCurrentFloor() : 0;
}

/**
 * Does this skill exist for the actor only through worn gear that has stopped responding? The skill stays listed and
 * rollable (nothing is blocked); using it asks the zero-zone Rule Break.
 * @param {object} actor
 * @param {string} identifier skill `system.identifier`
 * @returns {boolean}
 */
export function isGearOnlySkillOffline(actor, identifier) {
  const id = typeof identifier === 'string' ? identifier.trim() : '';
  const items = actor?.items;
  if (!id || !items || typeof items.filter !== 'function') return false;
  if (typeof actor.getSkillByIdentifier === 'function' && actor.getSkillByIdentifier(id)) return false;
  const key = gearGrantKey('skill', id);
  // A buff that grants the skill is never offline (only worn gear stops responding)
  if (collectGearSkillBonuses(actor.getActiveBuffs?.() ?? [], { tags: actor.system?.selfTags }).has(key)) return false;
  const equipped = items.filter((i) => i?.type === 'gear' && i.system?.equipped);
  if (!collectGearSkillBonuses(equipped, { tags: actor.system?.selfTags }).has(key)) return false;
  return !collectGearSkillBonuses(workingGear(actor, equipped, 'grantedAbilities'), { tags: actor.system?.selfTags }).has(key);
}

/**
 * Rank a granted stand-in as an owned Skill: `deriveSkillRanks` with the actor's rank rows for `gear`.
 * @param {object} actor
 * @param {object} stand the stand-in, ranked in place
 * @param {{ bonus?: number, sources?: string[] }} entry the grant
 * @param {Array<object>} gear the gear whose rank rows count
 * @param {object|null} official the Skill's definition
 */
function rankAsOwned(actor, stand, entry, gear, official) {
  const items = typeof actor?.items?.filter === 'function' ? Array.from(actor.items) : [];
  const { tagGrants, rankRaises } = skillRankRows({ gear, activeBuffs: actor?.getActiveBuffs?.() ?? [], items, tags: actor?.system?.selfTags });
  stand.system.rankSource = 'own';
  // The definition's full tag set (attack, technique, damage type), the stand-in's own fields winning
  stand.allTags = getItemAllTags({ type: 'skill', system: { ...(official?.system ?? {}), ...stand.system } });
  const grant = { ...entry, bonus: Number(entry.bonus) || 0, sources: Array.isArray(entry.sources) ? entry.sources : [] };
  deriveSkillRanks([stand], {
    abilities: actor?.system?.abilities,
    gearSkillBonuses: new Map([[gearGrantKey('skill', stand.system.identifier), grant]]),
    tagGrants, rankRaises, highRankActive: highRankActive(actor), ranksFollowFloor: false
  });
}

/**
 * The stand-in for a skill the actor does not own, from a gear bonus entry (or none: untrained).
 * @param {object} actor
 * @param {string} identifier skill `system.identifier`
 * @param {{ bonus?: number, sources?: string[], label?: string }|null} [entry] gear bonus entry; null = untrained
 * @param {object|null} [definition] the Skill's own definition (a world Skill item); read before the catalog
 * @param {{ gear?: object[] }} [opts] `gear`: the gear whose rank_raise rows count (default: every equipped item)
 * A stand-in with a grant is ranked by `deriveSkillRanks`, as an owned Skill is.
 * @returns {object} skill-shaped, `isGranted: true`, id `granted-<identifier>`
 */
export function buildSkillStandIn(actor, identifier, entry = null, definition = null, { gear } = {}) {
  const official = definition?.system ? definition : catalogEntries('skills').find((s) => s.system?.identifier === identifier);
  const grantedId = `granted-${identifier}`;
  const stat = official ? official.system.stat : 'str';
  const mod = actor?.system?.abilities?.[stat]?.mod ?? 0;
  const bonus = Number(entry?.bonus) || 0;
  const sources = Array.isArray(entry?.sources) ? entry.sources : [];
  const tags = official ? [...(official.system.tags ?? [])] : [SKILL_GROUP_TAGS.combat];
  // A skill the actor has no grant for stays untrained (Rank 0); a grant ranks the stand-in below, as an owned Skill is
  const equipped = Array.isArray(gear) ? gear : typeof actor?.items?.filter === 'function' ? actor.items.filter((i) => i?.type === 'gear' && i.system?.equipped) : [];
  const modifiedRank = 0;
  const totalSkill = modifiedRank + mod;
  const stand = {
    id: grantedId,
    _id: grantedId,
    name: official ? official.name : (entry?.label || identifier),
    type: 'skill',
    img: official ? official.img : 'icons/magic/defensive/shield-barrier-blue.webp',
    isGranted: true,
    baseRank: 0,
    itemBonus: bonus,
    boonBonus: 0,
    modifiedRank,
    effectiveRank: modifiedRank,
    statMod: mod,
    statModStr: signed(mod),
    totalSkill,
    totalSkillStr: signed(totalSkill),
    itemSources: sources.join(', '),
    system: {
      identifier,
      rank: 0,
      itemBonus: bonus,
      boonBonus: 0,
      modifiedRank,
      totalSkill,
      stat,
      checkType: official ? official.system.checkType : 'skill',
      // The official's tags carry its weaponGroup.* and skillGroup.* groups; with no official the stand-in is a combat skill
      tags,
      // A weapon attack with the stand-in deals the official's Base Damage and reaches its rank breaks
      baseDamage: official?.system?.baseDamage,
      rankBreaks: official?.system?.rankBreaks,
      notes: sources.length ? `Granted by ${sources.join(', ')}` : '',
      upgrades: '',
      checked: false
    }
  };
  if (entry) rankAsOwned(actor, stand, entry, equipped, official);
  return stand;
}

/** Identifiers whose missing definition has already been reported this session. */
const reportedMissing = new Set();

/** The definition of a granted Skill: the theme catalog, then the Base reference, then the world's Skill items. */
export function grantedSkillDefinition(identifier, resolver) {
  return findCatalogEntry('skills', identifier) ?? contentRegistry.getReference?.('skills', identifier) ?? resolver.find('skills', identifier) ?? null;
}

/**
 * The Skills the actor has only through a grant, as row sources at the granted Rank. A grant is a `skill` row on working
 * gear or an active buff, or a buff's rank_raise row that takes its Rank from its carrier and gives the Skill when missing.
 * An owned Skill already counts its grants in its own Rank, so it is never listed here. A Skill with no definition
 * (catalog, Base reference or world item) has no rows to read and is skipped.
 * The source's `statMod` and `totalSkill` are computed before the actor's ability mods are derived, so they are stale
 * here; row readers use the Rank and the context, never those two.
 * @param {object} actor
 * @param {{ grantGear?: object[], rankGear?: object[] }} [gear] the gear that still grants abilities, and the gear whose Ranks still count
 * @returns {object[]} skill-shaped sources, id `granted-<identifier>`
 */
export function grantedSkillSources(actor, { grantGear = [], rankGear = [] } = {}) {
  const granting = rankGrantSources(actor, grantGear);
  const identifiers = new Set();
  for (const entry of collectGearSkillBonuses(granting, { tags: actor?.system?.selfTags }).values()) if (entry.kind === 'skill') identifiers.add(entry.identifier);
  for (const row of collectRankRaiseGrants({ sources: granting, tags: actor?.system?.selfTags })) if (row.fromCarrier && row.identifier) identifiers.add(String(row.identifier).trim());
  if (!identifiers.size) return [];
  const resolver = worldSkillResolver();
  const sources = [];
  for (const identifier of [...identifiers].filter(Boolean).sort()) {
    if (typeof actor.getSkillByIdentifier === 'function' && actor.getSkillByIdentifier(identifier)) continue;
    const definition = grantedSkillDefinition(identifier, resolver);
    if (!definition) {
      if (globalThis.game?.ready === true && !reportedMissing.has(identifier)) {
        reportedMissing.add(identifier);
        console.warn(`Sprinter RPG | Granted Skill ${identifier} has no definition: its rows do not apply`);
      }
      continue;
    }
    const entry = collectGearSkillBonuses(rankGrantSources(actor, rankGear), { tags: actor?.system?.selfTags }).get(gearGrantKey('skill', identifier)) ?? { bonus: 0, sources: [] };
    const stand = buildSkillStandIn(actor, identifier, { ...entry, bonus: (Number(entry.bonus) || 0) + roleFloorStart(actor, identifier) }, definition, { gear: rankGear });
    sources.push({ ...stand, system: { ...definition.system, ...stand.system } });
  }
  return sources;
}

/**
 * The skill to roll for `identifier`: the actor's own skill, else a gear-granted stand-in at the granted rank, else an
 * untrained catalog stand-in (rank 0). Returns null only for an empty identifier.
 * @param {object} actor
 * @param {string} identifier
 * @param {object|null} [definition] the Skill's own definition (a world Skill item), read before the catalog
 * @param {{ bonus?: number, sources?: string[] }|null} [grant] a grant that stands in for the gear's (an attack's `toHitRank`); a role's Floor start still applies
 * @returns {object|null}
 */
export function skillStandIn(actor, identifier, definition = null, grant = null) {
  const id = typeof identifier === 'string' ? identifier.trim() : '';
  if (!id) return null;
  const owned = typeof actor?.getSkillByIdentifier === 'function' ? actor.getSkillByIdentifier(id) : null;
  if (owned) return owned;
  const entry = grant ?? gearEntryFor(actor, id) ?? carrierEntryFor(actor, id);
  const floorStart = entry ? roleFloorStart(actor, id) : 0;
  // The same lookup the row sources use, so a world Skill item rolls with its own stat and type
  const own = definition ?? grantedSkillDefinition(id, worldSkillResolver());
  const stand = buildSkillStandIn(actor, id, floorStart ? { ...entry, bonus: (Number(entry.bonus) || 0) + floorStart } : entry, own);
  if (isGearOnlySkillOffline(actor, id)) stand.offline = true;
  return stand;
}

/**
 * The untrained stand-in for the first catalog skill (identifier order) whose tags match a tag query: the skill a vehicle's
 * driver rolls when they own none that fits (3.44d). The skill's identity tag (`id.skill.<identifier>`) is derived, so a
 * catalog entry does not store it; it is added here, or a query for one exact skill would never match. Skills are found by tags, never by name. Null when no skill matches.
 * @param {object} actor
 * @param {object|null} query a tag query (`operateQueryFor(...)`)
 * @returns {object|null}
 */
export function skillStandInByQuery(actor, query) {
  if (!query || typeof query !== 'object') return null;
  const matches = catalogEntries('skills')
    .filter((s) => typeof s.system?.identifier === 'string' && s.system.identifier && matchesTagQuery(new Set([...(s.system.tags ?? []), identityTag('skill', s.system.identifier)]), query))
    .sort((a, b) => a.system.identifier.localeCompare(b.system.identifier));
  return matches.length ? skillStandIn(actor, matches[0].system.identifier) : null;
}
