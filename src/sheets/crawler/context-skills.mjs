/**
 * Page 3 (Skills & Spells) context: rank breakdowns, gear-granted skills and spells,
 * grinding progress and damage formulas.
 *
 * Owned skill and spell ranks are derived once, by `BaseActorDataModel.prepareDerivedItemRanks`;
 * this module only reads them and adds view fields. Gear `grants` rows reference skills and spells by
 * `system.identifier`; names are display text only.
 */
import { normalizeBaseDamage } from '../../utils/damage/base-damage.mjs';
import { HIGH_RANK_FLOOR, TUTORIAL_HELD_UPGRADE_RANK,tutorialUpgradesLocked } from '../../utils/skill/rank-limits.mjs';
import { raceClassUnlockFloor } from '../../utils/character/race-class-floor.mjs';
import { ADVANCEMENT_ROUTE_DEFS, ADVANCEMENT_ROUTES, openRoutes, routeAllowsGain } from '../../utils/skill/advancement-routes.mjs';
import { isSkillUnusable } from '../../utils/skill/animal-skills.mjs';
import { getRequiredGrindingHours, getAdvancementTarget } from '../../data/rules/grinding-rules.mjs';
import { catalogEntries } from '../../content/catalog-lookup.mjs';
import { sortItems } from './context-items.mjs';
import { cooldownBadge, grantedCooldownBadge } from '../../utils/time/cooldown-badge.mjs';
import { contingencyHolds, heldBadgeOf } from '../../documents/actor/contingency-hold.mjs';
import { currentTimeContext } from '../../documents/actor/dungeon-time.mjs';
import { isAttackSkill, skillGroupLabel, spellRole, spellRoleLabel } from '../../utils/tag/tag-mechanics.mjs';
import { offersSpellAttack } from '../../utils/attack/spell-cast-link.mjs';
import { attackText } from '../../utils/attack/attack-text.mjs';
import { hasRuleFlag, RULE_FLAGS } from '../../utils/tag/tag-behaviour.mjs';
import { checkTypeLabel, checkTypeOptions } from '../../data/rules/check-types.mjs';
import { specialtyLabel } from '../../utils/skill/skill-specialty-options.mjs';
import { buildSkillStandIn } from '../../utils/skill/skill-stand-in.mjs';
import { skillUseStandIns } from '../../utils/skill/skill-use.mjs';
import { rankGrantSources } from '../../utils/skill/rank-grant-sources.mjs';
import { collectGearSkillBonuses, collectRankRaiseGrants, gearGrantKey, raiseRowsFor, raisedRank } from '../../models/actors/actor-derivation.mjs';
import { sourceBadge } from '../../utils/content-source.mjs';
import { workingGear } from '../../utils/effects/gear-suppression.mjs';
import { offlineTip } from './gear-offline-display.mjs';
import { langText } from '../../utils/lang-text.mjs';

const signed = (n) => (n >= 0 ? `+${n}` : `${n}`);

function asList(raw) {
  if (Array.isArray(raw)) return raw;
  return raw && typeof raw === 'object' ? Object.values(raw) : [];
}

const SKILL_TEXT = {
  'COG.Skill.HighRankBadge': 'Acts as 15',
  'COG.Skill.HighRankTip': 'Rank {rank} is kept, and acts as 15 until the crawler reaches Floor {floor}.',
  'COG.Skill.UseSuffix': 'use',
  'COG.Skill.TutorialUpgradeBadge': 'Upgrades: Floor 3',
  'COG.Skill.TutorialUpgradeTip': 'Rank {rank} counts for checks; its Rank 10 and 15 Upgrades start on Floor {floor}.'
};

/** Localized sheet text, with the English default when no i18n is loaded. */
const skillText = langText(SKILL_TEXT);

/**
 * The badge of a Rank 10+ skill whose Upgrades above Rank 5 are held back on the Tutorial Floors (Crawlers p. 22). The
 * Rank itself still counts; the badge says when the Upgrades start.
 */
function tutorialUpgradeView(skill, actor, rank) {
  const held = rank >= TUTORIAL_HELD_UPGRADE_RANK && tutorialUpgradesLocked(actor);
  return {
    tutorialUpgradeBadge: held ? skillText('COG.Skill.TutorialUpgradeBadge', {}) : '',
    tutorialUpgradeTip: held ? skillText('COG.Skill.TutorialUpgradeTip', { rank, floor: raceClassUnlockFloor() }) : ''
  };
}

/**
 * The lock badge of a skill whose Used mark is closed at its Rank (`system.rankLimits`): no mark box, and a note saying
 * which ways still raise it ("Advances by Training, Magic").
 */
