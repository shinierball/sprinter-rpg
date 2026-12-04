/**
 * Skill Advancement on the actor: the use mark, the check roller, the rank-gain choke point and the ad hoc
 * single-skill check. The Level writer (gainLevels), the grind Level tracker and Stat point spending.
 */
import { getRequiredGrindingHours } from '../../data/rules/grinding-rules.mjs';
import { withFlags } from '../../utils/flags.mjs';
import { collectCheckModifiers, collectRollAdvantage } from '../../utils/roll/damage-modifiers.mjs';
import { CHECK_TAGS, isPassiveSkill } from '../../utils/tag/tag-mechanics.mjs';
import { hasRuleFlag, RULE_FLAGS } from '../../utils/tag/tag-behaviour.mjs';
import { isAmazingOrBetterOutcome } from '../../utils/roll/amazing-success.mjs';
import { resolveFloorRows } from '../../utils/floor/floor-limited-rows.mjs';
import { buildRollContext, resolveRowAdvantage } from '../../utils/roll/roll-context.mjs';
import { confirmRuleBreak, markRuleBreak } from '../../utils/rule-break.mjs';
import { getRankCap, getRankCeiling } from '../../utils/skill/rank-cap.mjs';
import { advancingNoun, isAdvancingType } from '../../utils/skill/spells-advance.mjs';
import { isFloorRanked, ranksFollowFloorOf } from '../../utils/skill/rank-source.mjs';
import { ADVANCEMENT_ROUTES, routeAllowsGain, routeOfSource } from '../../utils/skill/advancement-routes.mjs';
import { clearRouteStamp, confirmRouteGain, hasRouteStamp, routeLimitPhrase } from './advancement-gates.mjs';
import { advancementTarget, grindLevelProgress } from '../../utils/skill/skill-advancement.mjs';
import { openWindow, isWithinWindow, formatWindow } from '../../utils/time/time-window.mjs';
import { currentTimeContext } from './dungeon-time.mjs';
import { petLevelsFor } from '../../data/rules/pet-rules.mjs';
import { petsOwnedBy } from '../../utils/pet/pet-lookup.mjs';
import { levelGainDelta, levelLossDelta } from '../../utils/character/advancement-delta.mjs';
import { buildAdvancementCard } from '../../chat/advancement-card.mjs';
import { DAY_HOURS } from '../../utils/time/timing.mjs';
import { fireLevelUpTriggers } from './event-triggers.mjs';
import { langText } from '../../utils/lang-text.mjs';
import { effectiveFloor, isRaceClassLocked, raceClassUnlockFloor } from '../../utils/character/race-class-floor.mjs';

/** Highest Level the book allows; going past it is a Rule Break. */
const MAX_LEVEL = 250;
const STAT_KEYS = ['str', 'int', 'con', 'dex', 'cha'];

const ADVANCEMENT_TEXT = {
  'COG.Advancement.StatPointsHeldTitle': 'Stat Points Banked',
  'COG.Advancement.StatPointsHeldMessage': 'Stat points from Levels are spent from Floor {floor}, and {actor} is on Floor {current}. Spend one on {stat} anyway as a Rule Break?',
  'COG.Advancement.StatPointsHeldReason': 'Stat points are spent from Floor {floor}; {actor} is on Floor {current}.'
};
const advancementText = langText(ADVANCEMENT_TEXT);

const signed = (n) => (n > 0 ? ` + ${n}` : n < 0 ? ` - ${Math.abs(n)}` : '');


/**
 * Mark a skill as used in play, so the next advancement check rolls it. The one writer of
 * `system.checked = true`.
 * No-op for an actor whose Ranks follow the Floor (a pet), passive skills, an already-marked skill, a skill whose use route is closed at its Rank (the sheet's lock badge
 * says how it does advance), or something that cannot be updated.
 * @param {Item} skillItem
 * @param {object} [params]
 * @param {string} [params.reason] Why the skill is marked ('roll', 'attack', 'damage-effect'); informational
 * @param {boolean} [params.allowPassive=false] Mark even a passive skill. Only the Damage Effect mark
 *   choice sets this: the dataset's Damage Effects are passive skills the player may still advance.
 * @returns {Promise<boolean>} True when the mark was written
 */
