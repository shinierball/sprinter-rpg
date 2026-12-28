/**
 * The stages of `rollSkill` (3.43). Plain functions taking the actor first, never `this`; the orchestrator is
 * `actorSkillsMixin.rollSkill` in actor-skills.mjs. The card HTML is in skill-roll-card.mjs, the fragments shared with
 * `rollSpell` in use-card-parts.mjs.
 */
import { getHpPerBar } from '../combat-metrics.mjs';
import { COGSessionEngine } from '../session/session-engine.mjs';
import { rollTotalPatch } from '../../utils/roll/roll-total-flag.mjs';
import { craftGradePatch } from '../../utils/crafting/craft-flags.mjs';
import { cardSummary, CARD_PROFILES } from '../../utils/item-describer/card-summary.mjs';
import { getItemAllTags } from '../active-tags.mjs';
import { confirmUnusableSkill } from '../../utils/skill/animal-skills.mjs';
import { gateAttackRange, outOfRangeLineHtml, findOutOfRange } from '../../utils/attack/attack-range.mjs';
import { itemBaseReachFeet, isTouchDelivery } from '../../utils/attack/touch-reach.mjs';
import { cameraParts, consumeArmedCamera } from '../../utils/roll/cameras.mjs';
import { getAssistSpec, buildCheckRecord, combatRefFor, rollerTokenIdOf, CHECK_RECORD_FLAG } from '../../utils/roll/check-assists.mjs';
import { checkRerollStamp } from './check-reroll-stamp.mjs';
import { sanitizeContestRef, moveLine } from '../../utils/contest/contest-roll.mjs';
import { sanitizeCraftRef, craftContextTags, craftTierLine, craftDifficultyLine, craftOutcome } from '../../utils/crafting/crafting-engine.mjs';
import { sanitizePatronCheckRef } from '../../utils/patron/patron-check-ref.mjs';
import { sanitizePetCheckRef } from '../../utils/pet/pet-check-ref.mjs';
import { PET_TAGS } from '../../data/tag-vocabulary.mjs';
import { castsAuraOnly } from '../../utils/area/aura-only.mjs';
import { CHECK_TAGS } from '../../utils/tag/tag-mechanics.mjs';
import { sanitizePartyCheckRef } from '../../utils/roll/party-ref.mjs';
import { sanitizeVehicleRef, vehicleCheckSetup, vehicleCheckKeys, withVehicleSources } from '../../utils/vehicle/vehicle-check.mjs';
import { floorRuleBreakCard } from '../../utils/floor/floor-rule-break.mjs';
import { collectCheckToHit, rollCheckTargets } from '../../utils/attack/per-target-to-hit.mjs';
import { checkTargetRecords } from '../../utils/attack/check-target-records.mjs';
import { resolveStatSubstitution } from '../../utils/roll/narrow-modifiers.mjs';
import { resolveReachedRankBreaks } from '../../utils/skill/rank-breaks.mjs';
import { buildRollContext, extendContext, resolveRollToggles, userTargets } from '../../utils/roll/roll-context.mjs';
import { isGearOnlySkillOffline } from '../../utils/skill/skill-stand-in.mjs';
import { isAuraItem, isAttackSkill, isHealingItem, isInterruptItem, isPassiveSkill, offersAreaTemplate } from '../../utils/tag/tag-mechanics.mjs';
import { extractD20Result, isCriticalHitFace } from '../session/roll-outcomes.mjs';
import { collectNaturalRange, naturalRangeTag } from '../../utils/roll/natural-range.mjs';
import { newRollId, standingStampFor, requestedStampFor, noteStandingStamp } from '../../utils/roll/check-difficulty.mjs';
import { getCurrentFloor } from './actor-environment.mjs';
import { gateItemCooldown, gateGrantedCooldown } from './cooldown-gate.mjs';
import { gateRetryAfterMajorFail } from './retry-gate.mjs';
import { gateFastPaceConcealment } from './travel-gates.mjs';
import { getSceneEpoch } from './dungeon-time.mjs';
import { spendActivationUses } from './buff-activation.mjs';
import { gateActionBlock, actionBlockApplies, ACTION_BLOCK_CLEAR } from './action-block.mjs';
import { gateZeroZone, zeroZoneApplies, ZERO_ZONE_CLEAR } from './zero-zone-gate.mjs';
import { assistText } from '../../chat/render/check-assists.mjs';
import { pendingHelpersFor, settleHelperRuleBreaks, rollHelpDice, pledgeHelp } from './help-check.mjs';
import { postRollWithExtras } from '../../utils/roll/extra-rolls.mjs';
import { callPlay, postSheetAssistRoll, warnInvalidAssistOnce, pendingCalledPlaysFor, rollCalledPlays, consumeCalledPlays } from './call-play.mjs';
import {
  skillAuraActivationCardHtml, passiveSkillCardHtml, untrainedSkillFlavor, skillCheckFlavor, skillDamageButtonHtml,
  skillHealBlockHtml, skillRangeLineHtml
} from './skill-roll-card.mjs';
import { cardMessageOptions } from '../../utils/card/chat-mode.mjs';
import { escapeAttr, trustedHtml } from '../../utils/escape-attr.mjs';
import {
  auraDismissedMessage, auraActiveBlockHtml, tempBarsLineHtml, grantItemTempBars, areaTemplateButtonHtml, areaBonusLinesHtml, rollHealing, healBonusSlots, isSingleTargetHeal, cleanseListFor,
  buffApplyBlocks
} from './use-card-parts.mjs';
import { readAttackFacts } from '../../utils/attack/attack-facts.mjs';
import { attackTargetEntries, standingFoeEffectFor } from './attack-targets.mjs';
import { getContestData, contestBlockHtml } from './contest-blocks.mjs';
import { rollsStatOnly } from '../../data/rules/check-types.mjs';
import { awardAmazingForCheckCard } from './actor-popularity.mjs';
import { getRollAdvantageState } from './combat-rolls.mjs';
import { getSkillDamageData } from './combat-skill-damage.mjs';
import { applyHoT } from './actor-conditions.mjs';
import { withFlags } from '../../utils/flags.mjs';
import { actingRank } from '../../utils/skill/rank-source.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { reactionCheckLines } from '../../utils/reactions/reactions.mjs';
import { settleReactionLines } from './reaction-check.mjs';
import { areaSystemAt } from '../../utils/area/area-geometry.mjs';
import { hotRoundsOf } from '../../utils/time/hot-rounds.mjs';