function advanceView(skill, rank) {
  if (routeAllowsGain(skill, ADVANCEMENT_ROUTES.use, rank)) return { useLocked: false, advanceNote: '' };
  const open = openRoutes(skill, rank).map((id) => ADVANCEMENT_ROUTE_DEFS[id].label);
  return { useLocked: true, advanceNote: open.length ? `Advances by ${open.join(', ')}` : 'No way left to advance' };
}

/**
 * The grind-progress fields of a skill or spell row (hours invested against the Rank's requirement, the pool buttons'
 * enabled states). One function for both row kinds; the strip partial reads them.
 */
function grindView(item, rank, context) {
  const reqHours = getRequiredGrindingHours(rank);
  const investedHours = Number(item.system?.investedHours ?? item.system?.grindHours) || 0;
  return {
    requiredGrindHours: reqHours,
    advancementTarget: getAdvancementTarget(rank),
    investedHours,
    neededHours: Math.max(0, reqHours - investedHours),
    canAdvance: investedHours >= reqHours,
    canAddHour: context.bankedGrindHours > 0 && investedHours < reqHours,
    canSubHour: investedHours > 0,
    progressPct: Math.min(100, Math.round((investedHours / Math.max(1, reqHours)) * 100))
  };
}

/**
 * Sheet-only fields on an owned skill (grinding progress, damage formula). Ranks come from
 * `BaseActorDataModel.prepareDerivedItemRanks`; nothing here writes `skill.system`.
 */
function decorateOwnedSkill(skill, actor, context) {
  skill.sourceBadge = sourceBadge(skill);
  skill.groupLabel = skillGroupLabel(skill);
  skill.specialtyLabel = specialtyLabel(skill.system?.specialty);
  // A `no-ranks` core action has no Ranks, Used mark or grinding: the row shows the [CORE] badge instead (E7.9 D9).
  if (hasRuleFlag(skill, RULE_FLAGS.noRanks)) {
    Object.assign(skill, { isCore: true, isUnusable: isSkillUnusable(skill) });
    skill.hasDamage = false;
    skill.isAttack = false;
    return;
  }
  const baseRank = Number(skill.system?.rank) || 0;
  // A stored Rank above what acts (derived in `deriveSkillRanks`) is shown with a badge saying when it comes online
  const inactiveHighRank = (Number(skill.storedRank) || 0) > (Number(skill.baseRank) || 0);
  Object.assign(skill, {
    isChecked: Boolean(skill.system?.checked),
    highRankBadge: inactiveHighRank ? skillText('COG.Skill.HighRankBadge', {}) : '',
    highRankTip: inactiveHighRank ? skillText('COG.Skill.HighRankTip', { rank: skill.storedRank, floor: HIGH_RANK_FLOOR }) : '',
    ...tutorialUpgradeView(skill, actor, baseRank),
    isUnusable: isSkillUnusable(skill),
    ...advanceView(skill, baseRank),
    ...grindView(skill, baseRank, context)
  });
  const dmg = actor.getSkillDamageData(skill);
  skill.hasDamage = dmg.hasDamage;
  skill.damageFormulaWithStat = dmg.formulaWithStat;
  skill.isAttack = skill.system?.isAttack === true;
}

/** A gear-granted skill the actor does not own, built from its catalog entry (`data` is a gear bonus entry). */
function grantedSkill(data, actor) {
  const skill = buildSkillStandIn(actor, data.identifier, { ...data, label: data.label || data.identifier });
  skill.groupLabel = skillGroupLabel(skill);
  const dmg = actor.getSkillDamageData(skill);
  skill.hasDamage = dmg.hasDamage;
  skill.damageFormulaWithStat = dmg.formulaWithStat;
  skill.isAttack = isAttackSkill(skill) || dmg.hasDamage;
  return skill;
}

/**
 * The uses a `skill_use` grant row gives (the race's, the class's, worn gear's, an active buff's), one row of the Skills list
 * per Skill used. Nothing is embedded, so a Skill the crawler owns is listed beside its own use.
 * @returns {Map<string, object>} stand-ins by their synthetic id `granted-use-<identifier>`
 */
function grantedSkillUses(actor, context) {
  const listed = new Map();
  for (const stand of skillUseStandIns(actor, context.gear.filter((g) => g.system?.equipped))) {
    // A label on the row names the use (`stand.name` already); else the Skill's name with the use suffix
    if (!stand.hasRowLabel) stand.name = `${stand.name} (${skillText('COG.Skill.UseSuffix', {})})`;
    stand.groupLabel = skillGroupLabel(stand);
    const dmg = actor.getSkillDamageData(stand);
    stand.hasDamage = dmg.hasDamage;
    stand.damageFormulaWithStat = dmg.formulaWithStat;
    stand.isAttack = isAttackSkill(stand) || dmg.hasDamage;
    listed.set(stand.id, stand);
  }
  return listed;
}

/**
 * Spells equipped gear grants, keyed by spell identifier: `grants` rows of kind `spell` (from the gear bonus map) and
 * spell outcomes on activated gear.
 */
