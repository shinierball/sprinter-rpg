/**
 * Combat: roll advantage state and attack/damage roll execution.
 */

import { declaresAttacks } from '../../utils/combat/declared-attacks.mjs';
import { COGSessionEngine } from '../session/session-engine.mjs';
import { isAreaAttack } from '../../utils/area/area-attack.mjs';
import { areaFoeChoices, areaRangeTargets } from '../../utils/area/area-targeting.mjs';
import { collectRollAdvantage } from '../../utils/roll/damage-modifiers.mjs';
import { gateDriverHands, foreignItemAttr } from '../../utils/vehicle/vehicle-combat.mjs';
import { gateMountedOnly } from '../../utils/pet/pet-combat.mjs';
import { collectAttackToHit, rollTargetToHitDice } from '../../utils/attack/per-target-to-hit.mjs';
import { floorRuleBreakCard } from '../../utils/floor/floor-rule-break.mjs';
import { buildRollContext, extendContext, resolveRowAdvantage, rollContextDataAttr } from '../../utils/roll/roll-context.mjs';
import { pendingCalledPlaysFor, rollCalledPlays, consumeCalledPlays } from './call-play.mjs';
import { extractD20Result, isCriticalHitFace, isFumbleRoll } from '../session/roll-outcomes.mjs';
import { collectNaturalRange, naturalRangeTag } from '../../utils/roll/natural-range.mjs';
import { rollAttackDamage } from './combat-damage.mjs';
import { techniqueInPlayTags, isTechniqueApplicable, findDamageEffectSkill, getAiFavorRating } from './actor-techniques.mjs';
import { ENGINE_SITUATIONS } from '../../data/tag-vocabulary.mjs';
import { confirmUnusableSkill } from '../../utils/skill/animal-skills.mjs';
import { gateAttackHealth } from '../../utils/attack/health-gate.mjs';
import { confirmFellowWorshipperAttack } from './worship-obligations.mjs';
import { gateItemCooldown } from './cooldown-gate.mjs';
import { retryReasonFor } from './retry-gate.mjs';
import { getSceneEpoch } from './dungeon-time.mjs';
import { gateActionBlock, actionBlockApplies, ACTION_BLOCK_CLEAR } from './action-block.mjs';
import { gateZeroZone, zeroZoneApplies, ZERO_ZONE_CLEAR } from './zero-zone-gate.mjs';
import { isAttackSkill, offersAreaTemplate } from '../../utils/tag/tag-mechanics.mjs';
import { areaSystemAt } from '../../utils/area/area-geometry.mjs';
import { getItemAllTags } from '../active-tags.mjs';
import { auraRank } from './aura-effects.mjs';
import { gateAttackRange, allOutOfRange, inRangeRows } from '../../utils/attack/attack-range.mjs';
import { isOneHandedPenalty as hasOneHandedPenalty, isNaturalWeapon } from '../../utils/gear/wielding.mjs';
import { newRollId } from '../../utils/roll/check-difficulty.mjs';
import { getCurrentFloor } from './actor-environment.mjs';
import { cameraParts, cameraDisadvantages, resolveCameraChoice, consumeArmedCamera } from '../../utils/roll/cameras.mjs';
import { isAmazingOutcome, attackMarkDegree } from '../../utils/roll/amazing-success.mjs';
import { buildCheckRecord, combatRefFor, rollerTokenIdOf, CHECK_RECORD_FLAG } from '../../utils/roll/check-assists.mjs';
import { checkRerollStamp } from './check-reroll-stamp.mjs';
import { formatDamageFormula } from '../../utils/damage/damage-parts.mjs';
import { attackToHitStat } from '../../utils/attack/to-hit-display.mjs';
import { hasOnHitDebuff } from '../../utils/attack/on-hit.mjs';
import { mobDeclarationBannerHtml, mobDeclarationControlsHtml, mobDeclarationFlags, mobAdvantageFlag } from './mob-declaration-card.mjs';
import { activeCombatFor, declareMobAttack } from '../combat-declarations.mjs';
import {
  buildAttackOptions, resolveAttackChoices, settleChoiceToggles, readChoiceOptions, emptyChoices, ruleBreakReasons, confirmChoiceRuleBreaks,
  choicesToDamageOptions, choicesFlag, replacingVariant, commitPick
} from '../../utils/attack/attack-options.mjs';
import { attackOptionsLineHtml, damageButtonLabel, chipFlagFor } from '../../utils/attack/attack-options-line.mjs';
import { attackText } from '../../utils/attack/attack-text.mjs';
import { mobAttackText } from '../../utils/combat/declared-attacks.mjs';
import { escapeAttr, trustedHtml } from '../../utils/escape-attr.mjs';
import { cardItemNameHtml } from '../../utils/card/item-name.mjs';
import { resolveWeaponSkills } from './weapon-skills.mjs';
import { weaponSystemFor } from '../../utils/skill/weapon-skill-options.mjs';
import { spendActivationUses } from './buff-activation.mjs';
import { readAttackFacts } from '../../utils/attack/attack-facts.mjs';
import { areaTemplateButtonHtml } from './use-card-parts.mjs';
import { attackTargetEntries, getAttackDifficultyState, incomingAdvantageOf, resolveAttackTargets, evadeButtonHtml } from './attack-targets.mjs';
import { getSkillDamageData } from './combat-skill-damage.mjs';
import { renderAttackContestBlock } from './contest-blocks.mjs';
import { withFlags } from '../../utils/flags.mjs';
import { fireUseTriggers } from './event-triggers.mjs';
import { evadeAdvantageReason, evadeAdvantageLine, evadeLineUnticked } from './evade-aftermath.mjs';
import { postRollWithExtras } from '../../utils/roll/extra-rolls.mjs';
import { gateWeaponReload, needsReloadAfter, reloadLineHtml, markReload, magazineOf, magazineEmptiedBy, addMagazineShots } from '../item/weapon-reload.mjs';
import { gateThrownUnit } from '../item/thrown-consumable.mjs';
import { gateAmmunition, ammunitionLineHtml, riderSource, ammunitionUnitsOf } from '../item/ammunition.mjs';
import { scatterRider } from './attack-scatter.mjs';
import { extraAttackRider } from './extra-attack.mjs';
import { isRuleBreak } from '../../utils/rule-break.mjs';
import { recordItemUse } from '../item/item-history-record.mjs';
import { countedFloorOf, foldsFloorIntoBase } from '../../utils/floor/mob-floor.mjs';

