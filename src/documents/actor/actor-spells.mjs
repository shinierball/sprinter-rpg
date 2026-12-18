import { mixedDamageTypes } from '../../utils/damage/damage-types.mjs';
import { normalizeBaseDamage, baseDamageDice, baseDamageStat, baseDamageTypes, damageTypeOfList } from '../../utils/damage/base-damage.mjs';
import { relayPendingSpellConditions } from './spell-card-parts.mjs';
import { getGrantedRankDamageDie } from '../../data/rank-dice.mjs';
import { resolveReachedRankBreaks } from '../../utils/skill/rank-breaks.mjs';
import { resolveDamageContext } from '../../utils/roll/roll-context.mjs';
import { applyDamageStatSubstitutions } from '../../utils/roll/narrow-modifiers.mjs';
import { collectDamageModifiers, applyStatSuppression, applyRetype } from '../../utils/roll/damage-modifiers.mjs';
import { collectOnHitEffects } from '../../utils/attack/on-hit.mjs';
import {
  toggleOffSpell, gateSpellCast, resolveCastOption, resolveSpellCost, confirmSpellMana, postSpellFailedCard, paySpellCost, applySpellHealing, applySpellCastEffects, applySpellCastConditions, recordSpellCast
} from './spell-cast.mjs';
import { spellCastCard, spellCastFlags } from './spell-cast-card.mjs';
import { getContestData, contestBlockHtml } from './contest-blocks.mjs';
import { cardSummary, CARD_PROFILES } from '../../utils/item-describer/card-summary.mjs';
import { buffApplyBlocks } from './use-card-parts.mjs';
import { actingRank, castRankOf, upgradeRankOf } from '../../utils/skill/rank-source.mjs';
import { castTakesMark } from '../../utils/skill/advancing-items.mjs';
import { cardMessageOptions } from '../../utils/card/chat-mode.mjs';
import { applyChosenEffectToParts, applyTechniquesToDamageParts } from './combat-damage.mjs';
import { fireUseTriggers } from './event-triggers.mjs';
import { spendActivationUses } from './buff-activation.mjs';
import { serialisedRolls } from '../../utils/roll/extra-rolls.mjs';
import { isOpposedSpellCast, rollOpposedSpellCheck, opposedCheckHtml } from './opposed-spell-check.mjs';

/**
 * Parse and calculate spell damage formula and metadata based on spell description, stat, and rank upgrades
 * @param {COGItem} spellItem
 * @returns {object}
 */