/**
 * An active aura skill rolled again is dismissed: deactivate it and post the dismissed card.
 * @param {Actor} actor
 * @param {Item} skill
 * @returns {Promise<ChatMessage>}
 */
export async function dismissSkillAura(actor, skill) {
  await actor.deactivateAura(skill);
  return ChatMessage.create(auraDismissedMessage(actor, skill, {
    cardClass: 'cog-skill-card', subtitle: 'Skill Aura Deactivated', flags: { isSkillRoll: true }
  }), cardMessageOptions(actor));
}

/** What `gateSkillUse` reports for a use that makes no check, so no retry was asked. */
const RETRY_GATE_NONE = Object.freeze({ proceed: true, ruleBreak: false, flags: Object.freeze({}) });

/**
 * What a use of the skill makes, by the tests `earlySkillMessage` ends on: an `aura` activation card, a `passive` card, an
 * `assist` roll (a skill with a valid assist formula), else a `check`.
 * @param {Item} skill
 * @returns {'aura'|'passive'|'assist'|'check'}
 */
function skillUseKind(skill) {
  const sys = skill.system || {};
  if (isAuraItem(skill) && (!sys.isAttack && !sys.hasDamage && !sys.baseDamage?.dice)) return 'aura';
  if (isPassiveSkill(skill)) return 'passive';
  const assist = getAssistSpec(skill);
  return assist.formula && assist.valid ? 'assist' : 'check';
}

/**
 * The three gates, in order: an unusable animal skill, the range, the cooldown (each a Rule Break the roller may
 * decline). The cooldown timer starts here, hit or miss (3.12c).
 * @param {Actor} actor
 * @param {Item} skill
 * @param {object} options
 * @returns {Promise<null | { unusableGate: object, rangeGate: object, rangeFlags: object, retryGate: object, travelGate: object, cooldownGate: object, zeroZoneGate: object, actionBlockGate: object }>}
 *   null when the roller declined a gate
 */
export async function gateSkillUse(actor, skill, options, { noCheck = false } = {}) {
  // In a zero zone a skill tagged `action.attack` asks, and so does a skill that only worn gear gives (once, whichever
  // applies); every other skill rolls normally.
  // A bearer who cannot take Actions asks first, so a declined gate asks nothing else (a passive skill is not an Action).
  const blockType = isAttackSkill(skill) ? 'attack' : 'check';
  // An interrupt Skill is an Interrupt whatever it rolls: a bearer who cannot take Interrupt Actions is asked too.
  const blockOptions = isInterruptItem(skill) ? { ...options, interrupt: true } : options;
  const actionBlockGate = isPassiveSkill(skill) || !actionBlockApplies(actor, blockType, blockOptions)
    ? ACTION_BLOCK_CLEAR
    : await gateActionBlock(actor, blockType, { options: blockOptions });
  if (!actionBlockGate.proceed) return null;
  const gearOnlyOffline =skill?.isGranted === true && isGearOnlySkillOffline(actor, skill.system?.identifier);
  const zeroZoneGate = (isAttackSkill(skill) || gearOnlyOffline) && zeroZoneApplies(actor, options)
    ? await gateZeroZone(actor, skill, { verb: 'Use', options })
    : ZERO_ZONE_CLEAR;
  if (!zeroZoneGate.proceed) return null;

  // An animal skill the crawler can no longer use: permissive Rule Break, recorded on the card
  const unusableGate = await confirmUnusableSkill(skill, options);
  if (!unusableGate.proceed) return null;

  // Range (3.48-8): a target beyond the skill's range fails unless confirmed as a Rule Break. Asked before anything is
  // spent; every target out of range and declined cancels the use.
  const rangeGate = isPassiveSkill(skill)
    ? { proceed: true, ruleBreak: false, outOfRange: [], flags: {} }
    : await gateAttackRange(actor, skill, attackTargetEntries(actor, options), { options });
  if (!rangeGate.proceed) return null;
  const rangeFlags = { ...(rangeGate.flags.ruleBreak ? { ruleBreak: true } : {}), ...(rangeGate.flags.rangeRuleBreak ? { rangeRuleBreak: true } : {}), ...(rangeGate.flags.outOfRange ? { outOfRange: rangeGate.flags.outOfRange } : {}) };

  // No second try after a Major Fail in the scene (core p. 61): asked before the cooldown starts, so a declined retry
  // spends no use. Only a use that makes a check asks (an aura activation, a passive or an assist skill rolls none).
  const retryGate = !noCheck && skillUseKind(skill) === 'check' ? await gateRetryAfterMajorFail(actor, skill, options) : RETRY_GATE_NONE;
  if (!retryGate.proceed) return null;

  // Fast travel pace shuts out Hide in Shadows and Stealth (core p. 71): asked before the cooldown starts, so a declined roll spends nothing.
  const travelGate = !noCheck && skillUseKind(skill) === 'check' ? await gateFastPaceConcealment(actor, skill, options) : RETRY_GATE_NONE;
  if (!travelGate.proceed) return null;

  // The skill's own cooldown: on cooldown asks for a Rule Break; the timer starts now, hit or miss (3.12c).
  // A use a grant row gives (`skill_use`) keeps its record on the carrier, never on the Skill.
  const cooldownGate = skill?.grantSources?.length
    ? await gateGrantedCooldown(actor, skill, { options })
    : await gateItemCooldown(actor, skill, { options });
  if (!cooldownGate.proceed) return null;
  await cooldownGate.commit();
  await spendActivationUses(actor, [skill]);
  return { unusableGate, rangeGate, rangeFlags, retryGate, travelGate, cooldownGate, zeroZoneGate, actionBlockGate };
}