/**
 * Evaluate Advantage and Disadvantage state for a given roll.
 * Checks options, untrained status, weapon wield penalties and the typed advantage rows (buffs, debuffs, gear, skills,
 * race and class all grant advantage or disadvantage through `checkModifiers` / `attackModifiers`).
 * Cancels out if both advantage and disadvantage are present.
 *
 * @param {object} context
 * @param {string} context.rollType - 'attack' | 'spell' | 'skill' | 'stat'
 * @param {boolean} [context.isUntrained=false]
 * @param {boolean} [context.isOneHandedPenalty=false]
 * @param {object} [context.options={}] - User roll options (options.advantage, options.disadvantage)
 * @param {object} context.rollContext the roll's RollContext: what `checkModifiers`/`attackModifiers` row
 *   conditions are matched against (`check.skill`, `stat.dex`, ticked `situation.*`, the item's tags, `self.*`, `subject.*`).
 * @param {string[]} [context.extraDisadvantages] further Disadvantage reasons (the camera choice, E6.10)
 * @param {boolean} [context.skipEvadeAdvantage] the attacker took the owed Evade Advantage's line off in the Attack Options window
 * @param {boolean} [context.isAttack] also read `attackModifiers` rows (always true for attack/spell rolls)
 * @returns {{ mode: 'advantage'|'disadvantage'|'cancelled'|'normal', formula: string, label: string|null, reasons: Array<string> }}
 */
export function getRollAdvantageState(actor, context = {}) {
  const rollType = (context.rollType || '').toLowerCase();
  const options = context.options || {};

  const advantages = [];
  const disadvantages = [];

  // 1. Manual Option Overrides
  if (options.advantage === true) {
    advantages.push('Advantage (Manual Selection)');
  }
  if (options.disadvantage === true) {
    disadvantages.push('Disadvantage (Manual Selection)');
  }
  // 1b. Reasons the caller owes the roller Advantage for ("Warned by Max": a detected trap's party, p. 189)
  if (Array.isArray(options.extraAdvantages)) {
    advantages.push(...options.extraAdvantages.filter(r => typeof r === 'string' && r.trim()));
  }

  // 2. Untrained penalty
  if (context.isUntrained === true) {
    disadvantages.push('Untrained Check');
  }

  // 3. One-Handed penalty for two-handed weapons
  if (context.isOneHandedPenalty === true) {
    disadvantages.push('One-Handed Disadvantage');
  }

  // 4. an item's prose `limitations` is never scanned for "disadvantage"; a spell that rolls at
  // disadvantage carries an attackModifiers advantage row instead.

  // 4b. Typed `advantage` rows on `checkModifiers` (every roll) and `attackModifiers` (attacks): race, class,
  // gear, buffs, skills. One reason per matching row.
  {
    const isAttack = context.isAttack === true || rollType === 'attack' || rollType === 'spell';
    const rowAdv = collectRollAdvantage(actor, context.rollContext, { isAttack });
    advantages.push(...rowAdv.advantages);
    disadvantages.push(...rowAdv.disadvantages);
    // What the first target's own rows give whoever attacks it (Held, Take Down).
    if (isAttack) {
      const incoming = incomingAdvantageOf(actor, context.rollContext?.other, context.rollContext);
      advantages.push(...incoming.advantages);
      disadvantages.push(...incoming.disadvantages);
      // An Evade Natural 20 or Amazing Success against this mob (p. 79).
      if (context.skipEvadeAdvantage !== true) {
        const owed = evadeAdvantageReason(actor, context.rollContext?.other ?? null);
        if (owed) advantages.push(owed);
      }
    }
  }

  // 5. Buffs and debuffs (owned, external slots, the condition list, gear persistent effects) grant advantage or
  // disadvantage through their typed `checkModifiers` / `attackModifiers` rows, read in 4b above.

  // 5a. Advantage owed by an earlier result (a vehicle's Amazing Success, 3.44d)
  if (Array.isArray(context.extraAdvantages)) {
    advantages.push(...context.extraAdvantages.filter(r => typeof r === 'string' && r));
  }

  // 5b. Playing to the Cameras (E6.10): the chosen audience adds one Disadvantage reason.
  if (Array.isArray(context.extraDisadvantages)) {
    disadvantages.push(...context.extraDisadvantages.filter(r => typeof r === 'string' && r));
  }

  // 6. Net the reasons (book p. 60): more Advantage -> 2d20kh, more Disadvantage -> 2d20kl, equal -> 1d20.
  return resolveRowAdvantage({ advantages, disadvantages });
}

/**
 * The Place Area button of an area attack's card: the placed Regions carry this card's id, so an
 * Evade on the card can find the area it stands in. '' when the item offers no area.
 * @param {Actor} actor
 * @param {Item} attackItem
 * @returns {string}
 */
function attackPlaceAreaHtml(actor, attackItem) {
  const rank = auraRank(actor, attackItem);
  const tags = attackItem.allTags || getItemAllTags(attackItem);
  if (!offersAreaTemplate(areaSystemAt(attackItem, rank), tags)) return '';
  return areaTemplateButtonHtml(actor, attackItem, { rank, idKind: 'skill', wrapperStyle: 'margin-top: 6px;' });
}

/**
 * Roll Mob Attack Auto-Hit Card.
 * Per the combat rules: Mobs never roll d20 to hit; attacks hit automatically unless interrupted.
 * Fixed Evade DC = effectiveEvadeDC (base + currentFloor).
 * @param {Item} attackItem
 * @param {object} options
 * @param {{ choices: object, model: object, reasons?: string[], ruleBreak?: boolean, cooldownFlags?: object, context?: object }} [picked]
 *   the declared choices (3.22): the Damage Effect rolls from them and the card holds the snapshot Step 3 resolves
 * @param {number} favorBonus
 * @returns {Promise<ChatMessage>}
 */