export function getSpellDamageData(actor, spellItem, options = {}) {
  const sys = spellItem?.system || {};
  const base = normalizeBaseDamage(sys.baseDamage);

  const rank = castRankOf(spellItem, options);
  const resolvedBreaks = resolveReachedRankBreaks(spellItem, rank);
  const rawMods = Array.isArray(sys.rankDamageParts) ? sys.rankDamageParts : [];
  const activeMods = rawMods.filter(m => m && (m.dice || m.value) && upgradeRankOf(spellItem, rank) >= (Number(m.minRank) || 0));

  const diceMatch = baseDamageDice(base);

  if (!diceMatch && activeMods.length === 0) {
    return { hasDamage: false, formula: '', dice: '', statMod: 0, debuffs: [] };
  }

  let diceStr = '';
  let sides = 0;
  let count = 0;
  let damageType = damageTypeOfList(baseDamageTypes(sys.baseDamage), options.damageType, base.damageType || (activeMods[0]?.type || ''));
  const debuffs = [];

  for (const d of collectOnHitEffects({ sources: [{ item: spellItem, rank }] }).debuffs) {
    if (!debuffs.includes(d)) debuffs.push(d);
  }

  // 1. Structured Rank Breaks configuration parsing (Ranks 5, 10, 15, 20) (primary)
  let extraSpellRankDice = 0;
  const rankBreakExtraDice = [];
  const rankBreakBuffs = [];
  const processedSpellTiers = new Set();

  if (diceMatch) {
    count = diceMatch.count;
    sides = diceMatch.sides;
  }

  {
    const breaks = resolvedBreaks.reachedTiers.map(t => ({ thresh: t.rank, key: t.key, data: t.tier, label: `Rank ${t.rank}` }));
    for (const b of breaks) {
      if (rank >= b.thresh && b.data) {
        let tierHandled = false;
        if (b.data.damageDice) {
          const cleanDice = b.data.damageDice.replace(/^\+/, '').trim();
          const dm = cleanDice.match(/^(\d+)d(\d+)$/i);
          if (dm && sides && parseInt(dm[2], 10) === sides) {
            count += parseInt(dm[1], 10);
            tierHandled = true;
          } else if (cleanDice) {
            rankBreakExtraDice.push(cleanDice);
            tierHandled = true;
          }
        }
        if (b.data.rankDamageDice) {
          extraSpellRankDice += Number(b.data.rankDamageDice) || 0;
          tierHandled = true;
        }
        if (b.data.buffsResistances) {
          rankBreakBuffs.push(`${b.label}: ${b.data.buffsResistances}`);
          tierHandled = true;
        }
        if (b.data.damageType) {
          damageType = b.data.damageType;
          tierHandled = true;
        }
        if (b.data.notes) tierHandled = true;
        if (tierHandled) processedSpellTiers.add(b.key);
      }
    }
  }

  // A chosen cast option's Rank dice (12.19; `resolvedCastOption` is null with the live flag off)
  extraSpellRankDice += Math.max(0, Math.floor(Number(options.resolvedCastOption?.rankDamageDice) || 0));

  const isCrit = options.isCrit === true;
  const breakDebuffs = isCrit ? resolvedBreaks.debuffs : resolvedBreaks.onHitDebuffs;
  for (const d of breakDebuffs) {
    if (!debuffs.includes(d)) debuffs.push(d);
  }

  // Break dice of the base die are base damage: count mod first, then the multiplier (Magic Missile R15: base damage x3).
  if (diceMatch) count = Math.max(0, count + resolvedBreaks.baseDiceCountMod) * (resolvedBreaks.baseDiceMultiplier || 1);

  if (sides > 0 && count > 0) {
    diceStr = `${count}d${sides}`;
  }

  // Determine governing stat
  const statKey = baseDamageStat(base, sys.stat) || null;

  const statMod = statKey && actor.system.abilities?.[statKey] ? (actor.system.abilities[statKey].mod ?? 0) : 0;

  // Rank damage die: Table 37 die, added only when a reached rank break grants one
  const rankDie = getGrantedRankDamageDie(rank, extraSpellRankDice);

  const formulaComponents = [];
  if (diceStr) {
    formulaComponents.push(diceStr);
  }

  for (const extraD of rankBreakExtraDice) {
    formulaComponents.push(extraD);
  }

  // Include explicit rank-gated damage modifiers
  let activeModFlat = 0;
  for (const m of activeMods) {
    if (m.dice) {
      formulaComponents.push(m.dice.trim());
    }
    if (m.value) {
      activeModFlat += Number(m.value) || 0;
    }
  }
  if (activeModFlat > 0) {
    formulaComponents.push(String(activeModFlat));
  }


  if (rankDie.dice) {
    formulaComponents.push(rankDie.dice);
  } else if (rankDie.value) {
    formulaComponents.push(String(rankDie.value));
  }

  let formula = formulaComponents.join(' + ') || '1d6';
  if (statKey) {
    formula += statMod >= 0 ? ` + ${statMod}` : ` - ${Math.abs(statMod)}`;
  }

  // Formulate readable formulaWithStat
  const formulaWithStatParts = [...formulaComponents];
  if (statKey) {
    formulaWithStatParts.push(statKey.charAt(0).toUpperCase() + statKey.slice(1));
  }
  const formulaWithStat = `${formulaWithStatParts.join(' + ')}${damageType ? ` ${damageType}` : ''}`.trim();

  return {
    hasDamage: true,
    dice: diceStr || (activeMods.map(m => m.dice).filter(Boolean).join(' + ')),
    baseDice: diceStr || (activeMods.map(m => m.dice).filter(Boolean).join(' + ')),
    rankDie: rankDie.dice || (rankDie.value ? String(rankDie.value) : ''),
    rankDieObj: rankDie,
    count,
    sides,
    stat: statKey,
    statMod,
    formula,
    formulaWithStat,
    damageType,
    debuffs,
    onHitDebuffs: resolvedBreaks.onHitDebuffs,
    onCritDebuffs: resolvedBreaks.onCritDebuffs,
    rankBreakExtraDice,
    activeMods,
    rank
  };
}

/**
 * A spell's Rank 1 base damage as a formula: its stored base dice and the caster's Stat Mod for the base stat, without
 * Upgrades, Rank dice or other bonuses (`1d4 + 3`). Nothing for a spell with no plain base dice.
 * @param {object} actor the caster
 * @param {Item|object} spellItem
 * @returns {{ formula: string, type: string }|null}
 */