export async function markSkillUsed(actor, skillItem, { reason, allowPassive = false } = {}) {
  if (!skillItem || typeof skillItem.update !== 'function') return false;
  if (ranksFollowFloorOf(actor)) return false; // a pet's Ranks are the Floor: nothing to advance
  if (skillItem.system?.checked) return false;
  if (hasRuleFlag(skillItem, RULE_FLAGS.noRanks)) return false;
  if (!allowPassive && isPassiveSkill(skillItem)) return false;
  if (!routeAllowsGain(skillItem, ADVANCEMENT_ROUTES.use)) return false;
  try {
    await skillItem.update({ 'system.checked': true });
    return true;
  } catch {
    return false;
  }
}

/**
 * Marks the Skill that carries each ticked maneuver (core pp. 184, 190). A maneuver whose offering row says `markOn: 'amazing'`
 * (a `declare` row's option) marks only when `outcomeId` is an Amazing Success or better.
 * @param {object} actor
 * @param {Array<{ tag: string, carrierId?: string, markOn?: 'amazing' }>} maneuvers the model's maneuvers (`buildAttackOptions(...).maneuvers`)
 * @param {string[]} ticked the roll's situation tags
 * @param {{ outcomeId?: string|null }} [opts] the degree of the Attack
 * @returns {Promise<string[]>} ids of the Skills marked
 */
export async function markTickedManeuvers(actor, maneuvers, ticked, { outcomeId = null } = {}) {
  const marked = [];
  for (const maneuver of (maneuvers ?? []).filter(m => ticked.includes(m.tag))) {
    if (maneuver.markOn === 'amazing' && !isAmazingOrBetterOutcome(outcomeId)) continue;
    const carrier = maneuver.carrierId ? actor.items.get(maneuver.carrierId) : null;
    if (carrier?.type === 'skill' && await actor.markSkillUsed(carrier, { reason: 'maneuver', allowPassive: true })) marked.push(carrier.id);
  }
  return marked;
}

/** The Dodge Skill's identifier: an Evade marks it (core p. 190). */
const DODGE_IDENTIFIER = 'dodge';

/**
 * An Evade marks Dodge for advancement while its use route is open (below Rank 5; core p. 190). A Passive Skill, so the
 * mark is `allowPassive`.
 * @returns {Promise<boolean>} True when a mark was written
 */
export async function markDodgeForEvade(actor) {
  const dodge = actor.items.find(i => i.type === 'skill' && i.system?.identifier === DODGE_IDENTIFIER);
  return dodge ? markSkillUsed(actor, dodge, { reason: 'evade', allowPassive: true }) : false;
}

/**
 * Roll one Skill Advancement Check: d20 (2d20kh with advantage) plus the training bonus and every
 * matching `checkModifiers` row under the `check.advancement` tag. Passes on total >= the target (the
 * Rank plus any DC modifier); Rank 0 always passes. Rolls only; the caller applies the result.
 * @param {Item} skill
 * @param {object} [params]
 * @param {number} [params.bonus=0] Flat bonus (a training room's roll bonus)
 * @param {boolean} [params.advantage=false] Roll 2d20 keep highest (an `advantage` row on the actor adds to it; a disadvantage row cancels it)
 * @param {Array<string>} [params.situations] ticked `situation.*` tags (no dialog: batch checks run unattended)
 * @param {number} [params.dcModifier=0] Added to the target
 * @param {number} [params.rank] Rank to test against (defaults to the skill's Rank)
 * @param {number|{total: number}} [params.rollResult] Inject the d20 total (tests, headless callers)
 * @param {boolean} [params.floorEnd=false] Tag the roll `check.advancement.floor_end` (End-of-floor check)
 * @param {Set<string>} [params.floorRows] Keys of the `usesPer: 'floor'` rows that apply to this skill (see `resolveFloorRows`)
 * @returns {Promise<{total: number, target: number, passed: boolean, formula: string, breakdown: string[], rank: number}>}
 */