function gearGrantedSpells(gear, gearBonuses) {
  const granted = new Map();
  const add = (identifier, rank, sources, itemIds, extra = {}) => {
    if (!identifier) return;
    if (!granted.has(identifier)) granted.set(identifier, { identifier, rank, sources: [], itemIds: [], label: '', cooldown: null, ...extra });
    const entry = granted.get(identifier);
    entry.rank = Math.max(entry.rank, rank);
    entry.sources.push(...sources);
    entry.itemIds.push(...itemIds);
  };
  for (const data of gearBonuses.values()) {
    if (data.kind === 'spell') add(data.identifier, data.rank || 1, data.sources, data.itemIds, { label: data.label, cooldown: data.cooldown, grantSources: data.grantSources });
  }
  for (const item of gear) {
    if (!item.system?.equipped) continue;
    for (const out of asList(item.system.outcomes)) {
      if (out?.type !== 'spell') continue;
      if (!out.spellIdentifier) continue; // a row without a linked spell is a one-off effect, not a granted spell
      add(out.spellIdentifier, Number(out.rank) || 1, [item.name], [item.id ?? item._id], { label: out.spellName || out.name || '' });
    }
  }
  return granted;
}

function grantedSpell(data, context) {
  const official = catalogEntries('spells').find(s => s.system?.identifier === data.identifier);
  const grantedId = `granted-spell-${data.identifier}`;
  const stat = official?.system?.stat || 'int';
  const mod = context.system.abilities?.[stat]?.mod ?? 0;
  const sys = official?.system ?? {};
  const sources = data.sources.join(', ');
  return {
    id: grantedId,
    _id: grantedId,
    name: official ? official.name : (data.label || data.identifier),
    type: 'spell',
    img: official?.img || 'icons/svg/aura.svg',
    isGranted: true,
    grantSources: data.grantSources ?? [],
    rank: data.rank,
    modifiedRank: data.rank,
    itemSources: sources,
    statMod: mod,
    statModStr: signed(mod),
    system: {
      identifier: data.identifier,
      rank: data.rank,
      modifiedRank: data.rank,
      stat,
      manaCost: sys.manaCost ?? 0,
      range: sys.range ?? '',
      duration: sys.duration || 'Instantaneous',
      // The grant row's own cooldown wins over the catalog spell's (3.12 D4: the gear carries the use record).
      cooldown: data.cooldown ?? sys.cooldown ?? { value: 0, unit: '' },
      durationConfig: sys.durationConfig ?? { type: 'instant', value: 0 },
      checkType: sys.checkType || 'attack',
      healing: sys.healing ?? {},
      tags: sys.tags ?? [],
      baseDamage: normalizeBaseDamage(sys.baseDamage),
      damageModifiers: sys.damageModifiers || [],
      critMultiplierR5: sys.critMultiplierR5 || 1,
      critMultiplierR15: sys.critMultiplierR15 || 1,
      fumbleDebuff: sys.fumbleDebuff || '',
      onHit: sys.onHit ?? {},
      optionalEffects: sys.optionalEffects || [],
      description: sys.description || `Granted by ${sources}`,
      quote: sys.quote || '',
      upgrades: sys.upgrades || {},
      rankBreaks: sys.rankBreaks || {},
      notes: `Granted by ${sources}`
    }
  };
}

/**
 * Decorate `context.skills` and `context.spells` (owned plus gear-granted) and sort them.
 * Requires `prepareItemLists` and `prepareCoreContext` (for `bankedGrindHours`).
 * @param {object} context
 * @param {Actor} actor
 * @returns {{ grantedSkills: Map<string, object>, grantedSpells: Map<string, object> }}
 *   gear-granted entries by their synthetic id, for the roll actions
 */