/**
 * The skill's stat and ranks as the sheet shows them: the Modified Rank after boons and items, and the parts.
 * Pure. `statName`/`statMod`/`totalSkill` are the originals; a stat substitution is applied in `prepareSkillCheck`.
 * @param {Actor} actor
 * @param {Item} skill
 * @returns {{ statKey: string, statName: string, statMod: number, modifiedRank: number, baseRank: number, itemBonus: number, boonBonus: number, totalSkill: number }}
 */
export function skillRankParts(actor, skill) {
  const sys = skill.system || {};
  const statKey = sys.stat || 'str';
  const statName = statKey.toUpperCase();
  const statMod = actor.system.abilities?.[statKey]?.mod ?? 0;

  // Use calculated modified rank after boons and items
  const modifiedRank = Number(
    skill.modifiedRank ??
    sys.modifiedRank ??
    skill.effectiveRank ??
    sys.rank
  ) || 0;

  const baseRank = Number(sys.rank) || 0;
  const itemBonus = Number(skill.itemBonus ?? sys.itemBonus) || 0;
  const boonBonus = Number(skill.boonBonus ?? sys.boonBonus) || 0;
  return { statKey, statName, statMod, modifiedRank, baseRank, itemBonus, boonBonus, totalSkill: modifiedRank + statMod };
}

/**
 * The uses that end before a check is rolled: an aura skill without attack or damage (its activation card), a passive
 * skill (its info card), an assist skill (Call a Play on the turn, the sheet assist roll otherwise).
 * @param {Actor} actor
 * @param {Item} skill
 * @param {object} options
 * @param {{ auraData: object|null, rank: object, gates: object }} state `rank` is `skillRankParts`, `gates` is `gateSkillUse`
 * @returns {Promise<{ message: ChatMessage|null } | null>} the wrapper when the use ends here (its message may be null), else null
 */
export async function earlySkillMessage(actor, skill, options, { auraData, rank, gates }) {
  const kind = skillUseKind(skill);
  // If this is an aura skill without attack action/damage, present activation card directly
  if (kind === 'aura') {
    const buffs = await buffApplyBlocks(actor, skill, { rank: actingRank(skill) });
    const message = await ChatMessage.create(withFlags({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: skillAuraActivationCardHtml(actor, skill, auraData, await cardSummary(skill, CARD_PROFILES.auraSkill, { actor })) + buffs.html
    }, {
      isSkillRoll: true,
      isAuraActive: true,
      ...gates.cooldownGate.flags,
      auraItem: skill.id || skill._id,
      ...buffs.flags
    }), cardMessageOptions(actor));
    return { message };
  }

  // Passive skill handling
  if (kind === 'passive') {
    const buffs = await buffApplyBlocks(actor, skill, { rank: actingRank(skill) });
    const card = {
      speaker: ChatMessage.getSpeaker({ actor }),
      content: passiveSkillCardHtml(actor, skill, rank, await cardSummary(skill, CARD_PROFILES.passiveSkill, { actor })) + buffs.html
    };
    const message = await ChatMessage.create(buffs.flags.itemBuffs ? withFlags(card, buffs.flags) : card, cardMessageOptions(actor));
    return { message };
  }

  // An assist skill (Intervene, Call a Play, a homebrew Rally) is data: `system.assist` plus a trigger tag (E7.9 §4.4).
  // A formula that is not a roll formula warns once and makes a normal check; nothing is read from names or text.
  const assistSpec = getAssistSpec(skill);
  if (assistSpec.formula) {
    if (!assistSpec.valid) {
      warnInvalidAssistOnce(skill);
    } else if (assistSpec.moment === 'turn') {
      return { message: (await callPlay(actor, skill, options))?.message ?? null };
    } else if (assistSpec.moment === 'before_check') {
      return { message: await pledgeHelp(actor, skill, options) };
    } else {
      return { message: await postSheetAssistRoll(actor, skill, assistSpec, options) };
    }
  }
  return null;
}