export async function rollAdvancementCheck(actor, skill, { bonus = 0, advantage = false, dcModifier = 0, rank, rollResult, situations = [], floorEnd = false, floorRows = null } = {}) {
  const currentRank = Number(rank ?? skill?.system?.rank ?? skill?.rank) || 0;
  const target = Math.max(0, advancementTarget(currentRank) + (Number(dcModifier) || 0));

  // The End-of-floor check also carries `check.advancement.floor_end`; `floorRows` are the once-per-floor rows chosen for this skill
  const context = buildRollContext({
    actor, phase: 'advancement', item: skill, check: 'advancement', situations, tags: floorEnd ? [CHECK_TAGS.advancementFloorEnd] : []
  });
  const mods = collectCheckModifiers(actor, context, { floorRows });
  // Advantage rows on the actor (race, class, gear, buffs) join the caller's own advantage (a training room)
  const rowAdv = collectRollAdvantage(actor, context, { floorRows });
  const found = { advantages: [...rowAdv.advantages, ...(advantage ? ['Advantage'] : [])], disadvantages: rowAdv.disadvantages };
  const die = resolveRowAdvantage(found).formula;
  const flat = (Number(bonus) || 0) + mods.flatBonus;
  const formula = `${die}${signed(flat)}${mods.diceParts.map(d => ` + ${d}`).join('')}`;

  let total;
  if (typeof rollResult === 'number') total = rollResult;
  else if (rollResult?.total !== undefined) total = rollResult.total;
  else {
    try {
      const roll = await new Roll(formula).evaluate();
      total = Number(roll?.total);
    } catch {
      total = NaN;
    }
    if (!Number.isFinite(total)) total = 10 + flat;
  }

  return {
    total,
    target,
    formula,
    breakdown: mods.breakdown,
    rollMode: resolveRowAdvantage(found).mode,
    rank: currentRank,
    passed: currentRank <= 0 || total >= target
  };
}

/**
 * The one choke point for gaining a Skill Rank, used by checks, grinding, training and untrained
 * training. Past the Rank cap or a limit on the gain's route (`system.rankLimits`) the gain needs a Rule Break
 * confirmation; declining leaves the Rank alone. Never hard-blocks.
 * @param {Item} skill
 * @param {object} [params]
 * @param {string} [params.source] 'check' | 'batch' | 'grind' | 'training' | 'untrained': names the route whose limit applies (see `routeOfSource`)
 * @param {object} [params.options] Passed to confirmRuleBreak (`ruleBreak: true` pre-confirms)
 * @param {boolean} [params.routeChecked=false] A gate already asked about the route limit (a batch, an ad hoc check, training); only the Rank cap is asked here. A skill's
 *   matching route stamp (grind hours put in as a Rule Break) counts the same and is spent by the gain.
 * @returns {Promise<{gained: boolean, ruleBreak: boolean, newRank: number, reason?: 'declined'|'floor-ranked', limit?: 'cap'|'limited'}>}
 */
export async function applyRankGain(actor, skill, { source, options = {}, routeChecked = false } = {}) {
  const rank = Number(skill?.system?.rank ?? skill?.rank) || 0;
  if (isFloorRanked(skill)) {
    globalThis.ui?.notifications?.info?.(`${skill?.name ?? 'This skill'} has a Rank equal to the Floor number, so it does not advance.`);
    return { gained: false, ruleBreak: false, newRank: rank, reason: 'floor-ranked' };
  }
  const route = routeOfSource(source);
  const closed = !routeAllowsGain(skill, route, rank);
  const stamped = closed && !routeChecked && hasRouteStamp(skill, route, rank);
  const limited = closed && !routeChecked && !stamped;
  const cap = Math.min(getRankCap(actor, skill), getRankCeiling(skill) ?? Infinity);
  const capped = rank >= cap;
  // A route Rule Break confirmed upstream (a gate or a stamp) is still a Rule Break on the gain
  let ruleBreak = closed && !limited;

  if (limited || capped) {
    const reasons = [];
    if (limited) reasons.push(routeLimitPhrase(skill, route, rank));
    if (capped) reasons.push(`is at its Rank cap (${cap})`);
    const confirm = await confirmRuleBreak({
      title: limited ? `${advancingNoun(skill)} Does Not Advance This Way` : 'Rank Cap Reached',
      message: `${skill?.name ?? 'This skill'} ${reasons.join(' and ')}. Advance anyway as a Rule Break?`,
      options
    });
    if (!confirm.confirmed) {
      return { gained: false, ruleBreak: false, newRank: rank, reason: 'declined', limit: limited ? 'limited' : 'cap' };
    }
    ruleBreak = true;
  }

  const newRank = rank + 1;
  if (typeof skill.update === 'function') {
    await skill.update({ 'system.rank': newRank });
  } else if (skill.system) {
    skill.system.rank = newRank;
  } else {
    skill.rank = newRank;
  }
  if (stamped) await clearRouteStamp(skill);
  return { gained: true, ruleBreak, newRank };
}

