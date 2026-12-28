import { attackText } from '../../utils/attack/attack-text.mjs';
import { declaresAttacks } from '../../utils/combat/declared-attacks.mjs';
import { castLinkFor } from '../../utils/attack/spell-cast-link.mjs';
import {
  applySpellConditions, spellSkipsCaster, spellConditionActionsHtml, spellConditionSummary, relayPendingSpellConditions
} from './spell-card-parts.mjs';
import { getItemAllTags } from '../active-tags.mjs';
import { confirmFellowWorshipperAttack } from './worship-obligations.mjs';
import { isAreaAttack } from '../../utils/area/area-attack.mjs';
import { areaFoeChoices, areaRangeTargets } from '../../utils/area/area-targeting.mjs';
import { COGSessionEngine } from '../session/session-engine.mjs';
import { buildCheckRecord, combatRefFor, rollerTokenIdOf, CHECK_RECORD_FLAG } from '../../utils/roll/check-assists.mjs';
import { checkRerollStamp } from './check-reroll-stamp.mjs';
import { newRollId } from '../../utils/roll/check-difficulty.mjs';
import { getCurrentFloor } from './actor-environment.mjs';
import { isAmazingOutcome, attackMarkDegree } from '../../utils/roll/amazing-success.mjs';
import { gateAttackRange, allOutOfRange, inRangeRows, castConfirmedRange, splitConfirmedRange } from '../../utils/attack/attack-range.mjs';
import { rankBreakConditionRounds } from '../../utils/time/durations.mjs';
import { escapeAttr, trustedHtml } from '../../utils/escape-attr.mjs';
import { cardItemNameHtml } from '../../utils/card/item-name.mjs';
import { floorRuleBreakCard } from '../../utils/floor/floor-rule-break.mjs';
import { buildRollContext, extendContext, rollContextDataAttr } from '../../utils/roll/roll-context.mjs';
import { pendingCalledPlaysFor, rollCalledPlays, consumeCalledPlays } from './call-play.mjs';
import { extractD20Result, isCriticalHitFace, isFumbleRoll } from '../session/roll-outcomes.mjs';
import { collectNaturalRange, naturalRangeTag } from '../../utils/roll/natural-range.mjs';
import {
  buildAttackOptions, resolveAttackChoices, ruleBreakReasons, confirmChoiceRuleBreaks, commitPick, settleChoiceToggles, choicesFlag
} from '../../utils/attack/attack-options.mjs';
import { attackOptionsLineHtml, chipFlagFor } from '../../utils/attack/attack-options-line.mjs';
import { gateItemCooldown } from './cooldown-gate.mjs';
import { gateActionBlock, actionBlockApplies, ACTION_BLOCK_CLEAR } from './action-block.mjs';
import { collectAttackToHit, rollTargetToHitDice } from '../../utils/attack/per-target-to-hit.mjs';
import { isAreaTagSet } from '../../utils/tag/tag-mechanics.mjs';
import { hasOnHitDebuff } from '../../utils/attack/on-hit.mjs';
import { mobDeclarationBannerHtml, mobDeclarationControlsHtml, mobDeclarationFlags, mobAdvantageFlag } from './mob-declaration-card.mjs';
import { activeCombatFor, declareMobAttack } from '../combat-declarations.mjs';
import { cameraParts, cameraDisadvantages, resolveCameraChoice, consumeArmedCamera } from '../../utils/roll/cameras.mjs';
import { findDamageEffectSkill, getAiFavorRating } from './actor-techniques.mjs';
import { getItemInflictedConditions } from './inflicted-conditions.mjs';
import { readAttackFacts } from '../../utils/attack/attack-facts.mjs';
import { attackTargetEntries, getAttackDifficultyState, resolveAttackTargets, evadeButtonHtml } from './attack-targets.mjs';
import { getContestData, contestBlockHtml } from './contest-blocks.mjs';
import { getRollAdvantageState } from './combat-rolls.mjs';
import { evadeAdvantageLine, evadeLineUnticked } from './evade-aftermath.mjs';
import { getSpellDamageData } from './actor-spells.mjs';
import { castTakesMark } from '../../utils/skill/advancing-items.mjs';
import { withFlags } from '../../utils/flags.mjs';
import { postRollWithExtras } from '../../utils/roll/extra-rolls.mjs';
import { scatterRider } from './attack-scatter.mjs';
import { castRankOf, castRankDataAttr } from '../../utils/skill/rank-source.mjs';
import { castOptionOf, castOptionDataAttr } from '../../utils/skill/cast-options.mjs';
import { areaSystemAt } from '../../utils/area/area-geometry.mjs';
import { countedFloorOf, foldsFloorIntoBase } from '../../utils/floor/mob-floor.mjs';