/**
 * Everything a check needs before its dice: targets, the roll dialog's answers, the camera, the stat substitution,
 * the advantage state and the check modifiers.
 * @param {Actor} actor
 * @param {Item} skill
 * @param {object} options
 * @param {{ rank: object, rangeGate: object }} state `rank` is `skillRankParts` (not mutated), `rangeGate` from `gateSkillUse`
 * @returns {Promise<object>} the check: `isUntrained`, `isAttackSkill`, `statOnly` (rolled as a Stat Check), `targetActors`, `calledEntries`, `calledPlayIds`,
 *   `floorRuleBreak`, `camera`, `statName`/`statMod`/`totalSkill` (after a substitution), `advState`, `rollContext`,
 *   `checkMods`, `targetRows`, `checkExtraDice`, `resolvedBreaks`
 */
export async function prepareSkillCheck(actor, skill, options, { rank, rangeGate }) {
  const { statKey, modifiedRank } = rank;
  let { statName, statMod, totalSkill } = rank;
  // A Stat Check skips the Skill step (core p. 59): the Stat Mod alone, never untrained. The Rank is still read by rank breaks and rows.
  const statOnly = rollsStatOnly(skill);
  if (statOnly) totalSkill = statMod;
  const isUntrained = !statOnly && modifiedRank <= 0;
  // Q-B2: check rows apply to every roll of the skill; attackModifiers rows add to attack skills only
  const sys = skill.system || {};
  const isAttackSkill = Boolean(sys.isAttack || sys.actionType === 'attack');
  // Context tags: the skill's own tags, `check.skill`, `stat.<stat>` and any ticked `situation.*` toggle
  // A check made to drive, brake, board or ram a vehicle (3.44d): `check.vehicle` and `vehicle.check.<kind>` on the context,
  // the vehicle's gear and buffs as extra row sources, and the Advantage an Amazing Success last time owes the driver.
  const vehicleRef = sanitizeVehicleRef(options.vehicle);
  const vehicleSetup = vehicleRef ? vehicleCheckSetup(actor, vehicleRef) : null;
  const vehicle = vehicleRef ? { ...vehicleRef, skill: vehicleRef.skill || String(sys.identifier ?? ''), advantage: Boolean(vehicleSetup?.advantage) } : null;
  // A check made for a patron, an audition or a gig (pp. 315-316): the ref names the Skill and the acting Rank rolled.
  const patronRef = sanitizePatronCheckRef(options.patron);
  const patron = patronRef ? { ...patronRef, skill: String(sys.identifier ?? ''), rank: Math.max(0, Math.trunc(Number(modifiedRank) || 0)) } : null;
  // A check made to tame, guide or ride a pet (9.7e): its context carries `pet.check.<kind>`, and the ref names the Difficulty.
  const pet = sanitizePetCheckRef(options.pet);
  const checkKeys = vehicleCheckKeys(statOnly ? 'stat' : (isAttackSkill ? ['skill', 'attack'] : (options.resist === true ? ['skill', 'resist'] : 'skill')), vehicleRef);
  // The roller's targets: the first is the check's subject, and the rest get a per-target total (E3.5c).
  // A target the skill cannot reach is not part of the check (3.48-8).
  const targetActors = attackTargetEntries(actor, options)
    .filter(e => !findOutOfRange(rangeGate.outOfRange, { uuid: e.actor?.uuid ?? null, actorId: e.actor?.id ?? null, tokenId: e.token?.id ?? e.token?.document?.id ?? null }))
    .map(e => e.actor);
  // A check made for a leg of a race or chase (3.45): its context carries `contest.race` / `contest.chase`.
  const contest = sanitizeContestRef(options.contest);
  // A crafting check (3.15): its context carries `check.crafting`, the step's mode, the table type and the output's tags.
  const craft = sanitizeCraftRef(options.craft);
  // A check made as a member of a party check card (pp. 59-60): its context carries `check.party` (no Help, no standing Difficulty).
  const party = sanitizePartyCheckRef(options.partyCheck);
  const sourced = withVehicleSources(buildRollContext({
    actor, phase: isAttackSkill ? 'toHit' : 'check', item: skill, check: checkKeys, stat: statKey, other: targetActors[0],
    tags: [...(contest ? [contest.tag] : []), ...craftContextTags(craft), ...(vehicleSetup?.tags ?? []), ...(pet ? [`${PET_TAGS.checkPrefix}${pet.kind}`] : []), ...(party ? [CHECK_TAGS.party] : [])]
  }), vehicleSetup);
  // A crafting check also reads the check rows of the space upgrades the step uses (a studio's bonus), passed as `craftSources`
  const craftSources = craft && Array.isArray(options.craftSources) ? options.craftSources : [];
  const baseContext = craftSources.length ? { ...sourced, extraSources: [...(sourced.extraSources ?? []), ...craftSources] } : sourced;
  // A Called Play waiting for this roll is a pre-ticked line in the same dialog (E7.9 D6.3).
  const calledEntries = pendingCalledPlaysFor(actor, baseContext);
  // Help (core p. 64): a Skill Check outside combat lists the party members who can help; each ticked one adds a die after the d20.
  const helpLines = !party ? pendingHelpersFor(actor, baseContext, { skillIdentifier: sys.identifier, skillName: skill.name, skillTags: sys.tags }) : [];
  // An attack Skill reads the same facts a weapon attack does, so Roll Situations can pre-tick what is detected or set by the GM
  // 10.28e: a social Skill Check shows the observer's reactions as pre-ticked lines. An opposed foe is the observer, else the first target.
  const reactionLines = !isAttackSkill
    ? reactionCheckLines(actor, resolveActorByUuid(options.difficulty?.foe?.uuid) ?? targetActors[0] ?? null, baseContext)
    : [];
  const facts = isAttackSkill ? readAttackFacts(actor, skill, baseContext, attackTargetEntries(actor, options), { attackerToken: options.attackerToken }) : null;
  const toggles = await resolveRollToggles(actor, baseContext, options, { isAttack: isAttackSkill, facts, calledPlays: calledEntries, cameras: true, helpers: helpLines, helpTitle: assistText('HelpFieldset'), helpHint: assistText('HelpOneHint'), ...(reactionLines.length ? { reactions: reactionLines } : {}) });
  const { situations, calledPlayIds } = toggles;
  const { keys: helperKeys, ruleBreak: helpRuleBreak } = await settleHelperRuleBreaks(helpLines, toggles.helperKeys, options);
  const { advantages: reactionAdvantages, disadvantages: reactionDisadvantages, ruleBreak: reactionRuleBreak } = await settleReactionLines(reactionLines, toggles.reactionKeys, options);
  const floorRuleBreak = floorRuleBreakCard(toggles);
  const situationContext = extendContext(baseContext, { situations });
  // Playing to the Cameras (E6.10): one extra Disadvantage reason, recorded on the card.
  const camera = cameraParts(actor, toggles.cameras, getCurrentFloor());
  // statSubstitutions rows, `check` scope (Intimidation with Cha Mod): same context as the check rows
  const checkSub = resolveStatSubstitution(actor, 'check', statKey, situationContext, { skip: options.skipSubstitutions });
  if (checkSub.substituted) {
    statName = checkSub.stat.toUpperCase();
    statMod = checkSub.mod;
    totalSkill = statOnly ? statMod : modifiedRank + statMod;
  }
  // Advantage rows read the context before `situation.disadvantaged` exists; flat and dice rows read it after.
  const advState = getRollAdvantageState(actor, {
    rollType: 'skill',
    stat: statKey,
    item: skill,
    isUntrained,
    isAttack: isAttackSkill,
    rollContext: situationContext,
    extraDisadvantages: [...camera.disadvantages, ...reactionDisadvantages, ...(Array.isArray(options.disadvantages) ? options.disadvantages.filter((r) => typeof r === 'string' && r) : [])],
    extraAdvantages: [...(vehicleSetup?.advantage ? [vehicleSetup.advantage] : []), ...reactionAdvantages],
    options
  });
  // Untrained is one Disadvantage reason in the net, so the mode already carries it
  const rollsDisadvantaged = advState.mode === 'disadvantage';
  const rollContext = extendContext(situationContext, { disadvantaged: rollsDisadvantaged });
  const { mods: checkMods, targetRows } = collectCheckToHit(actor, rollContext, {
    keys: isAttackSkill ? ['checkModifiers', 'attackModifiers'] : ['checkModifiers'], targetActors
  });

  const checkExtraDice = checkMods.diceParts.length > 0 ? ` + ${checkMods.diceParts.join(' + ')}` : '';
  const resolvedBreaks = resolveReachedRankBreaks(skill, modifiedRank || 1);
  return {
    isUntrained, isAttackSkill, statOnly, contest, craft, vehicle, patron, pet, party, targetActors, calledEntries, calledPlayIds, floorRuleBreak, camera, helpLines, helperKeys, helpRuleBreak, reactionRuleBreak,
    statName, statMod, totalSkill, advState, rollContext, checkMods, targetRows, checkExtraDice, resolvedBreaks,
    // The Critical Fail / Critical Hit range of the roll, collected once before the d20 and frozen on the card
    naturals: collectNaturalRange(actor, rollContext)
  };
}