/**
 * Roll a check for a skill and apply a gain through applyRankGain. Shared by the ad hoc check and the
 * grind paths. Does not touch the use mark or hours.
 * @returns {Promise<{check: object, outcome: 'gain'|'fail'|'capped'|'limited', gain: object|null, ruleBreak: boolean, newRank: number}>}
 */
export async function resolveAdvancementCheck(actor, skill, { rollOptions = {}, source, options = {}, routeChecked = false } = {}) {
  // An End-of-floor roll settles its once-per-floor rows first, unless the batch already did for the whole run
  let floorRuleBreak = Boolean(rollOptions.floorRuleBreak);
  let checkOptions = rollOptions;
  if (rollOptions.floorEnd && !rollOptions.floorRows) {
    const floor = await resolveFloorRows(actor, [skill], options);
    checkOptions = { ...rollOptions, floorRows: floor.rows.get(skill.id) ?? new Set() };
    floorRuleBreak = floor.ruleBreaks.get(skill.id) === true;
  }
  const check = await rollAdvancementCheck(actor, skill, checkOptions);
  let outcome = check.passed ? 'gain' : 'fail';
  let gain = null;
  if (check.passed) {
    gain = await applyRankGain(actor, skill, { source, options, routeChecked });
    if (!gain.gained) outcome = gain.limit === 'limited' ? 'limited' : 'capped';
  }
  return { check, outcome, gain, ruleBreak: Boolean(gain?.ruleBreak) || floorRuleBreak, newRank: gain?.gained ? gain.newRank : check.rank };
}

/**
 * The check a skill earns once its invested grind hours reach its requirement. Rolls and applies the
 * gain, then empties the skill's invested hours; the hours beyond the requirement come back as
 * `surplusHours` for the caller to return to the pool (never kept on the same skill). Leaves the use
 * mark alone: grinding does not clear marks.
 * @param {Item} skill
 * @param {object} params
 * @param {number} params.invested Hours invested in the skill, this grind included
 * @param {object} [params.options] `rollResult`, `ruleBreak` and `interactive` pass through
 * @returns {Promise<object>} The `skillAdvancement` record the grind card and callers read
 */
export async function runGrindAdvancement(actor, skill, { invested, options = {} }) {
  const previousRank = Number(skill.system?.rank) || 0;
  const requiredHours = getRequiredGrindingHours(previousRank);

  // Once per grind day (30 dungeon hours of world time) per skill; a repeat is allowed as a Rule Break.
  let dayRuleBreak = false;
  const now = currentTimeContext();
  if (isWithinWindow(skill.system?.grindStamp, now)) {
    const confirm = await confirmRuleBreak({
      title: 'Already Ground Today',
      message: `${skill.name} was already ground within the last ${DAY_HOURS} hours (${formatWindow(skill.system.grindStamp, now)}). Grind it again as a Rule Break?`,
      options
    });
    if (!confirm.confirmed) {
      if (Number(skill.system?.investedHours) !== Number(invested)) await skill.update({ 'system.investedHours': Number(invested) || 0 });
      return {
        skillName: skill.name,
        previousRank,
        newRank: previousRank,
        requiredHours,
        investedHours: Number(invested) || 0,
        surplusHours: 0,
        target: advancementTarget(previousRank),
        roll: null,
        passed: false,
        outcome: 'declined',
        declined: true,
        ruleBreak: false
      };
    }
    dayRuleBreak = true;
  }

  const { check, outcome, ruleBreak, newRank } = await resolveAdvancementCheck(actor, skill, {
    rollOptions: { rollResult: options.rollResult, advantage: options.advantage === true },
    source: 'grind',
    options
  });
  await skill.update({ 'system.investedHours': 0, 'system.grindStamp': openWindow(DAY_HOURS, now) });
  return {
    skillName: skill.name,
    previousRank,
    newRank,
    requiredHours,
    investedHours: 0,
    surplusHours: Math.max(0, (Number(invested) || 0) - requiredHours),
    target: check.target,
    roll: check.total,
    formula: check.formula,
    rollMode: check.rollMode,
    passed: outcome === 'gain',
    outcome,
    capped: outcome === 'capped',
    limited: outcome === 'limited',
    ruleBreak: ruleBreak || dayRuleBreak
  };
}