/**
 * `gateAttackRange` for the attack roll, skipping the targets the cast card already confirmed. A confirmed
 * target still in the attack carries the Rule Break flags the cast's Yes gave; with nothing confirmed this is `gateAttackRange`.
 */
async function gateRangeAfterCast(actor, spellItem, targets, confirmed, params) {
  const { rest, confirmedHere } = splitConfirmedRange(targets, confirmed);
  const gate = await gateAttackRange(actor, spellItem, rest, params);
  if (!confirmedHere || !gate.proceed) return gate;
  return { ...gate, ruleBreak: true, flags: { ...gate.flags, ruleBreak: true, rangeRuleBreak: true } };
}

/** The attack's options with the cast option its card names resolved (12.19). */
function withResolvedCastOption(spellItem, options) {
  return { ...options, resolvedCastOption: castOptionOf(spellItem, options)?.option ?? null };
}

/**
 * Roll Spell Attack / To-Hit. The attack answers a cast of the spell (3.47): `castLinkFor` finds it, and an attack
 * with no cast is a Rule Break reason joined to the Attack Options reasons in one confirmation. A mob declares
 * instead of rolling. Any number of attacks may answer one cast.
 * @param {COGItem} spellItem
 * @param {object} [options]
 * @param {string} [options.castMessageId] the cast card this attack answers (the card button passes it); else the latest cast in scope
 * @param {boolean} [options.ruleBreak] pre-confirms every Rule Break reason, including "not cast"
 * @param {boolean} [options.interactive] false refuses (returns null) when a Rule Break would need a prompt
 * @param {boolean} [options.skipDialog] shift-click: no Attack Options pop-up, the last pick
 * @param {object} [options.choices] answers the pop-up
 * @returns {Promise<ChatMessage|null>} the hit card (crawler) or declaration card (mob); null when refused or cancelled
 */