async function rollMobAttackAutoHit(actor, attackItem, options = {}, picked = null, favorBonus = 0) {
  const choices = picked?.choices ?? readChoiceOptions(options) ?? emptyChoices();
  const reasons = picked?.reasons ?? [];
  const currentFloor = countedFloorOf(actor, typeof getCurrentFloor === 'function' ? getCurrentFloor() : 1);
  // The mob's Difficulty and its net Advantage shift (E6.10): the attack's own context, fixed when the card posts.
  const diff = getAttackDifficultyState(actor, attackItem, currentFloor, { context: picked?.context ?? null, options });
  const evadeDC = diff.dc;
  // An attack marked "hits automatically" gives the target no Evade (10.85b): no Difficulty is shown and no Evade is offered.
  const sure = attackItem.system?.autoHit === true;

  const isArea = isAreaAttack(attackItem, options);
  let effectTag = '';
  if (favorBonus > 0) effectTag += ` [AI Favor rating ${escapeAttr(favorBonus)}]`;

  const roll = await new Roll(`${evadeDC}`).evaluate();

  const { targetResults, targetResultsHtml, interruptPromptsHtml } = resolveAttackTargets(actor, roll, {
    ...options,
    sourceItem: attackItem,
    isArea,
    targetDC: evadeDC,
    isAutoHit: true,
    ...(sure ? { sureHit: true } : {}),
    mobDifficulty: diff,
    attackContext: picked?.context ?? null,
    outOfRange: picked?.outOfRange ?? []
  });
  // Vehicles do not Evade (V9): when every target is a vehicle, the card offers only the driver's Driving Evade (545).
  const onlyVehicles = targetResults.length > 0 && targetResults.every(t => t.actor?.type === 'mount_vehicle');
  const evadeBtnHtml = onlyVehicles || sure ? '' : evadeButtonHtml(actor, roll, currentFloor, { isArea, targetDC: evadeDC, item: attackItem, freeEvade: diff.mode === 'disadvantage' });

  let dmgBtnHtml = '';
  let dmgFormula = '';
  if (attackItem.type === 'skill') {
    const dmgData = getSkillDamageData(actor, attackItem, options);
    if (dmgData.hasDamage) dmgFormula = dmgData.formulaWithStat || dmgData.formula;
  } else if (attackItem.type === 'spell') {
    const dmgData = actor.getSpellDamageData(attackItem);
    if (dmgData.hasDamage) dmgFormula = dmgData.formulaWithStat || dmgData.formula;
  } else {
    const parts = actor.getAttackDamageParts(attackItem, options);
    if (parts.length > 0) {
      dmgFormula = formatDamageFormula(parts);
    }
  }

  const attackChoicesFlag = picked?.model
    ? choicesFlag(choices, picked.model, { ruleBreak: picked.ruleBreak, reasons })
    : { effects: [], maneuvers: [], situations: [...choices.situations], calledPlays: [], markTarget: choices.markTarget, ruleBreak: false, reasons: [] };
  const resolveVariant = replacingVariant(choices, picked?.model);
  // An attack whose only effect is its On Hit riders still gets the button (3.18): its zero-damage card applies them,
  // by hand or at Step 3, through the same apply as damage (Evade gate, undo).
  if (dmgFormula || resolveVariant || hasOnHitDebuff(attackItem.system)) {
    const dmgLabel = damageButtonLabel({ formula: dmgFormula, flag: attackChoicesFlag, resolveVariant });
    let effectBtnTag = '';
    if (favorBonus > 0) effectBtnTag += ` [AI Favor rating ${escapeAttr(favorBonus)}]`;
    // An auto-hit has no d20 (never a crit); the damage roll inherits this context's situations and subject.
    // A Disadvantaged mob attack carries `situation.disadvantaged`, as a crawler's card does, so rows that need it (the size damage) match.
    const autoHitContext = extendContext(picked?.context ?? buildRollContext({
      actor: actor, phase: 'toHit', item: attackItem, check: 'attack', wieldedOneHanded: options.wieldedOneHanded
    }), { disadvantaged: diff.mode === 'disadvantage' });
    dmgBtnHtml = `
      <div style="margin-top: 6px;">
        <button type="button" class="cog-attack-roll-btn roll-attack-dmg-from-card roll-skill-dmg-from-card cog-bg-accent-fill cog-text-on-fill" data-action="crawlerRollItemDamage" data-actor-uuid="${escapeAttr(actor.uuid)}" data-item-id="${escapeAttr(attackItem.id)}" data-skill-id="${escapeAttr(attackItem.id)}" data-item-type="${escapeAttr(attackItem.type || 'attack')}"${rollContextDataAttr(autoHitContext)} style="width: 100%; padding: 4px 8px; font-size: 11px; cursor: pointer; border: 1px solid var(--cog-accent-strong-fill); border-radius: 3px; display: flex; align-items: center; justify-content: center; gap: 6px; font-weight: bold; font-family: var(--font-primary, 'Oswald', sans-serif);">
          <i class="fa-solid fa-burst"></i> ${escapeAttr(dmgLabel)}${effectBtnTag}
        </button>
      </div>
    `;
  }

  const autoHitBannerHtml = mobDeclarationBannerHtml({ variant: 'attack', evadeDC, floor: currentFloor, worldFloor: getCurrentFloor(), foldFloor: foldsFloorIntoBase(actor), isArea, base: diff.base, shift: diff.shift, flat: diff.flat, label: diff.label, compared: targetResults.some(r => r.npcVsNpc), sure });
  const controlsHtml = mobDeclarationControlsHtml({ isArea, targetCount: targetResults.length, inCombat: Boolean(activeCombatFor(actor)) });

  const optionsLineHtml = await attackOptionsLineHtml(attackChoicesFlag);
  const contestHtml = attackItem.type === 'attack' && !allOutOfRange(targetResults) ? await renderAttackContestBlock(actor, attackItem, inRangeRows(targetResults), evadeDC, { shift: diff.shift + diff.flat, label: diff.label }) : '';
  const content = [autoHitBannerHtml, optionsLineHtml, targetResultsHtml, dmgBtnHtml, evadeBtnHtml, attackPlaceAreaHtml(actor, attackItem), contestHtml, interruptPromptsHtml, controlsHtml].filter(Boolean).join('');
  const flavorText = `<strong>${escapeAttr(actor.name)}</strong>: ${cardItemNameHtml(attackItem)} (${sure ? escapeAttr(mobAttackText('COG.MobAttack.SureFlavor')) : `Auto-Hit vs Target Evade DC ${escapeAttr(evadeDC)}`})${effectTag}`;

  COGSessionEngine.recordRoll({
    actor: actor,
    roll,
    type: 'attack',
    name: attackItem.name,
    isUntrained: false
  }).catch(() => {});

  const message = await roll.toMessage(withFlags({
    speaker: ChatMessage.getSpeaker({ actor: actor }),
    flavor: flavorText,
    content
  }, {
    isAttackRoll: true,
    isAutoHit: true,
    ...(sure ? { sureHit: true } : {}),
    attackerId: actor.id,
    attackerType: actor.type,
    attackTotal: evadeDC,
    targetDC: evadeDC,
    effectiveEvadeDC: evadeDC,
    mobAdvantage: mobAdvantageFlag(diff),
    isArea,
    currentFloor,
    ...(picked?.ruleBreak ? { ruleBreak: true } : {}),
    ...(picked?.cooldownFlags ?? {}),
    attackChoices: attackChoicesFlag,
    aiFavorBonus: favorBonus,
    attackItemId: attackItem.id ?? null,
    attackItemUuid: attackItem.uuid ?? null,
    ...mobDeclarationFlags(actor, attackItem, targetResults)
  }));
  // Step 1 of the combat round: in combat the card is a declaration the crawlers answer in Step 2 (3.18).
  await declareMobAttack(actor, message);
  return message;
}