/**
 * Level every pet this crawler owns (not a dedicated mount, which never levels) by the book: two Levels per crawler
 * Level until the pet is Level 15, then one for one, 3 Stat points per Level the pet gains.
 * @param {Actor} crawler
 * @param {number} crawlerLevels Levels the crawler gained
 * @param {object} [options] Passed to `gainLevels`
 * @returns {Promise<Array<{actorId: string, actorName: string, previousLevel: number, newLevel: number, pointsGained: number}>>}
 */
async function followOwnerLevels(crawler, crawlerLevels, options) {
  const followed = [];
  for (const pet of petsOwnedBy(crawler)) {
    if (pet.system?.details?.isMount) continue;
    const { levelsGained } = petLevelsFor({ petLevel: pet.system?.details?.level, crawlerLevels });
    if (!levelsGained) continue;
    const res = await gainLevels(pet, levelsGained, { source: 'follow', options });
    if (res.levelsGained) followed.push({ actorId: pet.id, actorName: pet.name, previousLevel: res.previousLevel, newLevel: res.newLevel, pointsGained: res.pointsGained });
  }
  return followed;
}

/**
 * The single Level writer (crawlers and pets). Adds Levels, resets a crawler's grind-hour Level tracker (any Level
 * gain erases it) and banks 3 pending Stat points per Level. A crawler's pets follow it (`followOwnerLevels`); a pet
 * that gains Levels directly follows nobody. Going past Level 250 needs a Rule Break confirmation; declining leaves
 * the Level alone.
 * @param {number} n Levels to add
 * @param {object} [params]
 * @param {string} [params.source] 'grind' | 'xp' | 'award' | 'follow' (informational)
 * @param {object} [params.options] Passed to confirmRuleBreak (`ruleBreak: true` pre-confirms)
 * @returns {Promise<{previousLevel: number, newLevel: number, levelsGained: number, pointsGained: number, ruleBreak: boolean, pets: object[]}>}
 */
export async function gainLevels(actor, n, { source, options = {} } = {}) {
  const previousLevel = Math.max(1, Math.trunc(Number(actor.system?.details?.level)) || 1);
  const none = { previousLevel, newLevel: previousLevel, levelsGained: 0, pointsGained: 0, ruleBreak: false, pets: [] };
  const isPet = actor.type === 'pet';
  if (actor.type !== 'crawler' && !isPet) return none;
  const levels = Math.max(0, Math.trunc(Number(n)) || 0);
  if (levels === 0) return none;

  let ruleBreak = false;
  if (previousLevel + levels > MAX_LEVEL) {
    const confirm = await confirmRuleBreak({
      title: 'Level Limit',
      message: `The Level limit is ${MAX_LEVEL}. ${actor.name} would reach Level ${previousLevel + levels}. Award the Levels anyway as a Rule Break?`,
      options
    });
    if (!confirm.confirmed) return none;
    ruleBreak = true;
  }

  const delta = levelGainDelta(actor.system?.details, levels);
  const { newLevel, pointsGained } = delta;
  const update = { ...delta.update };
  if (isPet) delete update['system.details.grindLevelHours']; // a pet has no grind tracker
  await actor.update(update);
  await fireLevelUpTriggers(actor, levels, options);
  const pets = isPet ? [] : await followOwnerLevels(actor, levels, options);
  return { previousLevel, newLevel, levelsGained: levels, pointsGained, ruleBreak, pets };
}

/**
 * Take back Levels an XP award gave, with the Stat points it banked (the undo of `gainLevels`). Writes the recorded
 * numbers, never a Level recomputed from XP. Pets that followed keep their Levels.
 * @param {Actor} actor
 * @param {number} levels Levels to take back
 * @param {number} points Stat points those Levels banked
 * @returns {Promise<{levelsTaken: number, newLevel: number}>}
 */