export function spellRank1BaseFormula(actor, spellItem) {
  const sys = spellItem?.system || {};
  const base = normalizeBaseDamage(sys.baseDamage);
  if (!baseDamageDice(base)) return null;
  const statKey = baseDamageStat(base, sys.stat);
  const mod = statKey ? Number(actor?.system?.abilities?.[statKey]?.mod) || 0 : 0;
  const bonus = mod === 0 ? '' : mod > 0 ? ` + ${mod}` : ` - ${Math.abs(mod)}`;
  return { formula: `${base.dice}${bonus}`, type: base.damageType || 'Magical' };
}

/**
 * Resolve composite damage parts for a spell item.
 * Enumerates Base Spell Damage, Rank Break Milestones, Rank Damage Die,
 * Spell Damage Modifiers, Active Buffs, and Equipped Gear bonuses.
 * @param {Item|object} spellItem
 * @param {object} [options={}]
 * @returns {Array<object>}
 */
export function getSpellDamageParts(actor, spellItem, options = {}) {
  const sys = spellItem?.system || {};
  const base = normalizeBaseDamage(sys.baseDamage);

  const rank = castRankOf(spellItem, options);
  const rawMods = Array.isArray(sys.rankDamageParts) ? sys.rankDamageParts : [];
  const activeMods = rawMods.filter(m => m && (m.dice || m.value) && upgradeRankOf(spellItem, rank) >= (Number(m.minRank) || 0));

  const diceMatch = baseDamageDice(base);

  if (!diceMatch && activeMods.length === 0) {
    return [];
  }

  const parts = [];
  const resolvedBreaks = resolveReachedRankBreaks(spellItem, rank);
  // A reached break of several types ("the missiles deal Force and Fire damage") is the whole spell's type from then on;
  // a break of one other type keeps it to its own dice.
  const isMixed = (type) => mixedDamageTypes(type).length > 1;
  const primaryType = resolvedBreaks.reachedTiers.map(t => t.tier.damageType).filter(isMixed).at(-1) || damageTypeOfList(baseDamageTypes(sys.baseDamage), options.damageType, base.damageType) || (activeMods[0]?.type || 'Magical');

  // Determine stat modifier for spell
  const statKey = baseDamageStat(base, sys.stat) || null;
  const statMod = statKey && actor.system?.abilities?.[statKey] ? (actor.system.abilities[statKey].mod ?? 0) : 0;

  // 1. Base spell damage part
  let baseCount = diceMatch ? diceMatch.count : 0;
  const baseSides = diceMatch ? diceMatch.sides : 0;

  // Check if reached rank breaks specify a base damage multiplier
  const baseMult = resolvedBreaks.baseDiceMultiplier || 1;
  // A cast option's damage change (12.19, resolved by the entry point; null with the live flag off) cuts or raises the
  // base part, so the base die's break dice join it and the floor at 0 falls on the whole spell roll.
  const castOption = options.resolvedCastOption ?? null;
  const optionBonus = Math.trunc(Number(castOption?.damageBonus) || 0);

  // Reached break dice of the base die are base damage: while a multiplier or a cast option's damage change applies they
  // join (and are multiplied with) the base part. Without one they stay separate rows, which total the same dice.
  const mergedBreakKeys = new Set();
  if (baseCount > 0 && baseSides > 0) {
    for (const t of resolvedBreaks.reachedTiers) {
      const dm = String(t.tier.damageDice || '').replace(/^\+/, '').trim().match(/^(\d+)d(\d+)$/i);
      if ((baseMult > 1 || optionBonus !== 0) && dm && parseInt(dm[2], 10) === baseSides) {
        baseCount += parseInt(dm[1], 10);
        mergedBreakKeys.add(t.key);
      }
    }
    baseCount = Math.max(1, baseCount + resolvedBreaks.baseDiceCountMod);
  }

  if (baseCount > 0 && baseSides > 0) {
    parts.push({
      id: `spell-base-${spellItem.id || 'part'}`,
      type: primaryType,
      dice: `${baseCount * baseMult}d${baseSides}`,
      stat: statKey,
      statMod,
      value: optionBonus,
      baseDice: true,
      source: `${spellItem.name} (Base)`
    });
  }

  // 2. Rank Break Milestones damage parts
  let extraSpellRankDice = 0;
  const processedTiers = new Set();
  {
    const breaks = resolvedBreaks.reachedTiers.map(t => ({ thresh: t.rank, key: t.key, label: `Rank ${t.rank} Break`, data: t.tier }));
    for (const b of breaks) {
      if (rank >= b.thresh && b.data) {
        if (b.data.damageDice && !mergedBreakKeys.has(b.key)) {
          const cleanDice = b.data.damageDice.replace(/^\+/, '').trim();
          if (cleanDice) {
            const breakType = b.data.damageType && !isMixed(b.data.damageType) ? b.data.damageType : primaryType;
            parts.push({
              id: `spell-break-${b.key}`,
              type: breakType,
              dice: cleanDice,
              stat: '',
              statMod: 0,
              value: 0,
              baseDice: breakType === primaryType,
              source: `${spellItem.name} (${b.label})`
            });
            processedTiers.add(b.key);
          }
        }
        if (b.data.rankDamageDice) {
          extraSpellRankDice += Number(b.data.rankDamageDice) || 0;
        }
      }
    }
  }
  extraSpellRankDice += Math.max(0, Math.floor(Number(castOption?.rankDamageDice) || 0));
  // A round-end Rank die (12.19) leaves the hit's grants and rolls as a part of its own that the card keeps out of the total
  const roundEndDice = options.splitRoundEnd === true ? Math.min(extraSpellRankDice, resolvedBreaks.roundEndRankDamageDice) : 0;
  extraSpellRankDice -= roundEndDice;

  // 3. Rank Damage Die
  const rankDie = getGrantedRankDamageDie(rank, extraSpellRankDice);

  if (rankDie.dice || rankDie.value) {
    parts.push({
      id: `spell-rank-die-${spellItem.id || 'part'}`,
      type: primaryType,
      dice: rankDie.dice || '',
      stat: '',
      statMod: 0,
      value: rankDie.value || 0,
      source: `Rank ${rank} Damage Die`
    });
  }
  const roundEndDie = getGrantedRankDamageDie(rank, roundEndDice);
  if (roundEndDie.dice || roundEndDie.value) {
    parts.push({
      id: `spell-rank-die-round-end-${spellItem.id || 'part'}`,
      type: primaryType,
      dice: roundEndDie.dice || '',
      stat: '',
      statMod: 0,
      value: roundEndDie.value || 0,
      roundEnd: true,
      source: `Rank ${rank} Damage Die (round end)`
    });
  }

  // 4. Explicit Spell Damage Modifiers on item
  for (const m of activeMods) {
    const mStatKey = (m.stat || '').toLowerCase();
    const mStatMod = mStatKey && actor.system?.abilities?.[mStatKey] ? (actor.system.abilities[mStatKey].mod ?? 0) : 0;
    parts.push({
      id: `spell-mod-${parts.length}`,
      type: m.type || primaryType,
      dice: (m.dice || '').trim(),
      stat: mStatKey,
      statMod: mStatMod,
      value: Number(m.value) || 0,
      source: `${spellItem.name} (Rank ${m.minRank || 0} Modifier)`
    });
  }

  // 5. Outgoing damage modifiers via unified engine (replacing buff affects and gear target/appliesTo)
  const rollContext = resolveDamageContext(actor, options, { item: spellItem });
  const dmod = collectDamageModifiers(actor, rollContext, { primaryType, split: options.withTargetRows === true });

  parts.push(...dmod.addParts, ...dmod.targetAddParts);

  // The chosen Damage Effect (3.47): applied as on a weapon, the rest of the picks as techniques.
  applyChosenEffectToParts(actor, parts, options.damageEffect, spellItem, { primaryType, skillRank: rank, rollContext, options });
  applyTechniquesToDamageParts(actor, parts, options, options.damageEffect ?? '', primaryType, spellItem, rank, rollContext);

  return applyRetype(applyStatSuppression(applyDamageStatSubstitutions(actor, parts, rollContext, { skip: options.skipSubstitutions }), dmod), dmod);
}