/**
 * The check dice (trained, or untrained at any net Advantage state): build the formula, roll, record the roll,
 * award popularity and write the flavor line. An untrained check at net Disadvantage keeps its own flavor line (3.54);
 * every stage after this one is shared with the trained check.
 * @param {Actor} actor
 * @param {Item} skill
 * @param {object} options
 * @param {{ check: object, rank: object }} state
 * @returns {Promise<{ roll: Roll, flavorText: string }>}
 */
export async function rollSkillCheckDice(actor, skill, options, { check, rank }) {
  const { modifiedRank, baseRank, itemBonus, boonBonus } = rank;
  const { isUntrained, statOnly, advState, statName, statMod, totalSkill, checkMods, checkExtraDice, rollContext, contest, craft } = check;
  const breakdown = statOnly ? [] : [`Rank ${modifiedRank}`];
  if (!statOnly && (itemBonus > 0 || boonBonus > 0)) {
    const parts = [`Base ${baseRank}`];
    if (itemBonus > 0) parts.push(`Items +${itemBonus}`);
    if (boonBonus > 0) parts.push(`Boons +${boonBonus}`);
    breakdown[0] += ` [${parts.join(', ')}]`;
  }
  breakdown.push(`${statName} Mod ${statMod >= 0 ? `+${statMod}` : statMod}`);
  if (checkMods.breakdown.length > 0) {
    breakdown.push(...checkMods.breakdown);
  }
  // The Move Rate Modifier of a race or chase leg is a flat line like any other (3.45)
  const moveMod = contest?.moveMod ?? 0;
  const moveText = moveLine(contest);
  if (moveText) breakdown.push(moveText);
  // The table tier of a crafting check is a flat line too (3.15)
  const tierText = craftTierLine(craft);
  if (tierText) breakdown.push(tierText);
  const modLines = [...checkMods.breakdown, ...(moveText ? [moveText] : []), ...(tierText ? [tierText] : [])];

  const checkValue = (isUntrained ? statMod : totalSkill) + checkMods.flatBonus + moveMod + (craft?.tableTier ?? 0);
  const effectiveTotal = checkValue;
  const formula = `${advState.formula} + ${checkValue}${checkExtraDice}`;
  const roll = await new Roll(formula, { rank: isUntrained || statOnly ? 0 : modifiedRank, mod: statMod }).evaluate();
  // The helpers' dice follow the d20 (rollIndex 1, 2, ...); the card and the readers of the check record take them from `check.help`
  check.help = check.helperKeys?.length ? await rollHelpDice(check.helpLines, check.helperKeys, { roller: actor }) : null;

  const rollId = newRollId();
  COGSessionEngine.recordRoll({
    actor,
    roll,
    type: isUntrained ? 'untrained_skill' : 'skill',
    name: skill.name,
    skillIdentifier: skill.system?.identifier,
    isUntrained,
    notes: check.help?.note ?? '',
    rollId,
    // A Check the GM calls for costs no Action (p. 85)
    spendsAction: options.gmRequired !== true
  }).catch(() => {});
  actor.awardPopularityForRoll(roll, { context: rollContext, options, naturals: check.naturals }).catch(() => {});

  const flavorText = isUntrained && advState.mode === 'disadvantage'
    ? untrainedSkillFlavor(actor, skill, { advState, statName, untMod: effectiveTotal, modDesc: modLines.length > 0 ? ` [${modLines.join(', ')}]` : '' })
    : skillCheckFlavor(actor, skill, { advState, statName, breakdown, effectiveTotal, statOnly });
  return { roll, flavorText: flavorText + naturalRangeTag(check.naturals), rollId };
}