export function prepareSkillsAndSpells(context, actor) {
  const rankSources = rankGrantSources(actor, context.gear.filter(g => g.system?.equipped));
  const gearBonuses = collectGearSkillBonuses(rankSources, { tags: actor.system?.selfTags });
  const rankRaises = collectRankRaiseGrants({ sources: rankSources, tags: actor.system?.selfTags });
  const ownedSkills = [...context.skills];
  const ownedSkillIds = new Set(ownedSkills.map(s => s.system?.identifier).filter(Boolean));
  for (const skill of ownedSkills) decorateOwnedSkill(skill, actor, context);

  // Gear-only abilities stay listed in a zone, marked offline when no working gear still grants them
  const working = new Set(workingGear(actor, context.gear, 'grantedAbilities').map(g => g.id ?? g._id));
  // A buff that grants an ability keeps it listed and online: only worn gear goes offline
  const buffGrants = collectGearSkillBonuses(actor.getActiveBuffs?.() ?? [], { tags: actor.system?.selfTags });
  const markOffline = (entry, data) => {
    entry.isOffline = !buffGrants.has(gearGrantKey(data.kind, data.identifier)) && !(data.itemIds ?? []).some(id => working.has(id));
    if (entry.isOffline) entry.offlineTip = offlineTip(actor);
  };

  const grantedSkills = new Map();
  for (const data of gearBonuses.values()) {
    if (data.kind !== 'skill' || ownedSkillIds.has(data.identifier)) continue;
    const skill = grantedSkill(data, actor);
    markOffline(skill, data);
    grantedSkills.set(skill.id, skill);
    context.skills.push(skill);
  }
  // 12.43m: a Skill only a worn item's rank_raise row gives (given if missing) is listed at its granted Rank
  for (const row of rankRaises) {
    const identifier = row.fromCarrier ? String(row.identifier ?? '').trim() : '';
    if (!identifier || ownedSkillIds.has(identifier) || grantedSkills.has(`granted-${identifier}`)) continue;
    const skill = grantedSkill({ identifier, label: identifier, sources: [], itemIds: [], bonus: 0 }, actor);
    grantedSkills.set(skill.id, skill);
    context.skills.push(skill);
  }
  for (const use of grantedSkillUses(actor, context).values()) {
    grantedSkills.set(use.id, use);
    context.skills.push(use);
  }
  context.skills.sort(sortItems);

  // Owned spell ranks come from the DataModel; only gear-granted spells are built here.
  const ownedSpellIds = new Set(context.spells.map(s => s.system?.identifier).filter(Boolean));
  const grantedSpells = new Map();
  for (const data of gearGrantedSpells(context.gear, gearBonuses).values()) {
    if (ownedSpellIds.has(data.identifier)) continue;
    // A granted spell acts at its Rank raised by the rank_raise rows that name it
    const rank = raisedRank(data.rank, raiseRowsFor({ system: { identifier: data.identifier } }, rankRaises));
    const spell = grantedSpell({ ...data, rank }, context);
    markOffline(spell, { ...data, kind: 'spell' });
    grantedSpells.set(spell.id, spell);
    context.spells.push(spell);
  }

  for (const spell of context.spells) {
    if (!spell.isGranted) {
      const rank = Number(spell.system?.rank) || 0;
      spell.isChecked = Boolean(spell.system?.checked);
      Object.assign(spell, advanceView(spell, rank), grindView(spell, rank, context));
    }
    if (spell.isGranted) {
      const mod = context.system.abilities?.[spell.system?.stat || 'int']?.mod ?? 0;
      spell.statMod = mod;
      spell.statModStr = signed(mod);
    }
    const dmg = actor.getSpellDamageData(spell);
    spell.hasDamage = dmg?.hasDamage ?? false;
    spell.damageFormula = dmg?.formula ?? '';
    spell.damageDice = dmg?.dice ?? '';
    spell.damageType = dmg?.damageType || spell.system?.baseDamage?.damageType || '';
    // 3.47: the button follows the structured tags (action.attack, not an aura). The role badge and accent read the tags too.
    spell.isAttack = offersSpellAttack(spell);
    spell.role = spellRole(spell);
    spell.roleLabel = spellRoleLabel(spell.role);
    spell.isHeal = spell.role === 'heal';
    if (spell.isAttack) {
      spell.attackTooltip = attackText('COG.SpellCast.AttackTooltip', {
        rank: spell.system?.rank ?? 0, stat: String(spell.system?.stat || 'int').toUpperCase()
      });
    }
  }
  context.spells.sort(sortItems);

  const now = currentTimeContext(actor);
  // What the actor's Contingencies hold back, read once for every row's [HELD] badge
  const holds = contingencyHolds(actor);
  // 12.44 piece 1 (Question 4985 b): a granted Skill row's RANK cell reads its modified Rank, not a fixed 0
  for (const skill of context.skills) {
    if (skill.isGranted && !skill.isSkillUse) skill.grantedRankShown = Number(skill.modifiedRank) || 0;
    if (!skill.isGranted) skill.cooldownBadge = cooldownBadge(actor, skill, now);
    if (holds && !skill.isGranted) skill.held = heldBadgeOf(actor, skill, holds);
    else if (skill.isSkillUse) skill.cooldownBadge = grantedCooldownBadge(actor, skill, now);
    skill.checkTypeLabel = checkTypeLabel(skill.system?.checkType);
    if (!skill.isGranted) skill.checkTypeOptions = checkTypeOptions(skill.system?.checkType);
  }
  for (const spell of context.spells) {
    spell.cooldownBadge = spell.isGranted ? grantedCooldownBadge(actor, spell, now) : cooldownBadge(actor, spell, now);
    if (holds && !spell.isGranted) spell.held = heldBadgeOf(actor, spell, holds);
  }

  return { grantedSkills, grantedSpells };
}