export async function rollSpellAttack(actor, spellItem, options = {}) {
  const sys = spellItem.system || {};
  // The cast option this attack answers (12.19, `data-cast-option` of the cast card): resolved once, null with the live flag off
  options = withResolvedCastOption(spellItem, options);
  const optionAttr = castOptionDataAttr({ castOption: options.resolvedCastOption?.id });
  const castLink = castLinkFor(actor, spellItem, options);
  // Targets the cast already confirmed out of range are not asked again
  const confirmedRange = castConfirmedRange(castLink.castMessageId);
  // A bearer who cannot take Actions asks first, before any pop-up or roll.
  const actionBlockGate = actionBlockApplies(actor, 'cast', options) ? await gateActionBlock(actor, 'cast', { options }) : ACTION_BLOCK_CLEAR;
  if (!actionBlockGate.proceed) return null;
  const worshipGate = await confirmFellowWorshipperAttack(actor, attackTargetEntries(actor, options).map((e) => e.actor), options);
  if (!worshipGate.proceed) return null;
  const worshipRuleBreak = worshipGate.ruleBreak;

  if (declaresAttacks(actor)) {
    // Mobs never roll (3.22-11): the same declared choices, cooldown gates and Rule Break prompt as a mob weapon attack.
    const mobContext = buildRollContext({ actor, phase: 'toHit', item: spellItem, check: ['attack', 'spell'], wieldedOneHanded: options.wieldedOneHanded });
    const mobEntries = attackTargetEntries(actor, options);
    const mobIsArea = isAreaAttack(spellItem, options);
    const mobFacts = readAttackFacts(actor, spellItem, mobContext, mobEntries, { attackerToken: options.attackerToken });
    const mobModel = buildAttackOptions(actor, spellItem, mobContext, { mode: 'hit', facts: mobFacts, areaFoes: areaFoeChoices(actor, spellItem, mobEntries, { isArea: mobIsArea, ref: options.areaFoe }) });
    const mobResolved = await resolveAttackChoices(actor, spellItem, mobModel, options, { context: mobContext });
    if (!mobResolved) return null; // the pop-up was cancelled: nothing is rolled or written
    const { choices: mobChoices } = mobResolved;
    const mobReasons = [...castLink.reasons, ...ruleBreakReasons(mobModel, mobChoices)];
    const mobCheck = await confirmChoiceRuleBreaks(mobReasons, options);
    if (!mobCheck.proceed) return null;
    // Range (3.48-8): a target beyond the spell's range fails unless confirmed as a Rule Break.
    const mobAreaFoe = mobChoices.areaFoe || options.areaFoe || '';
    const mobRange = await gateRangeAfterCast(actor, spellItem, areaRangeTargets(actor, spellItem, mobEntries, { isArea: mobIsArea, ref: mobAreaFoe }), confirmedRange, { options, targetCount: mobEntries.length });
    if (!mobRange.proceed) return null;
    const mobToggles = await settleChoiceToggles(actor, mobContext, mobChoices, options, { isAttack: true });
    const mobFloorRuleBreak = floorRuleBreakCard(mobToggles);
    const mobSituations = [...new Set([...mobToggles.situations, ...mobChoices.maneuvers])];
    const mobSituationContext = extendContext(mobContext, { situations: mobSituations });
    // Cooldowns (3.12c): each chosen Damage Effect's skill. The spell's own cooldown lives at the cast; the attack step
    // never gates it, linked or not (3.47a F3). An effect on cooldown was confirmed above.
    const effectGates = [];
    for (const id of mobChoices.effects) {
      const effectSkill = findDamageEffectSkill(actor, id);
      const gate = effectSkill ? await gateItemCooldown(actor, effectSkill, { options: { ...options, ruleBreak: true } }) : null;
      if (gate?.proceed) effectGates.push(gate);
    }
    await commitPick(actor, spellItem, mobResolved);
    for (const gate of effectGates) await gate.commit();
    const mobCooldownFlags = { ...Object.assign({}, ...effectGates.map(g => g.flags)), ...mobRange.flags };
    const mobRuleBreak = Boolean(mobCheck.ruleBreak || actionBlockGate.ruleBreak ||mobCooldownFlags.ruleBreak || mobFloorRuleBreak.flags.ruleBreak || worshipRuleBreak);
    const mobChoicesFlag = choicesFlag(mobChoices, mobModel, { ruleBreak: mobRuleBreak, reasons: mobReasons });
    const mobOptionsLineHtml = await attackOptionsLineHtml(mobChoicesFlag);

    const currentFloor = countedFloorOf(actor, typeof getCurrentFloor === 'function' ? getCurrentFloor() : 1);
    // The spell's own Difficulty (`hitDifficulty` or the mob's Evade) and its net Advantage shift (E6.10).
    const diff = getAttackDifficultyState(actor, spellItem, currentFloor, { context: mobSituationContext, options });
    const evadeDC = diff.dc;

    const isArea = isAreaAttack(spellItem, options);

    const roll = await new Roll(`${evadeDC}`).evaluate();

    const { targetResults, targetResultsHtml, interruptPromptsHtml } = resolveAttackTargets(actor, roll, {
      ...options,
      sourceItem: spellItem,
      isArea,
      areaFoe: mobAreaFoe,
      targetDC: evadeDC,
      isAutoHit: true,
      mobDifficulty: diff,
      attackContext: mobSituationContext,
      outOfRange: mobRange.outOfRange
    });
    const evadeBtnHtml = evadeButtonHtml(actor, roll, currentFloor, { isArea, targetDC: evadeDC, item: spellItem, freeEvade: diff.mode === 'disadvantage' });

    let dmgBtnHtml = '';
    const dmgData = getSpellDamageData(actor, spellItem, options);
    // A spell whose only effect is its On Hit riders still gets the button (3.18): its zero-damage card applies them.
    if (dmgData?.hasDamage || hasOnHitDebuff(sys)) {
      const dmgFormula = dmgData?.hasDamage ? (dmgData.formulaWithStat || dmgData.formula) : '';
      const dmgLabel = dmgFormula ? `Roll Spell Damage (${dmgFormula})` : attackText('COG.AttackOptions.RollHitEffects');
      // An auto-hit has no d20 (never a crit); the damage roll inherits this context's situations and subject.
      const autoHitContext = mobSituationContext;
      dmgBtnHtml = `
        <div style="margin-top: 6px;">
          <button type="button" class="cog-attack-roll-btn roll-spell-dmg-from-card cog-bg-magic-fill cog-text-on-fill" data-action="crawlerRollSpellDamage" data-actor-uuid="${escapeAttr(actor.uuid)}" data-spell-id="${escapeAttr(spellItem.id)}"${castRankDataAttr(options)}${optionAttr}${rollContextDataAttr(autoHitContext)} style="width: 100%; padding: 4px 8px; font-size: 11px; cursor: pointer; border: 1px solid var(--cog-magic-fill); border-radius: 3px; display: flex; align-items: center; justify-content: center; gap: 6px; font-weight: bold; font-family: var(--font-primary, 'Oswald', sans-serif);">
            <i class="fa-solid fa-burst"></i> ${escapeAttr(dmgLabel)}
          </button>
        </div>
      `;
    }

    const autoHitBannerHtml = mobDeclarationBannerHtml({ variant: 'spell', evadeDC, floor: currentFloor, worldFloor: getCurrentFloor(), foldFloor: foldsFloorIntoBase(actor), isArea, base: diff.base, shift: diff.shift, flat: diff.flat, label: diff.label, compared: targetResults.some(r => r.npcVsNpc) });
    const controlsHtml = mobDeclarationControlsHtml({ isArea, targetCount: targetResults.length, inCombat: Boolean(activeCombatFor(actor)) });

    const contestData = getContestData(actor, spellItem, options);
    const contestHtml = contestData && !allOutOfRange(targetResults) ? await contestBlockHtml(actor, spellItem, contestData, evadeDC, inRangeRows(targetResults)) : '';
    const content = [autoHitBannerHtml, mobFloorRuleBreak.html, mobOptionsLineHtml, targetResultsHtml, dmgBtnHtml, evadeBtnHtml, contestHtml, interruptPromptsHtml, controlsHtml].filter(Boolean).join('');
    const flavorText = `<strong>${escapeAttr(actor.name)}</strong>: ${cardItemNameHtml(spellItem)} (Spell Auto-Hit vs Target Evade DC ${escapeAttr(evadeDC)})`;

    COGSessionEngine.recordRoll({
      actor,
      roll,
      type: 'spell',
      name: `${spellItem.name} (Attack)`,
      isUntrained: false
    }).catch(() => {});

    const message = await roll.toMessage(withFlags({
      speaker: ChatMessage.getSpeaker({ actor }),
      flavor: flavorText,
      content
    }, {
      isAttackRoll: true,
      isSpellAttack: true,
      isAutoHit: true,
      ...mobCooldownFlags,
      ...mobFloorRuleBreak.flags,
      ...actionBlockGate.flags,
      ...(mobRuleBreak ? { ruleBreak: true } : {}),
      attackChoices: mobChoicesFlag,
      ...(castLink.castMessageId ? { castMessageId: castLink.castMessageId } : {}),
      attackerId: actor.id,
      attackerType: actor.type,
      attackTotal: evadeDC,
      targetDC: evadeDC,
      effectiveEvadeDC: evadeDC,
      mobAdvantage: mobAdvantageFlag(diff),
      isArea,
      currentFloor,
      contest: contestData || null,
      aiFavorBonus: getAiFavorRating(actor, spellItem).value,
      attackItemId: spellItem.id ?? null,
      attackItemUuid: spellItem.uuid ?? null,
      ...mobDeclarationFlags(actor, spellItem, targetResults)
    }));
    // Step 1 of the combat round: in combat the card is a declaration the crawlers answer in Step 2 (3.18).
    await declareMobAttack(actor, message);
    return message;
  }

  const statKey = (sys.stat || 'int').toLowerCase();
  const statMod = actor.system.abilities?.[statKey]?.mod ?? 0;
  const rank = castRankOf(spellItem, options);
  // Q-B2: check rows and attackModifiers rows both add to a spell attack
  const baseContext = buildRollContext({
    actor, phase: 'toHit', item: spellItem, check: ['skill', 'attack', 'spell'], stat: statKey,
    wieldedOneHanded: options.wieldedOneHanded
  });
  // A Called Play waiting for this roll is a pre-ticked line in the same dialog (E7.9 D6.3).
  const calledEntries = pendingCalledPlaysFor(actor, baseContext);
  // 3.22: the same Attack Options pop-up as a weapon attack (maneuvers such as Aiming, situations, Called Plays).
  // `cameraId` is the Playing to the Cameras choice (E6.10); before the pop-up answers, the armed or macro one stands in.
  let evadeUnticked = false;
  const advantageWith = (picked, cameraId = resolveCameraChoice(actor, options)) => getRollAdvantageState(actor, {
    rollType: 'spell', skipEvadeAdvantage: evadeUnticked, stat: statKey, item: spellItem, options, extraDisadvantages: cameraDisadvantages(cameraId),
    rollContext: extendContext(baseContext, { situations: picked })
  });
  const allEntries = attackTargetEntries(actor, options);
  const spellIsArea = isAreaAttack(spellItem, options);
  const facts = readAttackFacts(actor, spellItem, baseContext, allEntries, { attackerToken: options.attackerToken });
  const model = buildAttackOptions(actor, spellItem, baseContext, { mode: 'hit', areaFoes: areaFoeChoices(actor, spellItem, allEntries, { isArea: spellIsArea, ref: options.areaFoe }), calledPlays: calledEntries, advantageFor: advantageWith, options, facts, extraSituations: [evadeAdvantageLine(actor, baseContext.other)].filter(Boolean) });
  const resolved = await resolveAttackChoices(actor, spellItem, model, options, { context: baseContext });
  if (!resolved) return null; // the pop-up was cancelled: nothing is rolled or written
  const { choices } = resolved;
  evadeUnticked = evadeLineUnticked(model, choices, options);
  const choiceReasons = [...castLink.reasons, ...ruleBreakReasons(model, choices)];
  const choiceRuleBreak = await confirmChoiceRuleBreaks(choiceReasons, options);
  if (!choiceRuleBreak.proceed) return null;
  // Range (3.48-8): a target beyond the spell's range fails unless confirmed as a Rule Break.
  const areaFoe = choices.areaFoe || options.areaFoe || '';
  const rangeGate = await gateRangeAfterCast(actor, spellItem, areaRangeTargets(actor, spellItem, allEntries, { isArea: spellIsArea, ref: areaFoe }), confirmedRange, { options, targetCount: allEntries.length });
  if (!rangeGate.proceed) return null;
  const toggles = await settleChoiceToggles(actor, baseContext, choices, options, { isAttack: true, calledPlays: calledEntries });
  const situations = [...new Set([...toggles.situations, ...choices.maneuvers])];
  const { calledPlayIds } = toggles;
  const floorRuleBreak = floorRuleBreakCard(toggles);
  const situationContext = extendContext(baseContext, { situations });
  // Each chosen Damage Effect's cooldown starts at the attack, hit or miss (3.22 B5). An effect on cooldown was already
  // confirmed with the rest of the Rule Breaks, so it never asks twice. The spell's own cooldown started at the cast.
  const effectGates = [];
  for (const id of choices.effects) {
    const effectSkill = findDamageEffectSkill(actor, id);
    const gate = effectSkill ? await gateItemCooldown(actor, effectSkill, { options: { ...options, ruleBreak: true } }) : null;
    if (gate?.proceed) effectGates.push(gate);
  }
  await commitPick(actor, spellItem, resolved);
  for (const gate of effectGates) await gate.commit();
  const effectCooldownFlags = Object.assign({}, ...effectGates.map(g => g.flags));

  // Advantage rows read the context before `situation.disadvantaged` exists; flat and dice rows read it after.
  const camera = cameraParts(actor, choices.cameras, getCurrentFloor());
  const advState = getRollAdvantageState(actor, {
    rollType: 'spell',
    skipEvadeAdvantage: evadeUnticked,
    stat: statKey,
    item: spellItem,
    options,
    extraDisadvantages: camera.disadvantages,
    rollContext: situationContext
  });
  const rollContext = extendContext(situationContext, { disadvantaged: advState.mode === 'disadvantage' });
  // The Critical Fail / Critical Hit range of this attack, collected once before the d20 and frozen on the card
  const naturals = collectNaturalRange(actor, rollContext);
  const targetEntries = attackTargetEntries(actor, options);
  const { toHit, targetRows } = collectAttackToHit(actor, rollContext, targetEntries.length > 0);
  const total = rank + statMod + toHit.flatBonus;
  const toHitDice = toHit.diceParts.length > 0 ? ` + ${toHit.diceParts.join(' + ')}` : '';

  const toHitBreakStr = toHit.breakdown.length > 0 ? ` + ${escapeAttr(toHit.breakdown.join(', '))}` : '';
  let roll;
  let flavorText;
  if (advState.mode === 'disadvantage') {
    const formula = `2d20kl + ${total}${toHitDice}`;
    roll = await new Roll(formula, { rank, mod: statMod }).evaluate();
    flavorText = `<strong>${escapeAttr(actor.name)}</strong>: ${cardItemNameHtml(spellItem)} (<strong>${escapeAttr(advState.label || 'Disadvantage')}</strong>: 2d20kl + Rank ${rank} + ${escapeAttr(statKey.toUpperCase())} Mod ${escapeAttr(statMod >= 0 ? `+${statMod}` : statMod)}${toHitBreakStr} vs Target Evade)`;
  } else if (advState.mode === 'advantage') {
    const formula = `2d20kh + ${total}${toHitDice}`;
    roll = await new Roll(formula, { rank, mod: statMod }).evaluate();
    flavorText = `<strong>${escapeAttr(actor.name)}</strong>: ${cardItemNameHtml(spellItem)} (<strong>${escapeAttr(advState.label)}</strong>: 2d20kh + Rank ${rank} + ${escapeAttr(statKey.toUpperCase())} Mod ${escapeAttr(statMod >= 0 ? `+${statMod}` : statMod)}${toHitBreakStr} vs Target Evade)`;
  } else if (advState.mode === 'cancelled') {
    const formula = `1d20 + ${total}${toHitDice}`;
    roll = await new Roll(formula, { rank, mod: statMod }).evaluate();
    flavorText = `<strong>${escapeAttr(actor.name)}</strong>: ${cardItemNameHtml(spellItem)} (<strong>${escapeAttr(advState.label)}</strong>: 1d20 + Rank ${rank} + ${escapeAttr(statKey.toUpperCase())} Mod ${escapeAttr(statMod >= 0 ? `+${statMod}` : statMod)}${toHitBreakStr} vs Target Evade)`;
  } else {
    const formula = `1d20 + ${total}${toHitDice}`;
    roll = await new Roll(formula, { rank, mod: statMod }).evaluate();
    flavorText = `<strong>${escapeAttr(actor.name)}</strong>: ${cardItemNameHtml(spellItem)} (Spell Attack / To Hit: 1d20 + Rank ${rank} + ${escapeAttr(statKey.toUpperCase())} Mod ${escapeAttr(statMod >= 0 ? `+${statMod}` : statMod)}${toHitBreakStr} vs Target Evade)`;
  }

  const rollId = newRollId();
  COGSessionEngine.recordRoll({
    actor,
    roll,
    type: 'spell',
    name: `${spellItem.name} (Attack)`,
    isUntrained: false,
    rollId
  }).catch(() => {});
  flavorText += naturalRangeTag(naturals);
  actor.awardPopularityForRoll(roll, { context: rollContext, options, naturals }).catch(() => {});
  // The Attack Check is made, hit or miss: the spell takes the Used mark (an auto-hit rolls nothing and is handled above)
  if (castTakesMark(spellItem, options)) await actor.markSkillUsed(spellItem, { reason: 'spell-attack' });

  const isArea = isAreaAttack(spellItem, options);
  const { targetResults, targetResultsHtml, currentFloor, interruptPromptsHtml } = resolveAttackTargets(actor, roll, {
    ...options,
    sourceItem: spellItem,
    toHitRows: await rollTargetToHitDice(targetRows, rollContext, targetEntries.map(e => e.actor)),
    toHitContext: rollContext,
    naturals,
    isArea,
    areaFoe,
    outOfRange: rangeGate.outOfRange
  });
  // An Amazing Success on the first target pays an `amazing` Popularity row, once per roll
  actor.awardPopularityForOutcome(targetResults[0]?.outcomeId, { context: rollContext, options }).catch(() => {});
  await actor.markTickedManeuvers(model.maneuvers, situations, { outcomeId: attackMarkDegree(targetResults, extractD20Result(roll), naturals) });
  const evadeBtnHtml = evadeButtonHtml(actor, roll, currentFloor, { rollContext, isArea, pvpDC: targetResults.find(tr => tr.pvp)?.targetDC });

  // Check for Fumble on Natural 1
  const isFumble = isFumbleRoll(roll, naturals);
  const fumbleDebuff = sys.fumbleDebuff || '';
  let fumbleTag = '';
  if (isFumble && fumbleDebuff) {
    fumbleTag = `
      <div class="cog-fumble-warning cog-bg-warning-tint cog-text-warning" style="margin-top: 6px; padding: 4px 6px; border: 1px solid var(--cog-warning); border-radius: 3px; font-size: 11px;">
        <i class="fa-solid fa-triangle-exclamation"></i> <strong>FUMBLE!</strong> Spell critical miss inflicts <strong>${escapeAttr(fumbleDebuff)}</strong> on caster!
      </div>
    `;
  }

  // A natural 20 (the kept die) marks the damage roll as a crit; the context rides on the button.
  const cardContext = extendContext(rollContext, { isCrit: isCriticalHitFace(extractD20Result(roll), naturals), isAmazing: isAmazingOutcome(targetResults[0]?.outcomeId) });
  let dmgBtnHtml = '';
  const dmgData = getSpellDamageData(actor, spellItem, options);
  if (dmgData?.hasDamage && !options.resolvedCastOption?.replacesDamage) {
    const dmgFormula = dmgData.formulaWithStat || dmgData.formula;
    dmgBtnHtml = `
      <div style="margin-top: 6px;">
        <button type="button" class="cog-attack-roll-btn roll-spell-dmg-from-card cog-bg-magic-fill cog-text-on-fill" data-action="crawlerRollSpellDamage" data-actor-uuid="${escapeAttr(actor.uuid)}" data-spell-id="${escapeAttr(spellItem.id)}"${castRankDataAttr(options)}${optionAttr}${rollContextDataAttr(cardContext)} style="width: 100%; padding: 4px 8px; font-size: 11px; cursor: pointer; border: 1px solid var(--cog-magic-fill); border-radius: 3px; display: flex; align-items: center; justify-content: center; gap: 6px; font-weight: bold; font-family: var(--font-primary, 'Oswald', sans-serif);">
          <i class="fa-solid fa-burst"></i> Roll Spell Damage (${escapeAttr(dmgFormula)})
        </button>
      </div>
    `;
  }

  // The spell's conditions land on every target the roll hit, damaging or not; a miss applies nothing (Q2 b, 3.47).
  const hitConditionTags = getItemInflictedConditions(actor, spellItem, { isCrit: cardContext.isCrit === true, castOption: options.resolvedCastOption });
  let conditionsApplied = null;
  let conditionActionsHtml = '';
  let conditionTargetUuids = [];
  const pendingConditions = [];
  let appliedActors = [];
  if (hitConditionTags.length > 0) {
    const hitSpellTags = spellItem.allTags || getItemAllTags(spellItem);
    const isBurstOrArea = Boolean(
      areaSystemAt(spellItem).area?.hasArea || sys.delivery === 'burst' ||
      (isAreaTagSet(hitSpellTags) && (Number(sys.area?.radius) > 0 || Number(sys.area?.lineLength) > 0))
    );
    const conditionRounds = rankBreakConditionRounds(spellItem);
    const hitTargets = targetResults.filter(tr => tr.isHit && tr.actor).map(tr => tr.actor);
    conditionTargetUuids = hitTargets.filter(t => !spellSkipsCaster(actor, spellItem, t, isBurstOrArea)).map(t => t.uuid).filter(Boolean);
    appliedActors = await applySpellConditions(actor, spellItem, hitTargets, { conditionTags: hitConditionTags, isBurstOrArea, conditionRounds, pending: pendingConditions });
    conditionActionsHtml = spellConditionActionsHtml(
      actor, spellItem, hitConditionTags, { isBurstOrArea, conditionRounds, appliedTargets: appliedActors },
      await spellConditionSummary(actor, spellItem, hitConditionTags)
    );
    conditionsApplied = { tags: hitConditionTags, targets: appliedActors.map(a => a.id) };
  }

  const rollHtml = typeof roll.render === 'function' ? trustedHtml(await roll.render()) : '';
  const contestData = getContestData(actor, spellItem, options);
  const contestHtml = contestData && !allOutOfRange(targetResults) ? await contestBlockHtml(actor, spellItem, contestData, roll.total, inRangeRows(targetResults)) : '';
  // The pop-up's answers ride on the card: the spell damage that answers it rolls from this snapshot (3.22-11).
  const attackChoicesFlag = choicesFlag(choices, model, { ruleBreak: choiceRuleBreak.ruleBreak, reasons: choiceReasons });
  // The chip follows every Rule Break the card records except the once-per-floor one, which has its own line.
  const cardRuleBreak = Boolean(choiceRuleBreak.ruleBreak || actionBlockGate.ruleBreak || effectCooldownFlags.ruleBreak || rangeGate.ruleBreak || rangeGate.flags?.ruleBreak || worshipRuleBreak);
  const optionsLineHtml = await attackOptionsLineHtml(chipFlagFor(attackChoicesFlag, cardRuleBreak));
  // Where a failed Fireball lands (core pp. 83, 200): the first target's degree, a real 1d8 for the direction.
  const scatter = await scatterRider({ tags: [...rollContext.tags], skill: spellItem, row: targetResults[0] });
  const content = [rollHtml, floorRuleBreak.html, optionsLineHtml, targetResultsHtml, scatter?.html, fumbleTag, dmgBtnHtml, conditionActionsHtml, evadeBtnHtml, contestHtml, interruptPromptsHtml].filter(Boolean).join('');

  // The Called Plays this roll uses are judged on the unassisted result against the first target (D6.2).
  const { assists } = rollCalledPlays({
    entries: calledEntries,
    chosenIds: calledPlayIds,
    unassisted: { total: roll.total, d20: extractD20Result(roll), firstTarget: targetResults[0] ? { dc: targetResults[0].targetDC, bonus: targetResults[0].toHitBonus ?? 0 } : null, naturals },
    hasDamage: Boolean(dmgData?.hasDamage)
  });
  const rerollStamp = checkRerollStamp(rollContext, spellItem);
  const message = await postRollWithExtras(roll, scatter?.rolls ?? [], withFlags({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: `${flavorText}${camera.noteHtml}`,
    content
  }, {
    isAttackRoll: true,
    isSpellAttack: true,
    ...camera.flags,
    ...(isArea ? { isArea: true } : {}),
    ...floorRuleBreak.flags,
    ...actionBlockGate.flags,
    ...effectCooldownFlags,
    ...rangeGate.flags,
    ...(choiceRuleBreak.ruleBreak || actionBlockGate.ruleBreak ||effectCooldownFlags.ruleBreak || rangeGate.ruleBreak || worshipRuleBreak ? { ruleBreak: true } : {}),
    attackChoices: attackChoicesFlag,
    ...(castLink.castMessageId ? { castMessageId: castLink.castMessageId } : {}),
    ...(conditionsApplied ? { conditionsApplied, conditionTargetUuids } : {}),
    attackerId: actor.id,
    attackerType: actor.type,
    attackTotal: roll.total,
    ...rerollStamp.flags,
    [CHECK_RECORD_FLAG]: buildCheckRecord({
      kind: 'spell',
      itemUuid: rerollStamp.itemUuid,
      roller: actor,
      rollerTokenId: rollerTokenIdOf(actor),
      roll,
      combat: combatRefFor(actor),
      tags: [...rollContext.tags],
      targets: targetResults.map(tr => ({ actorId: tr.actorId, actorUuid: tr.actor?.uuid, name: tr.actorName, dc: tr.recordDC !== undefined ? tr.recordDC : tr.targetDC, bonus: tr.recordBonus ?? tr.toHitBonus ?? 0 })),
      hasDamage: Boolean(dmgData?.hasDamage),
      assists,
      rollId,
      stat: statKey,
      floor: currentFloor,
      naturals
    }),
    currentFloor,
    contest: contestData || null,
    aiFavorBonus: getAiFavorRating(actor, spellItem).value,
    attackItemId: spellItem.id ?? null,
    attackItemUuid: spellItem.uuid ?? null,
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
  await relayPendingSpellConditions(message, spellItem, pendingConditions, appliedActors, 'conditionsApplied.targets');
  await consumeCalledPlays(actor, message, assists);
  await consumeArmedCamera(actor);
  return message;
}