/** Whether using this Skill applies no heal-over-time buff because the Skill keeps its own buff applied while held. */
function keepsBuffOnUse(skill) {
  return Array.isArray(skill.system?.persistentBuffs) && skill.system.persistentBuffs.length > 0;
}

/**
 * The effect half of a healing skill: work out the bars and the debuffs, and (on a self target) heal and cleanse.
 * @param {Actor} actor
 * @param {Item} skill
 * @param {object} options
 * @param {object} resolvedBreaks `resolveReachedRankBreaks(skill, rank)`
 * The formula is rolled once at use (`rollHealing`) and shown, but the slots heal on the card's Apply button, graded by the
 * check's degree (restore.mjs). Nothing heals at roll time and no cure is applied: the cures stay buttons. A heal over time
 * still starts on a self target. `perDegree` and `checkGated` ride on the record for the button.
 * @param {number} [rank] the Rank the skill is used at (a `rank` term of the formula is the Rank damage die)
 * @returns {Promise<null | { barsToHeal: number, hpPerBar: number, debuffsToCleanse: string[], isSelfTarget: boolean,
 *   isHoT: boolean, hotRounds: number, actualHealed: number, cleansedDebuffs: string[], full: boolean, readable: boolean,
 *   formulaText: string, roll: Roll|null, perDegree: number, checkGated: boolean }>} null for a skill that does not heal
 */
async function applySkillHealing(actor, skill, options, resolvedBreaks, rank = 0, { noCheck = false } = {}) {
  if (!isHealingItem(skill)) return null;
  const sys = skill.system || {};
  const hpPerBar = getHpPerBar(actor);
  const isSelfTarget = sys.healing?.targetFilter === 'self' || options.target === 'self';
  const singleTarget = isSingleTargetHeal(skill, { isSelfTarget, targetCount: userTargets(options).length, targetFilter: sys.healing?.targetFilter });
  const rolled = await rollHealing(actor, skill, { rank, resolvedBreaks });
  const barsToHeal = rolled.readable && !rolled.full ? rolled.bars + healBonusSlots(actor, skill, { singleTarget }) : 0;
  const isHoT = Boolean(sys.healing?.isHoT) && rolled.readable && !rolled.full;
  const hotRounds = hotRoundsOf(sys.healing);
  if (isSelfTarget && isHoT && !keepsBuffOnUse(skill)) await applyHoT(actor, { name: `${skill.name} (HoT)`, healBars: barsToHeal, rounds: hotRounds });
  return {
    barsToHeal, hpPerBar, debuffsToCleanse: cleanseListFor(sys, resolvedBreaks), isSelfTarget, isHoT, hotRounds, actualHealed: 0, cleansedDebuffs: [],
    full: rolled.full, readable: rolled.readable, formulaText: rolled.text, roll: rolled.roll,
    perDegree: Math.max(0, Number(sys.healing?.perDegree) || 0), checkGated: !isHoT && !noCheck
  };
}