/**
 * Cast/Roll a Spell, posting a formatted chat card to chat
 * @param {COGItem} spellItem
 * @param {'cast'|'damage'|'hit'|object} [action='cast']
 * @param {object} [options={}]
 */
export async function rollSpell(actor, spellItem, action = 'cast', options = {}) {
  let act = action;
  let opts = options;
  if (typeof action === 'object' && action !== null) {
    opts = action;
    act = action.action || 'cast';
  }
  if (act === 'damage') {
    return actor.rollSpellDamage(spellItem, opts);
  }
  if (act === 'hit') {
    return actor.rollSpellAttack(spellItem, opts);
  }

  const toggled = toggleOffSpell(actor, spellItem);
  if (toggled) return toggled;
  // Cast options (12.19): chosen before the gates, so closing the dialog spends no activation use
  opts = await resolveCastOption(actor, spellItem, opts);
  if (!opts) return null;
  const gates = await gateSpellCast(actor, spellItem, opts);
  if (!gates) return null;

  const cost = await resolveSpellCost(actor, spellItem, opts, gates);
  const { outcome, ruleBreak: manaRuleBreak } = await confirmSpellMana(actor, spellItem, cost, opts);
  if (outcome === 'cancelled') return null;
  if (outcome === 'failed') return postSpellFailedCard(actor, spellItem, cost);
  await spendActivationUses(actor, [spellItem]);

  const { updates, newMana } = await paySpellCost(actor, cost, gates);
  const healInfo = await applySpellHealing(actor, spellItem, opts, updates);
  // One update for Mana and hp together: `_preUpdate` reads every hp change against the current value
  if (Object.keys(updates).length > 0) {
    await actor.update(updates);
  }

  const effects = await applySpellCastEffects(actor, spellItem, gates, opts);
  const conditions = await applySpellCastConditions(actor, spellItem, opts, gates);
  const cast = { ...gates, cost, manaRuleBreak, newMana, healInfo, ...effects, ...conditions };
  // The "What this does" section is read here, before the card, so the card builder stays synchronous (3.71)
  const omit = [...CARD_PROFILES.cast, ...(healInfo ? CARD_PROFILES.castHeal : []), ...(cast.nonAuraTempBars ? CARD_PROFILES.castTempBars : [])];
  // The cast card offers its conditions only when it offers no attack (the hit card offers them otherwise)
  const conditionEffects = cast.offersAttack ? [] : (cast.conditionTags ?? []).map((ref) => ({ kind: 'debuffs', ref }));
  const summaryHtml = await cardSummary(spellItem, omit, { actor, effects: conditionEffects });
  // The contest block of a non-attack spell, read here like the summary (the hit card carries an attack spell's)
  const castContest = cast.offersAttack ? null : getContestData(actor, spellItem, opts);
  // An opposed contest is a Spell Check the caster rolls, not a number the defenders beat
  const opposed = isOpposedSpellCast(castContest, cast) ? await rollOpposedSpellCheck(actor, spellItem, opts, castContest, cast.contestTargets) : null;
  const contestHtml = opposed ? opposedCheckHtml(spellItem, castContest, opposed) : castContest ? await contestBlockHtml(actor, spellItem, castContest, castContest.dc, cast.contestTargets) : '';
  // The buffs this spell applies: a block per row in force, on every cast card (an attack spell included)
  const buffBlocks = await buffApplyBlocks(actor, spellItem, { rank: Math.max(actingRank(spellItem), 1) });
  cast.buffBlocks = { flags: buffBlocks.flags };
  recordSpellCast(actor, spellItem, cost, healInfo);

  const { content, contestData } = spellCastCard(actor, spellItem, opts, cast, summaryHtml, contestHtml);
  // A spell whose text calls for a Spell Check against a target makes it at the cast (an attack spell's Check is its attack roll)
  if (contestData?.hasContest && !cast.offersAttack && castTakesMark(spellItem, opts)) await actor.markSkillUsed(spellItem, { reason: 'spell-check' });
  const castMessage = await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: content + buffBlocks.html,
    // A rolled heal rides on the cast message so the dice show and reach the roll log
    ...(healInfo?.roll || opposed ? { rolls: serialisedRolls([healInfo?.roll, opposed?.roll].filter(Boolean)) } : {}),
    flags: spellCastFlags(actor, spellItem, opts, cast, contestData, opposed?.flags)
  }, cardMessageOptions(actor));
  // A break that carries a short rest's benefits (Heal Self, Rank 15): after the cast's own update, so its Mana and hp stand
  if (healInfo?.restBenefit) await actor.rest('short', { advanceClock: false, interactive: false });
  await relayPendingSpellConditions(castMessage, spellItem, cast.pendingConditions, cast.appliedConditionTargets, 'appliedTargets');
  await fireUseTriggers(actor, spellItem, { options: opts });
  return castMessage;
}