export async function takeBackLevels(actor, levels, points) {
  const delta = levelLossDelta(actor.system?.details, levels, points);
  if (Object.keys(delta.update).length) await actor.update(delta.update);
  return { levelsTaken: delta.levelsTaken, newLevel: delta.newLevel };
}

/**
 * Credit grind hours toward a Level. Reaching the current Level gains one (or 1d2 when the GM ticked the
 * lowest-Level box) through gainLevels; otherwise the hours accrue on the tracker.
 * @param {number} hours Hours credited to the pool this grind
 * @param {object} [params]
 * @param {boolean} [params.lowestLevelBonus=false] GM checkbox: roll 1d2 Levels instead of 1
 * @param {number} [params.d2] Inject the d2 result (tests)
 * @returns {Promise<{levelsGained: number, previousLevel: number, newLevel: number, tracker: number, bonusRolled: boolean, d2: number|null, pointsGained: number}|null>}
 */
export async function creditGrindLevelHours(actor, hours, { lowestLevelBonus = false, d2, options = {} } = {}) {
  if (actor.type !== 'crawler') return null;
  const level = Math.max(1, Math.trunc(Number(actor.system?.details?.level)) || 1);
  const progress = grindLevelProgress({ level, tracker: actor.system?.details?.grindLevelHours, hours });
  if (!progress.levelsGained) {
    await actor.update({ 'system.details.grindLevelHours': progress.tracker });
    return { levelsGained: 0, previousLevel: level, newLevel: level, tracker: progress.tracker, bonusRolled: false, d2: null, pointsGained: 0, pets: [] };
  }
  let count = progress.levelsGained;
  let rolled = null;
  if (lowestLevelBonus) {
    if (Number.isFinite(Number(d2))) rolled = Math.min(2, Math.max(1, Math.trunc(Number(d2))));
    else {
      try {
        rolled = Number((await new Roll('1d2').evaluate())?.total);
      } catch {
        rolled = NaN;
      }
      if (!Number.isFinite(rolled)) rolled = 1;
    }
    count = rolled;
  }
  const res = await gainLevels(actor, count, { source: 'grind', options });
  return {
    levelsGained: res.levelsGained,
    previousLevel: res.previousLevel,
    newLevel: res.newLevel,
    tracker: res.levelsGained ? 0 : progress.tracker,
    bonusRolled: lowestLevelBonus,
    d2: rolled,
    pointsGained: res.pointsGained,
    pets: res.pets
  };
}

/**
 * Spend one pending Stat point on a stat: raises the base (Unenhanced) and Enhanced score by 1. The
 * saferoom restriction is narrative, so nothing blocks it beyond having a point to spend.
 * A pet's Stat points may not go into Intelligence (core book p. 231): spending one there asks a Rule Break.
 * @param {string} stat 'str' | 'int' | 'con' | 'dex' | 'cha'
 * @param {object} [options] Passed to confirmRuleBreak (`ruleBreak: true` pre-confirms)
 * @returns {Promise<{spent: boolean, stat?: string, remaining: number}>}
 */
export async function spendStatPoint(actor, stat, options = {}) {
  const s = String(stat ?? '').toLowerCase().trim();
  const pending = Math.max(0, Math.trunc(Number(actor.system?.details?.pendingStatPoints)) || 0);
  if (!STAT_KEYS.includes(s) || pending <= 0) return { spent: false, remaining: pending };
  let ruleBreak = false;
  if (isRaceClassLocked(actor)) {
    const floorData = { floor: raceClassUnlockFloor(), current: effectiveFloor(actor), actor: actor.name, stat: s.toUpperCase() };
    const confirm = await confirmRuleBreak({
      title: advancementText('COG.Advancement.StatPointsHeldTitle'),
      message: advancementText('COG.Advancement.StatPointsHeldMessage', floorData),
      reason: advancementText('COG.Advancement.StatPointsHeldReason', floorData),
      options
    });
    if (!confirm.confirmed) return { spent: false, stat: s, remaining: pending };
    ruleBreak = true;
  }
  if (actor.type === 'pet' && s === 'int') {
    const confirm = await confirmRuleBreak({
      title: 'Pet Intelligence',
      message: `A pet's Stat points may not go into Intelligence. Put one into ${actor.name}'s Intelligence anyway as a Rule Break?`,
      options
    });
    if (!confirm.confirmed) return { spent: false, stat: s, remaining: pending };
    ruleBreak = true;
  }
  const raised = await actor.increaseUnenhancedStat(s, 1);
  if (raised?.declined) return { spent: false, stat: s, remaining: pending };
  await actor.update({ 'system.details.pendingStatPoints': pending - 1 });
  if (ruleBreak) await markRuleBreak(actor);
  return { spent: true, stat: s, remaining: pending - 1 };
}