/**
 * The card parts of a trained check, in this order: damage button, aura block, healing (applied here), temp bars
 * (granted here), area button, range line.
 * @param {Actor} actor
 * @param {Item} skill
 * @param {object} options
 * @param {{ check: object, rank: object, auraData: object|null, roll: Roll }} state
 * @returns {Promise<{ dmgBtnHtml: string, hasDmg: boolean, auraHtml: string, healHtml: string, tempBarsHtml: string, aoeBtnHtml: string, rangeHtml: string, buffHtml: string, buffFlags: object }>}
 */
export async function skillUseParts(actor, skill, options, { check, rank, auraData, roll }) {
  const sys = skill.system || {};
  const isAura = isAuraItem(skill);
  const auraOnly = castsAuraOnly(skill);
  const { isAttackSkill, rollContext, resolvedBreaks } = check;
  // A use that makes no check has no roll: no crit, and its damage button does not wait on a Success.
  const noCheck = check.noCheck === true;

  const dmgData = getSkillDamageData(actor, skill);
  const hasDmg = dmgData.hasDamage;
  let dmgBtnHtml = '';
  if (hasDmg) {
    // A natural 20 on a skill check marks the damage roll as a crit; the context rides on the button.
    const cardContext = extendContext(rollContext, { isCrit: !noCheck && isCriticalHitFace(extractD20Result(roll), check.naturals) });
    dmgBtnHtml = skillDamageButtonHtml(actor, skill, { dmgData, parts: actor.getAttackDamageParts(skill), cardContext, onSuccess: !isAttackSkill && !noCheck, noCheck });
  }

  const auraHtml = auraData ? auraActiveBlockHtml(actor, skill, auraData, { itemIdAttr: true }) : '';

  let healHtml = '';
  const heal = await applySkillHealing(actor, skill, options, resolvedBreaks, rank.modifiedRank, { noCheck });
  if (heal) healHtml = skillHealBlockHtml(actor, skill, heal);

  let tempBarsHtml = '';
  if (Boolean(sys.tempBars?.hasTempBars) && !isAura) {
    tempBarsHtml = tempBarsLineHtml(await grantItemTempBars(actor, skill, resolvedBreaks));
  }

  // Only offer "Place Area of Effect" template button if the skill actually has an area of effect
  const skillTags = skill.allTags || getItemAllTags(skill);
  let aoeBtnHtml = '';
  if (!auraOnly && offersAreaTemplate(areaSystemAt(skill, rank.modifiedRank || 1), skillTags)) {
    aoeBtnHtml = areaTemplateButtonHtml(actor, skill, {
      rank: rank.modifiedRank || 1,
      idKind: 'skill',
      wrapperStyle: 'margin-top: 6px;'
    });
  } else if (!auraOnly) {
    aoeBtnHtml = areaBonusLinesHtml(actor, skill);
  }

  // Range with reached rank-break bonuses, for skills that carry a numeric range
  const rangeHtml = skillRangeLineHtml(itemBaseReachFeet(skill) + (resolvedBreaks.rangeBonus || 0), resolvedBreaks.rangeBonus, isTouchDelivery(skill));
  // The buffs this skill applies; an untrained check (Rank 0) has no rows in force
  const buffs = await buffApplyBlocks(actor, skill, { rank: actingRank(skill) });
  return { dmgBtnHtml, hasDmg, auraHtml, healHtml, healRolls: heal?.roll ? [heal.roll] : [], tempBarsHtml, aoeBtnHtml, rangeHtml, buffHtml: buffs.html, buffFlags: buffs.flags };
}

/**
 * The card's block between the per-target lines and the contest block: the range line, the out-of-range line, then the damage
 * button, the area button, the aura, heal and temp-bar blocks and the buff blocks. Plain parameters so each call site's value is checked.
 * @param {string} rangeHtml
 * @param {object[]} outOfRange the targets beyond the skill's range (`gateAttackRange`)
 * @param {string} dmgBtnHtml
 * @param {string} aoeBtnHtml
 * @param {string} auraHtml
 * @param {string} healHtml
 * @param {string} tempBarsHtml
 * @param {string} buffHtml
 * @param {string} [useNoteHtml] the line a `skill_use` roll adds (`skillUseNoteHtml`)
 * @returns {string}
 */
export function skillCardTailHtml(rangeHtml, outOfRange, dmgBtnHtml, aoeBtnHtml, auraHtml, healHtml, tempBarsHtml, buffHtml, useNoteHtml = '') {
  return `${useNoteHtml}${rangeHtml}${outOfRangeLineHtml(outOfRange)}${dmgBtnHtml || ''}${aoeBtnHtml || ''}${auraHtml || ''}${healHtml || ''}${tempBarsHtml || ''}${buffHtml}`;
}

/**
 * Render the roll, add the contest and per-target blocks, post the card with its flags, then settle the Called Plays
 * and the armed camera.
 * @param {Actor} actor
 * @param {Item} skill
 * @param {object} options
 * @param {{ check: object, gates: object, roll: Roll, hasDmg: boolean, buffFlags: object, healRolls?: Roll[] }} state `hasDmg`, `buffFlags` and `healRolls` from `skillUseParts`
 * @param {string} flavor the card's flavor line with the camera note (escaped HTML, a parameter of its own so every caller's value is checked)
 * @param {string} tailHtml `skillCardTailHtml`, the card's blocks after the per-target lines (a parameter of its own, like `flavor`)
 * @returns {Promise<ChatMessage>}
 */