/**
 * Roll Attack: To-Hit and Multi-Typed Damage
 * @param {Item} attackItem
 * @param {'hit'|'damage'} type
 * @param {object} [options={}]
 */
export async function rollAttack(actor, attackItem, type = 'hit', options = {}) {
  const result = await rollAttackRoll(actor, attackItem, type, options);
  if (result && type === 'hit' && attackItem.type === 'gear') {
    await recordItemUse(attackItem, { kind: 'attack', actor, ruleBreak: isRuleBreak(result) });
  }
  return result;
}

async function rollAttackRoll(actor, attackItem, type, options) {
  if (attackItem.type === 'spell') {
    if (type === 'damage') {
      return actor.rollSpellDamage(attackItem, options);
    }
    return actor.rollSpellAttack(attackItem, options);
  }

  // Damage rolls (conditional modifiers, multipliers, card) live in rollAttackDamage.
  if (type !== 'hit') return rollAttackDamage(actor, attackItem, options);

  // An animal skill the crawler can no longer use: permissive Rule Break, recorded on the card
  const unusableGate = await confirmUnusableSkill(attackItem, options);
  if (!unusableGate.proceed) return null;
  const unusableFlag = unusableGate.ruleBreak ? { ruleBreak: true } : {};
  // An attack marked usable only at a share of the Health Bar, used above it, asks a Rule Break (never a block).
  const healthGate = await gateAttackHealth(actor, attackItem, { options });
  if (!healthGate.proceed) return null;

  const worshipGate = await confirmFellowWorshipperAttack(actor, attackTargetEntries(actor, options).map((e) => e.actor), options);
  if (!worshipGate.proceed) return null;

  // A bearer who cannot take Actions asks first, mobs included (a skill that is not an attack is a Check, gated by rollSkill).
  const actionBlockGate = (attackItem.type === 'skill' && !isAttackSkill(attackItem)) || !actionBlockApplies(actor, 'attack', options)
    ? ACTION_BLOCK_CLEAR
    : await gateActionBlock(actor, 'attack', { options });
  if (!actionBlockGate.proceed) return null;
  // In a zero zone a weapon attack, or a skill tagged `action.attack`, asks first; a skill without the tag never does.
  const zeroZoneGate = (attackItem.type === 'skill' && !isAttackSkill(attackItem)) || !zeroZoneApplies(actor, options)
    ? ZERO_ZONE_CLEAR
    : await gateZeroZone(actor, attackItem, { verb: 'Use', options });
  if (!zeroZoneGate.proceed) return null;
  // What the confirmed gates above record on the card, in the order a crawler's card has always spread them.
  const attackGateFlags = { ...unusableFlag, ...zeroZoneGate.flags, ...actionBlockGate.flags, ...worshipGate.flags };
  // A window the previous use spent closes now, before this attack reads its Rank and rows (the count itself waits for the gates below).
  await spendActivationUses(actor, [], { settleOnly: true });

  const isMob = declaresAttacks(actor);
  const sys = attackItem.system || {};
  let toHitStat;
  let rank = 0;
  let hitSkill = null;
  let attackMarkSkills = [];
  let weaponResolve = null;

  if (isMob) {
    // Mobs never roll to hit: the declaration card's context has no skill or stat.
  } else if (attackItem.type === 'skill') {
    toHitStat = (sys.stat || 'str').toLowerCase();
    rank = Number(attackItem.modifiedRank ?? sys.modifiedRank ?? attackItem.effectiveRank ?? sys.rank) || 0;
  } else {
    weaponResolve = resolveWeaponSkills(actor, attackItem);
    const { matchingSkill, skillRank, markSkills } = weaponResolve;
    rank = skillRank;
    hitSkill = matchingSkill;
    attackMarkSkills = markSkills;

    toHitStat = attackToHitStat(attackItem, matchingSkill, weaponSystemFor(attackItem)?.baseDamage);
  }
  let isUntrained = isMob ? false : (rank <= 0);
  const isOneHandedPenalty = isMob ? false : hasOneHandedPenalty(sys, { ...options, handless: isNaturalWeapon(attackItem) });

  // Row context: the attack's tags (item + hit skill), `stat.<stat>` and any ticked `situation.*` toggle
  const contextFor = () => (isMob
    ? buildRollContext({ actor: actor, phase: 'toHit', item: attackItem, check: 'attack', wieldedOneHanded: options.wieldedOneHanded })
    : buildRollContext({
      actor: actor, phase: 'toHit', item: attackItem, skill: hitSkill, check: ['skill', 'attack'], stat: toHitStat,
      wieldedOneHanded: options.wieldedOneHanded
    }));
  let baseContext = contextFor();
  // A Called Play waiting for this roll is a pre-ticked line in the same pop-up (E7.9 D6.3).
  const calledEntries = isMob ? [] : pendingCalledPlaysFor(actor, baseContext);

  // Advantage rows read the context before `situation.disadvantaged` exists; flat and dice rows read it after.
  // `cameraId` is the Playing to the Cameras choice (E6.10); before the pop-up answers, the armed or macro one stands in.
  let evadeUnticked = false;
  const advantageWith = (situations, rollContext = extendContext(baseContext, { situations }), cameraId = resolveCameraChoice(actor, options)) => getRollAdvantageState(actor, {
    rollType: 'attack',
    skipEvadeAdvantage: evadeUnticked,
    stat: toHitStat,
    item: attackItem,
    isUntrained,
    isOneHandedPenalty,
    extraDisadvantages: cameraDisadvantages(cameraId),
    options,
    rollContext,
    tags: [sys.slot].filter(Boolean)
  });

  // One model of what this attack may add; the choices come from a macro, the last pick or the pop-up (3.22, D3).
  const allEntries = attackTargetEntries(actor, options);
  const itemIsArea = isAreaAttack(attackItem, options);
  const areaFoes = areaFoeChoices(actor, attackItem, allEntries, { isArea: itemIsArea, ref: options.areaFoe });
  const facts = readAttackFacts(actor, attackItem, baseContext, allEntries, { attackerToken: options.attackerToken });
  const model = buildAttackOptions(actor, attackItem, baseContext, { mode: 'hit', areaFoes, calledPlays: calledEntries, advantageFor: isMob ? null : (s) => advantageWith(s), options, skillOptions: weaponResolve?.options ?? [], defaultSkill: weaponResolve?.option?.identifier ?? '', facts, extraSituations: [evadeAdvantageLine(actor, baseContext.other)].filter(Boolean) });
  const resolved = await resolveAttackChoices(actor, attackItem, model, options, { context: baseContext });
  if (!resolved) return null; // the pop-up was cancelled: nothing is rolled, written or marked
  // The attacker may pick another of the weapon's Skills (7.51): Rank, Stat, rank breaks, marks and the damage path read that Skill from here on.
  if (weaponResolve && resolved.choices.skill && resolved.choices.skill !== weaponResolve.option?.identifier) {
    weaponResolve = resolveWeaponSkills(actor, attackItem, null, { chosen: resolved.choices.skill });
    rank = weaponResolve.skillRank;
    hitSkill = weaponResolve.matchingSkill;
    attackMarkSkills = weaponResolve.markSkills;
    toHitStat = attackToHitStat(attackItem, hitSkill, weaponSystemFor(attackItem)?.baseDamage);
    isUntrained = rank <= 0;
    baseContext = contextFor();
  }
  // The Skill the card names and the damage roll from it reads (carried on the card, never picked again).
  const usedSkill = weaponResolve?.option?.identifier ?? '';
  const choices = { ...resolved.choices, skill: usedSkill };
  const areaFoe = choices.areaFoe || options.areaFoe || '';
  evadeUnticked = evadeLineUnticked(model, choices, options);

  // Every choice that breaks a rule is listed in one confirmation (never a block, CONTRIBUTING rule 2).
  // The window lists the default Skill's Damage Effects; one the Skill actually used does not allow is a Rule Break reason too (Q1087)
  const reasons = ruleBreakReasons(model, choices, usedSkill ? { offered: actor.getSelectableDamageEffects(attackItem, { chosen: usedSkill }) } : {});
  // No second try after a Major Fail on the Skill in the scene (core p. 61): listed in the same one confirmation. A mob never rolls to hit.
  const retrySkillId = usedSkill || (attackItem.type === 'skill' ? String(attackItem.system?.identifier ?? '') : '');
  const retryReason = isMob ? null : retryReasonFor(actor, retrySkillId, hitSkill?.name || attackItem.name);
  if (retryReason) reasons.push(retryReason);
  const choiceRuleBreak = await confirmChoiceRuleBreaks(reasons, options);
  if (!choiceRuleBreak.proceed) return null;
  const choiceFlags = choiceRuleBreak.ruleBreak ? { ruleBreak: true, ...(retryReason ? { retryRuleBreak: true } : {}) } : {};

  const chosenEffect = choices.effects[0] ?? 'none';
  const effectActive = choices.effects.length > 0;
  const damageOptions = choicesToDamageOptions(choices, actor);
  const extraTechs = [...(Array.isArray(options.techniques) ? options.techniques : []), ...damageOptions.techniques]
    .filter(t => isTechniqueApplicable(actor, t, attackItem, { chosen: usedSkill }));
  const currentOptions = { ...options, areaFoe, damageEffect: chosenEffect, techniques: extraTechs, ...(usedSkill ? { weaponSkill: usedSkill } : {}) };

  // The roll's situations: ticked ones, the maneuvers ticked, the Called Plays used.
  const toggles = await settleChoiceToggles(actor, baseContext, choices, options, { isAttack: true, calledPlays: calledEntries });
  const situations = [...new Set([...toggles.situations, ...choices.maneuvers])];
  const calledPlayIds = toggles.calledPlayIds;
  const floorRuleBreak = floorRuleBreakCard(toggles);
  const situationContext = extendContext(baseContext, { situations });

  // Cooldowns (3.12c): the attack skill's or attack item's own, and each chosen Damage Effect's skill. Cancelling the attack's aborts
  // the attack. An effect on cooldown was already confirmed with the rest of the Rule Breaks, so it never asks twice.
  // The timers start now, hit or miss.
  const attackGate = (attackItem.type === 'skill' || attackItem.type === 'attack') ? await gateItemCooldown(actor, attackItem, { options }) : null;
  if (attackGate && !attackGate.proceed) return null;
  const effectGates = [];
  for (const id of choices.effects) {
    const effectSkill = findDamageEffectSkill(actor, id);
    const gate = effectSkill ? await gateItemCooldown(actor, effectSkill, { options: { ...options, ruleBreak: true } }) : null;
    if (gate?.proceed) effectGates.push(gate);
  }
  // Range (3.48-8): a target beyond the item's range fails unless the attacker confirms a Rule Break. Cancelled before anything is spent.
  const rangeGate = await gateAttackRange(actor, attackItem, areaRangeTargets(actor, attackItem, allEntries, { isArea: itemIsArea, ref: areaFoe }), { options, targetCount: allEntries.length });
  if (!rangeGate.proceed) return null;
  // 3.44e: a two-handed attack by the driver of a one-handed kind asks a Rule Break (never a block).
  const handsGate = isMob ? { proceed: true, flags: {} } : await gateDriverHands(actor, attackItem, { options });
  if (!handsGate.proceed) return null;
  // A mounted-only weapon used by someone neither riding nor aboard a vehicle asks a Rule Break (never a block).
  const mountedGate = isMob ? { proceed: true, flags: {} } : await gateMountedOnly(actor, attackItem, { options });
  if (!mountedGate.proceed) return null;
  // A weapon still waiting for its reload after a Major Fail asks a Rule Break (core pp. 181-182; never a block).
  const reloadGate = isMob ? { proceed: true, flags: {} } : await gateWeaponReload(actor, attackItem, hitSkill, { options });
  if (!reloadGate.proceed) return null;
  // A weapon that takes ammunition asks which stack (several match) or a Rule Break (none left); the unit is spent after the card posts.
  const ammunitionGate = isMob ? { proceed: true, flags: {}, spent: null, rider: null, commit: async () => {} } : await gateAmmunition(actor, attackItem, hitSkill, { options });
  if (!ammunitionGate.proceed) return null;
  // A thrown explosive (a gear weapon tagged consumable) spends itself once the card posts; at none left it asks a Rule Break.
  const thrownGate = isMob ? { proceed: true, flags: {}, commit: async () => {} } : await gateThrownUnit(actor, attackItem, hitSkill, { options });
  if (!thrownGate.proceed) return null;
  await commitPick(actor, attackItem, resolved);
  await attackGate?.commit();
  await spendActivationUses(actor, [attackItem, hitSkill]);
  for (const gate of effectGates) await gate.commit();
  // A passenger who fired a mounted weapon after the Rule Break confirm is recorded on the card.
  const mountedFlags = options.vehicle?.ruleBreak === true ? { ruleBreak: true } : {};
  const cooldownFlags = { ...attackGate?.flags, ...healthGate.flags, ...Object.assign({}, ...effectGates.map(g => g.flags)), ...rangeGate.flags, ...handsGate.flags, ...mountedGate.flags, ...reloadGate.flags, ...ammunitionGate.flags, ...thrownGate.flags, ...mountedFlags, ...(options.extraAttack?.ruleBreak === true ? { ruleBreak: true } : {}) };

  if (isMob) {
    // Mobs earn no AI Favor, make no check and mark nothing, but they respect cooldowns (3.22-8, Q225 (a)).
    // A confirmed unusable skill, zero zone or no-Actions block reaches the mob's card as a crawler's (10.105).
    const mobRuleBreak = Boolean(choiceRuleBreak.ruleBreak || cooldownFlags.ruleBreak || attackGateFlags.ruleBreak);
    return rollMobAttackAutoHit(actor, attackItem, currentOptions, { choices, model, reasons, ruleBreak: mobRuleBreak, cooldownFlags: { ...attackGateFlags, ...cooldownFlags }, context: situationContext, outOfRange: rangeGate.outOfRange }, 0);
  }

  // Mark one skill for advancement: the Damage Effect's skill when the player chose it (the default with an
  // effect), otherwise the attack's skill(s).
  const markedEffect = effectActive ? findDamageEffectSkill(actor, chosenEffect) : null;
  if (markedEffect && choices.markTarget !== 'attack') {
    await actor.markSkillUsed(markedEffect, { reason: 'damage-effect', allowPassive: true });
  } else if (attackItem.type === 'skill') {
    await actor.markSkillUsed(attackItem, { reason: 'attack' });
  } else {
    // A weapon attack is a check made with the matched skill, so a passive weapon-group skill is still marked.
    for (const s of attackMarkSkills) await actor.markSkillUsed(s, { reason: 'attack', allowPassive: true });
  }

  const statMod = actor.system.abilities?.[toHitStat]?.mod ?? 0;

  const activeTechs = extraTechs;
  let effectTag = '';

  const camera = cameraParts(actor, choices.cameras, getCurrentFloor());
  const advState = advantageWith(situations, situationContext, camera.choice);
  const rider = ammunitionGate.rider ? riderSource(ammunitionGate.flags.ammunition) : null;
  const extended = extendContext(situationContext, {
    disadvantaged: advState.mode === 'disadvantage',
    tags: [...techniqueInPlayTags(chosenEffect, activeTechs), ...(effectActive ? [ENGINE_SITUATIONS.damageEffect] : [])]
  });
  // The ammunition spent joins the roll's row sources (riders, 10.17a).
  const rollContext = rider ? { ...extended, extraSources: [...(extended.extraSources ?? []), rider] } : extended;
  // The Critical Fail / Critical Hit range of this attack, collected once before the d20 and frozen on the card
  const naturals = collectNaturalRange(actor, rollContext);

  // AI Favor rating (3.25d): judged against the roll's context, so a targeted Boss counts. A label, never an award.
  const favorBonus = getAiFavorRating(actor, attackItem, { context: rollContext, damageEffect: chosenEffect, skill: hitSkill ?? undefined }).value;
  if (favorBonus > 0) effectTag += ` [AI Favor rating ${escapeAttr(favorBonus)}]`;
  effectTag += naturalRangeTag(naturals);
  // A weapon with several Skills: the card names the one this attack used.
  if ((weaponResolve?.options.length ?? 0) > 1 && hitSkill) effectTag += ` [${escapeAttr(attackText('COG.Attack.Skill.Used', { name: hitSkill.name }))}]`;
  if (weaponResolve?.improvised && hitSkill) effectTag += ` [${escapeAttr(attackText('COG.Attack.Improvised.Card', { name: hitSkill.name }))}]`;

  // Q-B2: check rows (every roll of the skill) and attackModifiers rows (attacks only) go into the formula
  const targetEntries = attackTargetEntries(actor, options);
  const { toHit, targetRows } = collectAttackToHit(actor, rollContext, targetEntries.length > 0);
  const total = (isUntrained ? statMod : (rank + statMod)) + toHit.flatBonus;
  const toHitDice = toHit.diceParts.length > 0 ? ` + ${toHit.diceParts.join(' + ')}` : '';
  const formula = `${advState.formula} + ${total}${toHitDice}`;
  const roll = await new Roll(formula, { rank: isUntrained ? 0 : rank, mod: statMod }).evaluate();

  const bonusStr = toHit.breakdown.length > 0 ? ` + ${toHit.breakdown.join(', ')}` : '';
  const rankText = isUntrained ? '' : (rank > 0 ? `Rank ${rank} + ` : '');
  const modText = `${toHitStat.toUpperCase()} Mod ${statMod >= 0 ? `+${statMod}` : statMod}${bonusStr}`;
  const who = `<strong>${escapeAttr(actor.name)}</strong>: ${cardItemNameHtml(attackItem)}`;
  let flavorText;
  if (advState.mode === 'disadvantage') {
    const reason = isOneHandedPenalty ? 'One-Handed Disadvantage' : (isUntrained ? 'Untrained Attack Check with Disadvantage' : (advState.label || 'Disadvantage'));
    flavorText = `${who} (<strong>${escapeAttr(reason)}</strong>: 2d20kl + ${escapeAttr(rankText)}${escapeAttr(modText)} vs Target Evade)${effectTag}`;
  } else if (advState.mode === 'advantage') {
    flavorText = `${who} (<strong>${escapeAttr(advState.label)}</strong>: 2d20kh + ${escapeAttr(rankText)}${escapeAttr(modText)} vs Target Evade)${effectTag}`;
  } else if (advState.mode === 'cancelled') {
    flavorText = `${who} (<strong>${escapeAttr(advState.label)}</strong>: 1d20 + ${escapeAttr(rankText)}${escapeAttr(modText)} vs Target Evade)${effectTag}`;
  } else {
    const rankPart = rank > 0 ? `Rank ${rank} + ` : '';
    flavorText = `${who} (To Hit: 1d20 + ${escapeAttr(rankPart)}${escapeAttr(modText)} vs Target Evade)${effectTag}`;
  }

  // Check for Fumble on Natural 1
  const isFumble = isFumbleRoll(roll, naturals);
  const matchedSkill = attackItem.type === 'skill' ? resolveWeaponSkills(actor, attackItem).matchingSkill : hitSkill;
  const fumbleDebuff = matchedSkill?.system?.fumbleDebuff || weaponSystemFor(attackItem)?.fumbleDebuff || '';
  let fumbleTag = '';
  if (isFumble && fumbleDebuff) {
    fumbleTag = `
      <div class="cog-fumble-warning cog-bg-warning-tint cog-text-warning" style="margin-top: 6px; padding: 4px 6px; border: 1px solid var(--cog-warning); border-radius: 3px; font-size: 11px;">
        <i class="fa-solid fa-triangle-exclamation"></i> <strong>FUMBLE!</strong> Critical Miss inflicts <strong>${escapeAttr(fumbleDebuff)}</strong> on wielder!
      </div>
    `;
  }

  // An untrained attack is tallied under the skill it was made with (its identifier and name), never the weapon's name.
  // With no skill to train (no match) it is logged as a plain attack and offers nothing to train.
  const trainedSkill = attackItem.type === 'skill' ? attackItem : matchedSkill;
  // A Skill this world does not have is a plain attack: there is nothing to train (7.51).
  const inWorld = attackItem.type === 'skill' || weaponResolve?.option?.inWorld !== false;
  const untrainedSkillId = isUntrained && inWorld ? String(trainedSkill?.system?.identifier ?? '').trim() : '';
  const rollId = newRollId();
  COGSessionEngine.recordRoll({
    actor: actor,
    roll,
    type: untrainedSkillId ? 'untrained_attack' : 'attack',
    name: untrainedSkillId ? (trainedSkill.name || untrainedSkillId) : attackItem.name,
    skillIdentifier: untrainedSkillId,
    isUntrained: Boolean(untrainedSkillId),
    rollId
  }).catch(() => {});
  actor.awardPopularityForRoll(roll, { context: rollContext, options: currentOptions, naturals }).catch(() => {});

  let dmgBtnHtml = '';
  let dmgFormula = '';
  if (attackItem.type === 'skill') {
    const dmgData = getSkillDamageData(actor, attackItem, currentOptions);
    if (dmgData.hasDamage) {
      dmgFormula = dmgData.formulaWithStat || dmgData.formula;
    }
  } else if (attackItem.type === 'spell') {
    const dmgData = actor.getSpellDamageData(attackItem);
    if (dmgData.hasDamage) {
      dmgFormula = dmgData.formulaWithStat || dmgData.formula;
    }
  } else {
    const parts = actor.getAttackDamageParts(attackItem, currentOptions);
    if (parts.length > 0) {
      dmgFormula = formatDamageFormula(parts);
    }
  }

  const attackIsArea = isAreaAttack(attackItem, options);
  const { targetResults, targetResultsHtml, currentFloor, interruptPromptsHtml } = resolveAttackTargets(actor, roll, {
    ...options,
    sourceItem: attackItem,
    toHitRows: await rollTargetToHitDice(targetRows, rollContext, targetEntries.map(e => e.actor)),
    toHitContext: rollContext,
    isArea: attackIsArea,
    areaFoe,
    outOfRange: rangeGate.outOfRange,
    naturals
  });
  // An Amazing Success on the first target pays an `amazing` Popularity row, once per roll
  actor.awardPopularityForOutcome(targetResults[0]?.outcomeId, { context: rollContext, options: currentOptions }).catch(() => {});
  // A ticked maneuver marks its carrier Skill once the degree is known; one that waits for an Amazing Success reads it here
  await actor.markTickedManeuvers(model.maneuvers, situations, { outcomeId: attackMarkDegree(targetResults, extractD20Result(roll), naturals) });

  const attackChoicesFlag = choicesFlag(choices, model, { ruleBreak: choiceRuleBreak.ruleBreak, reasons });
  const resolveVariant = replacingVariant(choices, model);
  if (dmgFormula || resolveVariant || hasOnHitDebuff(attackItem.system)) {
    const dmgLabel = damageButtonLabel({ formula: dmgFormula, flag: attackChoicesFlag, resolveVariant });
    let effectBtnTag = '';
    if (favorBonus > 0) effectBtnTag += ` [AI Favor rating ${escapeAttr(favorBonus)}]`;
    // A natural 20 (the kept die) marks the damage roll as a crit; the context rides on the button.
    const cardContext = extendContext(rollContext, { isCrit: isCriticalHitFace(extractD20Result(roll), naturals), isAmazing: isAmazingOutcome(targetResults[0]?.outcomeId) });
    dmgBtnHtml = `
      <div style="margin-top: 6px;">
        <button type="button" class="cog-attack-roll-btn roll-attack-dmg-from-card roll-skill-dmg-from-card cog-bg-accent-fill cog-text-on-fill" data-action="crawlerRollItemDamage" data-actor-uuid="${escapeAttr(actor.uuid)}" data-item-id="${escapeAttr(attackItem.id)}" data-skill-id="${escapeAttr(attackItem.id)}" data-item-type="${escapeAttr(attackItem.type || 'attack')}"${foreignItemAttr(actor, attackItem)}${rollContextDataAttr(cardContext)} style="width: 100%; padding: 4px 8px; font-size: 11px; cursor: pointer; border: 1px solid var(--cog-accent-strong-fill); border-radius: 3px; display: flex; align-items: center; justify-content: center; gap: 6px; font-weight: bold; font-family: var(--font-primary, 'Oswald', sans-serif);">
          <i class="fa-solid fa-burst"></i> ${escapeAttr(dmgLabel)}${effectBtnTag}
        </button>
      </div>
    `;
  }

  const evadeBtnHtml = evadeButtonHtml(actor, roll, currentFloor, { rollContext, isArea: attackIsArea, pvpDC: targetResults.find(tr => tr.pvp)?.targetDC });

  const rollHtml = typeof roll.render === 'function' ? trustedHtml(await roll.render()) : '';
  // The chip follows every Rule Break the card records except the once-per-floor one, which has its own line (a derived value: the stored `attackChoices` is unchanged).
  const chipFlag = chipFlagFor(attackChoicesFlag, Boolean(attackGateFlags.ruleBreak || choiceFlags.ruleBreak || cooldownFlags.ruleBreak || camera.flags.ruleBreak));
  const optionsLineHtml = await attackOptionsLineHtml(chipFlag);
  const contestHtml = attackItem.type === 'attack' && !allOutOfRange(targetResults) ? await renderAttackContestBlock(actor, attackItem, inRangeRows(targetResults), roll.total) : '';
  // The riders of the first target's degree: where a Throw lands, the weapon that needs a reload, the free extra Attack.
  const riderTags = [...rollContext.tags];
  const riderSkill = hitSkill ?? (attackItem.type === 'skill' ? attackItem : null);
  const scatter = await scatterRider({ tags: riderTags, skill: riderSkill, row: targetResults[0] });
  // A magazine (Toolkit p. 46): the shot that fills it leaves the same reload mark as a Major Fail (the card carries the one Reload line).
  const magazineUnits = !isMob && magazineOf(attackItem, hitSkill) > 0 ? ammunitionUnitsOf(attackItem, hitSkill) : 0;
  const needsReload = needsReloadAfter({ tags: riderTags, row: targetResults[0] }) || (magazineUnits > 0 && magazineEmptiedBy(attackItem, hitSkill, magazineUnits));
  const extraAttackHtml = extraAttackRider({ actor, item: attackItem, skill: hitSkill, extraAttack: options.extraAttack });
  const content = [rollHtml, floorRuleBreak.html, optionsLineHtml, fumbleTag, targetResultsHtml, scatter?.html, needsReload ? reloadLineHtml(actor, attackItem) : '', ammunitionGate.spent ? ammunitionLineHtml(ammunitionGate.spent) : '', dmgBtnHtml, evadeBtnHtml, attackPlaceAreaHtml(actor, attackItem), extraAttackHtml, contestHtml, interruptPromptsHtml].filter(Boolean).join('');

  // The Called Plays this roll uses are judged on the unassisted result against the first target (D6.2).
  const { assists } = rollCalledPlays({
    entries: calledEntries,
    chosenIds: calledPlayIds,
    unassisted: { total: roll.total, d20: extractD20Result(roll), firstTarget: targetResults[0] ? { dc: targetResults[0].targetDC, bonus: targetResults[0].toHitBonus ?? 0 } : null, naturals },
    hasDamage: Boolean(dmgFormula)
  });
  const rerollStamp = checkRerollStamp(rollContext, attackItem);
  const message = await postRollWithExtras(roll, scatter?.rolls ?? [], withFlags({
    speaker: ChatMessage.getSpeaker({ actor: actor }),
    flavor: `${flavorText}${camera.noteHtml}`,
    content
  }, {
    isAttackRoll: true,
    ...camera.flags,
    ...(attackIsArea ? { isArea: true } : {}),
    ...attackGateFlags,
    ...choiceFlags,
    ...cooldownFlags,
    ...floorRuleBreak.flags,
    attackerId: actor.id,
    attackerType: actor.type,
    attackTotal: roll.total,
    ...rerollStamp.flags,
    [CHECK_RECORD_FLAG]: buildCheckRecord({
      kind: 'attack',
      itemUuid: rerollStamp.itemUuid,
      scene: getSceneEpoch(),
      skillIdentifier: retrySkillId,
      roller: actor,
      rollerTokenId: rollerTokenIdOf(actor),
      roll,
      combat: combatRefFor(actor),
      tags: [...rollContext.tags],
      targets: targetResults.map(tr => ({ actorId: tr.actorId, actorUuid: tr.actor?.uuid, name: tr.actorName, dc: tr.recordDC !== undefined ? tr.recordDC : tr.targetDC, bonus: tr.recordBonus ?? tr.toHitBonus ?? 0 })),
      hasDamage: Boolean(dmgFormula),
      assists,
      rollId,
      stat: toHitStat,
      floor: currentFloor,
      naturals
    }),
    currentFloor,
    attackChoices: attackChoicesFlag,
    aiFavorBonus: favorBonus,
    attackItemId: attackItem.id ?? null,
    attackItemUuid: attackItem.uuid ?? null,
    targetResults: targetResults.map(tr => ({
      actorId: tr.actorId,
      actorName: tr.actorName,
      targetDC: tr.targetDC,
      isHit: tr.isHit,
      diff: tr.diff,
      toHitBonus: tr.toHitBonus ?? 0,
      outcome: tr.outcome,
      ...(tr.areaFoe ? { areaFoe: true } : {}),
      ...(tr.areaJudged ? { areaJudged: true } : {}),
      ...(tr.pvp ? { pvp: true } : {})
    }))
  }));
  if (needsReload) await markReload(attackItem, message.id);
  if (magazineUnits > 0) await addMagazineShots(attackItem, magazineUnits);
  await ammunitionGate.commit();
  await thrownGate.commit();
  await consumeCalledPlays(actor, message, assists);
  await consumeArmedCamera(actor);
  await fireUseTriggers(actor, attackItem, { context: rollContext, roll, options, naturals });
  return message;
}

/**
 * Roll Skill Damage, producing an interactive Sprinter RPG damage card
 * @param {Item} skillItem
 * @param {object} [options={}]
 * @returns {Promise<ChatMessage>}
 */
export async function rollSkillDamage(actor, skillItem, options = {}) {
  return actor.rollAttack(skillItem, 'damage', options);
}