/**
 * Post the chat card for one Skill Advancement Check.
 * @param {object} d AdvancementCardData plus `skillId`
 */
export async function postAdvancementCard(actor, d) {
  const { skillId, ...cardData } = d;
  return ChatMessage.create(withFlags({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: buildAdvancementCard({ actorName: actor.name, ...cardData })
  }, {
    isSkillAdvancement: true,
    skillId,
    advancement: {
      mode: 'single',
      ruleBreak: Boolean(cardData.ruleBreak),
      results: [{
        skillId,
        skillName: cardData.skillName,
        previousRank: cardData.previousRank,
        newRank: cardData.newRank,
        rollTotal: cardData.rollTotal,
        target: cardData.target,
        outcome: cardData.outcome
      }]
    }
  }));
}

/**
 * The ad hoc Skill Advancement Check: one skill, any time. An unmarked skill needs a Rule Break
 * confirmation. The check clears that skill's use mark.
 * @param {Item|string} skillOrId
 * @param {object} [options] `rollResult` injects the d20 total; `silent` skips the chat card;
 *   `ruleBreak: true` pre-confirms prompts
 * @returns {Promise<object|null>} null when the skill is not found
 */
export async function runAdvancementCheck(actor, skillOrId, options = {}) {
  const skill = typeof skillOrId === 'string'
    ? actor.items?.get(skillOrId)
    : skillOrId;
  if (!skill || !isAdvancingType(skill)) return null;

  const noun = advancingNoun(skill);
  // The unmarked question and a closed use route are one dialog; the gain then does not ask the route again
  const unmarked = !skill.system?.checked;
  const useClosed = !routeAllowsGain(skill, ADVANCEMENT_ROUTES.use);
  let ruleBreak = false;
  if (useClosed) {
    const gate = await confirmRouteGain(actor, skill, ADVANCEMENT_ROUTES.use, {
      options,
      verb: 'Roll a Skill Advancement Check',
      title: unmarked ? `${noun} Not Marked` : undefined,
      also: unmarked ? ['has not been used since its last check'] : []
    });
    if (!gate.ok) return { rolled: false, passed: false, ruleBreak: false, reason: 'declined' };
    ruleBreak = true;
  } else if (unmarked) {
    const confirm = await confirmRuleBreak({
      title: `${noun} Not Marked`,
      message: `${skill.name} has not been used since its last check. Roll a Skill Advancement Check anyway as a Rule Break?`,
      options
    });
    if (!confirm.confirmed) return { rolled: false, passed: false, ruleBreak: false, reason: 'declined' };
    ruleBreak = true;
  }

  const { check, outcome, ruleBreak: gainRuleBreak, newRank } = await resolveAdvancementCheck(actor, skill, {
    rollOptions: { rollResult: options.rollResult, floorEnd: options.floorEnd === true },
    source: 'check',
    options,
    routeChecked: useClosed
  });
  ruleBreak = ruleBreak || gainRuleBreak;

  if (skill.system?.checked) await skill.update({ 'system.checked': false });

  if (!options.silent) {
    await postAdvancementCard(actor, {
      skillId: skill.id,
      skillName: skill.name,
      previousRank: check.rank,
      newRank,
      target: check.target,
      rollTotal: check.total,
      formula: check.formula,
      rollMode: check.rollMode,
      outcome,
      ruleBreak
    });
  }
  return {
    rolled: true,
    passed: outcome === 'gain',
    outcome,
    ruleBreak,
    previousRank: check.rank,
    newRank,
    total: check.total,
    target: check.target,
    formula: check.formula
  };
}