export async function postSkillCheckMessage(actor, skill, options, { check, gates, roll, hasDmg, buffFlags = {}, rollId = '', healRolls = [] }, flavor, tailHtml) {
  const { floorRuleBreak, rollContext, targetRows, targetActors, calledEntries, calledPlayIds, camera } = check;
  const { unusableGate, rangeFlags, cooldownGate } = gates;
  const rollHtml = typeof roll.render === 'function' ? trustedHtml(await roll.render()) : '';
  const contestData = getContestData(actor, skill, options);
  // The helpers' dice count in what the card grades and what a contest reads (the d20 total alone stays the ledger's)
  const helpTotal = check.help?.total ?? 0;
  const contestHtml = await contestBlockHtml(actor, skill, contestData, roll.total + helpTotal, targetActors);
  const perTarget = await rollCheckTargets(roll, targetRows, rollContext, targetActors);
  // A crafting check is graded against its Difficulty with Table 47's tiers (3.15)
  const rerollStamp = checkRerollStamp(rollContext, skill);
  const craftResult = check.craft ? craftOutcome({ total: roll.total + helpTotal, d20: extractD20Result(roll), dc: check.craft.dc, naturals: check.naturals }) : null;
  const craftHtml = craftResult ? `<p class="cog-craft-difficulty">${escapeAttr(craftDifficultyLine(check.craft, craftResult))}</p>` : '';
  const cardHtml = `${rollHtml || ''}${craftHtml}${floorRuleBreakCard({ floorRuleBreak: floorRuleBreak.flags.ruleBreak === true }).html}${perTarget.html}${tailHtml}${contestHtml || ''}`;
  const content = cardHtml.trim() ? cardHtml : undefined;

  // A plain check card with no Difficulty of its own takes the standing one, when the GM put it up.
  const floor = getCurrentFloor();
  const ownDc = Boolean(check.craft || check.vehicle || check.patron || check.pet || check.contest || check.party);
  // A roll asked to be born with a Difficulty (an after-kill check: Unopposed) takes it before the standing one
  const stamp = (ownDc && !check.party ? null : requestedStampFor(options.difficulty, { floor }))
    ?? standingStampFor({ kind: check.statOnly ? 'stat' : 'skill', rollerType: actor.type, hasOwnDc: ownDc, floor, foeEffect: standingFoeEffectFor(actor) });
  const targetRecords = checkTargetRecords(perTarget.results, targetActors, stamp);
  // Called Plays this roll uses: with no Difficulty on the card they wait for the GM unless the face decides (D14).
  const { assists } = rollCalledPlays({
    entries: calledEntries,
    chosenIds: calledPlayIds,
    unassisted: { total: roll.total, d20: extractD20Result(roll), dc: stamp?.dc ?? null, firstTarget: targetRecords[0] ? { dc: targetRecords[0].dc, bonus: targetRecords[0].bonus } : null, naturals: check.naturals },
    hasDamage: hasDmg
  });
  const message = await postRollWithExtras(roll, [...(check.help?.rolls ?? []), ...healRolls], withFlags({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor,
    content
  }, {
    isSkillRoll: true,
    ...camera.flags,
    skillName: skill.name,
    ...rollTotalPatch(roll.total),
    ...(unusableGate.ruleBreak || check.pet?.ruleBreak || check.vehicle?.ruleBreak || check.helpRuleBreak || check.reactionRuleBreak ? { ruleBreak: true } : {}),
    ...rangeFlags,
    ...cooldownGate.flags,
    ...gates.zeroZoneGate.flags,
    ...gates.actionBlockGate.flags,
    ...gates.retryGate.flags,
    ...gates.travelGate.flags,
    ...floorRuleBreak.flags,
    contest: contestData || null,
    ...(craftResult ? craftGradePatch({ dc: check.craft.dc, tableTier: check.craft.tableTier, outcome: craftResult.outcome, margin: craftResult.margin }) : {}),
    ...perTarget.flags,
    ...rerollStamp.flags,
    ...buffFlags,
    [CHECK_RECORD_FLAG]: buildCheckRecord({
      kind: 'skill',
      itemUuid: rerollStamp.itemUuid,
      scene: getSceneEpoch(),
      skillIdentifier: String(skill.system?.identifier ?? ''),
      roller: actor,
      rollerTokenId: rollerTokenIdOf(actor),
      roll,
      combat: combatRefFor(actor),
      tags: [...rollContext.tags],
      contextTags: [...rollContext.tags],
      targets: targetRecords,
      dc: check.craft ? check.craft.dc : (check.vehicle ? check.vehicle.dc : check.pet ? check.pet.dc : check.patron?.dc ?? stamp?.dc ?? null),
      difficulty: stamp?.difficulty ?? null,
      hasDamage: hasDmg,
      assists: [...assists, ...(check.help?.assists ?? [])],
      rollId,
      stat: String(check.statName ?? '').toLowerCase(),
      floor,
      contest: check.contest,
      party: check.party,
      vehicle: check.vehicle,
      patron: check.patron,
      pet: check.pet,
      obstacle: options.obstacle,
      statOnly: check.statOnly,
      naturals: check.naturals
    })
  }));
  if (stamp?.difficulty?.standing) await noteStandingStamp();
  await consumeCalledPlays(actor, message, assists);
  await consumeArmedCamera(actor);
  // An Amazing Success on a card born with its Difficulty (or a natural 20) pays an `amazing` Popularity row
  awardAmazingForCheckCard(message, actor, rollContext).catch(() => {});
  return message;
}
