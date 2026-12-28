/**
 * src/utils/skill/skill-use.mjs
 * The `skill_use` grant row: "use this Skill, once per day, at Rank = Floor, no Stat Mod". A race, a class, worn gear or an
 * active buff carries the row; it embeds nothing, so a crawler's own copy of the Skill is never touched. The crawler sheet
 * lists the use beside the Skills (`granted-use-<identifier>`) and rolls the object {@link buildSkillUseStandIn} builds, which
 * has no `update`, so the use never marks the crawler's own Skill used. The cooldown record lives on the carrier under
 * `grant.skill_use.<identifier>` (`gateGrantedCooldown`).
 */
import { buildSkillStandIn, grantedSkillDefinition } from './skill-stand-in.mjs';
import { worldSkillResolver } from './weapon-skill-options.mjs';
import { rankGrantSources } from './rank-grant-sources.mjs';
import { getCurrentFloor } from '../floor/current-floor.mjs';
import { GRANT_NO_STAT, grantInForce } from '../../models/items/grant-validation.mjs';
import { countedFloorOf } from '../floor/mob-floor.mjs';

/** The id prefix of a listed use: a quick slot or a roll action names the use by it. */
const SKILL_USE_ID_PREFIX = 'granted-use-';

const signed = (n) => (n >= 0 ? `+${n}` : `${n}`);

/** The item types whose `skill_use` rows always count: the actor's identity. */
const IDENTITY_TYPES = Object.freeze(['race', 'class']);

/**
 * The `skill_use` rows that reach an actor: the rows of its embedded race and class items, then of the equipped gear passed
 * and its active buffs. A row that is not fixed or names no identifier is skipped.
 * @param {object} actor
 * @param {object[]} [equippedGear] the equipped gear whose rows count (the caller's: the sheet passes the gear it lists)
 * @returns {{ row: object, carrier: object, grantIndex: number, identifier: string, key: string }[]}
 */
function skillUseGrants(actor, equippedGear = []) {
  const items = actor?.items;
  if (!items || typeof items.filter !== 'function') return [];
  const identity = items.filter((i) => IDENTITY_TYPES.includes(i?.type));
  const uses = [];
  const tags = actor?.system?.selfTags;
  for (const carrier of [...identity, ...rankGrantSources(actor, equippedGear)]) {
    const grants = carrier?.system?.grants;
    if (!Array.isArray(grants)) continue;
    for (const [grantIndex, row] of grants.entries()) {
      if (row?.kind !== 'skill_use' || (row.mode && row.mode !== 'fixed') || !grantInForce(row, tags)) continue;
      const identifier = String(row.identifier ?? '').trim();
      if (identifier) uses.push({ row, carrier, grantIndex, identifier, key: `grant.skill_use.${identifier}` });
    }
  }
  return uses;
}

/**
 * The Rank one use rolls at: the Floor Number for `rankFrom: 'floor'`, else the row's `rank`; at least 1.
 * @param {object} row a skill_use row
 * @param {number} floor the current Floor Number
 * @returns {number}
 */
function skillUseRank(row, floor) {
  const n = row?.rankFrom === 'floor' ? Number(floor) : Number(row?.rank);
  return Math.max(1, Math.floor(n) || 1);
}

/**
 * The skill-shaped object `rollSkill` rolls for a use. `uses` are the rows (from {@link skillUseGrants}) that name one Skill
 * (one row, or several carriers giving the same Skill: the highest Rank acts and every carrier is a cooldown source).
 * Built on {@link buildSkillStandIn}; then the Rank is the use's and the Stat Mod is the row's (`'none'`: 0, `''`: the
 * Skill's own Stat).
 * @param {object} actor
 * @param {object|object[]} uses
 * @param {object|null} [definition] the Skill's definition (default: the catalog, Base reference or a world Skill)
 * @returns {object|null} skill-shaped, `isGranted` and `isSkillUse` true, id `granted-use-<identifier>`; null when no definition of the Skill exists
 */
function buildSkillUseStandIn(actor, uses, definition = null) {
  const list = (Array.isArray(uses) ? uses : [uses]).filter(Boolean);
  const floor = countedFloorOf(actor, getCurrentFloor());
  const ranked = list.map((use) => ({ use, rank: skillUseRank(use.row, floor) }));
  const best = ranked.reduce((a, b) => (b.rank > a.rank ? b : a));
  const identifier = best.use.identifier;
  const official = definition ?? grantedSkillDefinition(identifier, worldSkillResolver());
  if (!official) return null;
  const stand = buildSkillStandIn(actor, identifier, null, official);
  const rank = best.rank;
  const stat = best.use.row.stat === GRANT_NO_STAT ? GRANT_NO_STAT : (best.use.row.stat || stand.system.stat);
  const mod = stat === GRANT_NO_STAT ? 0 : (Number(actor?.system?.abilities?.[stat]?.mod) || 0);
  const id = `${SKILL_USE_ID_PREFIX}${identifier}`;
  const carriers = [...new Set(ranked.map(({ use }) => use.carrier?.name).filter(Boolean))];
  return {
    ...stand,
    id,
    _id: id,
    name: String(best.use.row.label || '').trim() || stand.name,
    hasRowLabel: Boolean(String(best.use.row.label || '').trim()),
    isSkillUse: true,
    baseRank: rank,
    modifiedRank: rank,
    effectiveRank: rank,
    statMod: mod,
    statModStr: signed(mod),
    totalSkill: rank + mod,
    totalSkillStr: signed(rank + mod),
    itemSources: carriers.join(', '),
    grantSources: ranked.map(({ use, rank: r }) => ({ itemId: use.carrier?.id ?? use.carrier?._id ?? '', key: use.key, grantIndex: use.grantIndex, rank: r })),
    system: {
      ...stand.system,
      rank,
      modifiedRank: rank,
      totalSkill: rank + mod,
      stat,
      rankSource: 'own',
      notes: carriers.length ? `Granted by ${carriers.join(', ')}` : ''
    }
  };
}

/**
 * The stand-ins of every use that reaches an actor, one per Skill used (see {@link buildSkillUseStandIn}); a Skill the world
 * has no definition of is left out. The crawler sheet lists them and the interrupt prompt offers them.
 * @param {object} actor
 * @param {object[]} [equippedGear] see {@link skillUseGrants}
 * @returns {object[]}
 */
export function skillUseStandIns(actor, equippedGear = []) {
  const byIdentifier = new Map();
  for (const use of skillUseGrants(actor, equippedGear)) byIdentifier.set(use.identifier, [...(byIdentifier.get(use.identifier) ?? []), use]);
  return [...byIdentifier.values()].map((uses) => buildSkillUseStandIn(actor, uses)).filter(Boolean);
}
