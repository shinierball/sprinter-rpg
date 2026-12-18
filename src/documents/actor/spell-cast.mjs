/**
 * The stages of casting a spell (3.43): toggle-off, gates, cost, Mana confirmation, payment, healing, cast effects,
 * conditions and the session record. `COGActor#rollSpell` strings them together; each takes the caster first.
 */
import { offersSpellAttack } from '../../utils/attack/spell-cast-link.mjs';
import { castsAuraOnly } from '../../utils/area/aura-only.mjs';
import { applySpellConditions, spellSkipsCaster } from './spell-card-parts.mjs';
import { getItemAllTags } from '../active-tags.mjs';
import { getTagDefinition } from '../../data/tag-definitions.mjs';
import { getHpPerBar } from '../combat-metrics.mjs';
import { COGSessionEngine } from '../session/session-engine.mjs';
import { withFlags } from '../../utils/flags.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { resolveReachedRankBreaks } from '../../utils/skill/rank-breaks.mjs';
import { gateAttackRange, findOutOfRange } from '../../utils/attack/attack-range.mjs';
import { rankBreakConditionRounds } from '../../utils/time/durations.mjs';
import { buildRollContext, extendContext } from '../../utils/roll/roll-context.mjs';
import { confirmRuleBreak, RULE_BREAK_REFUSALS } from '../../utils/rule-break.mjs';
import { spendActivationUses } from './buff-activation.mjs';
import { gateItemCooldown, gateGrantedCooldown } from './cooldown-gate.mjs';
import { confirmHealing, settleHealed } from './healing.mjs';
import { gateActionBlock, actionBlockApplies, ACTION_BLOCK_CLEAR } from './action-block.mjs';
import { gateZeroZone, zeroZoneApplies, ZERO_ZONE_CLEAR } from './zero-zone-gate.mjs';
import { computeManaCost, resolveManaCostSituations } from '../../utils/roll/narrow-modifiers.mjs';
import { isAuraItem, isAreaTagSet, isHealingItem, isInterruptItem } from '../../utils/tag/tag-mechanics.mjs';
import { igniteLight, isLit, isSelfLightSpell, extinguish as extinguishLight } from './light-source.mjs';
import { auraDismissedMessage, grantItemTempBars, rollHealing, healBonusSlots, isSingleTargetHeal, cleanseListFor } from './use-card-parts.mjs';
import { spellFailedCardHtml } from './spell-cast-card.mjs';
import { cardMessageOptions } from '../../utils/card/chat-mode.mjs';
import { restoredHealth } from '../../utils/damage/slot-math.mjs';
import { attackTargetEntries } from './attack-targets.mjs';
import { getItemInflictedConditions } from './inflicted-conditions.mjs';
import { confirmUnusableSkill, isSkillUnusable } from '../../utils/skill/animal-skills.mjs';
import { castRankOf } from '../../utils/skill/rank-source.mjs';
import { areaSystemAt } from '../../utils/area/area-geometry.mjs';
import { castOptionsOffered, castOptionOf, askCastOption, confirmCastOptionRank } from '../../utils/skill/cast-options.mjs';
import { conditionLabel } from './condition-data.mjs';
import { hotRoundsOf } from '../../utils/time/hot-rounds.mjs';

/**
 * Casting an active aura dismisses it, and recasting a lit self light puts it out without spending Mana (3.16c).
 * Synchronous on purpose: a cast that is not a toggle-off reaches its cooldown gate in the same tick, as callers and
 * tests that open the gate's dialog right after calling `rollSpell` expect.
 * @param {Actor} actor the caster
 * @param {Item} spell
 * @returns {Promise<*>|null} the promise of the posted card, or null when this cast is not a toggle-off
 */
export function toggleOffSpell(actor, spell) {
  const sys = spell.system || {};
  const isAura = isAuraItem(spell);

  // If an aura is currently active, casting it toggles/dismisses it
  if (isAura && sys.active) return dismissActiveAura(actor, spell);

  // Recasting a lit self light (Torch) puts it out, without spending mana (3.16c)
  const isSelfLight = !isAura && isSelfLightSpell(spell);
  if (isSelfLight && isLit(spell)) return putOutLight(actor, spell);
  return null;
}

async function dismissActiveAura(actor, spell) {
  await actor.deactivateAura(spell);
  return ChatMessage.create(auraDismissedMessage(actor, spell, {
    cardClass: 'cog-spell-card', subtitle: 'Aura Deactivated', flags: { isSpellCast: true }
  }), cardMessageOptions(actor));
}

async function putOutLight(actor, spell) {
  await extinguishLight(spell);
  return ChatMessage.create(withFlags({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<div class="cog-chat-card cog-spell-card cog-aura-dismissed"><h3 class="cog-text">${escapeAttr(spell.name)} — DISMISSED</h3><div class="cog-text-secondary"><i class="fa-solid fa-power-off"></i> <strong>${escapeAttr(actor.name)}</strong> put out the light.</div></div>`
  }, { isSpellCast: true, isLightDismiss: true }), cardMessageOptions(actor));
}

/**
 * Whether the spell is an inherent one granted by gear (3.12c, Q-F).
 * @param {Item} spell
 * @returns {boolean}
 */
export function isGrantedSpellOf(spell) {
  return Boolean(spell.isGranted && spell.grantSources?.length);
}

/**
 * The cooldown gate and the range gate (each a Rule Break the caster can confirm).
 * @param {Actor} actor
 * @param {Item} spell
 * @param {object} opts
 * @returns {Promise<{ isAura: boolean, auraOnly: boolean, isSelfLight: boolean, isGrantedSpell: boolean, shapeGate: object, zeroZoneGate: object, actionBlockGate: object, cooldownGate: object, castRange: object }|null>}
 *   null when the caster declined a gate
 */
export async function gateSpellCast(actor, spell, opts) {
  const isAura = isAuraItem(spell);
  const auraOnly = castsAuraOnly(spell);
  const isSelfLight = !isAura && isSelfLightSpell(spell);

  // A spell granted by gear is an inherent spell: it costs no Mana and its grant's cooldown limits it (3.12c, Q-F)
  const isGrantedSpell = isGrantedSpellOf(spell);

  // A scroll or gear that casts the spell carries its limits itself (`useLoot` asked the zero-zone Rule Break and the cooldown).
  const carriedByItem = Boolean(opts.originItem || opts.isConsumable || opts.isItemEffect);
  // A spell locked to another form (`usableWhile`) asks a Rule Break, recorded on the card
  // (asked only when locked: the gates below stay in the same tick as the caller)
  const shapeGate = isSkillUnusable(spell) ? await confirmUnusableSkill(spell, opts) : { proceed: true, ruleBreak: false };
  if (!shapeGate.proceed) return null;
  const blockOpts = isInterruptItem(spell) ? { ...opts, interrupt: true } : opts;
  const actionBlockGate = carriedByItem || !actionBlockApplies(actor, 'cast', blockOpts)
    ? ACTION_BLOCK_CLEAR
    : await gateActionBlock(actor, 'cast', { options: blockOpts });
  if (!actionBlockGate.proceed) return null;
  const zeroZoneGate = !carriedByItem && zeroZoneApplies(actor, opts)
    ? await gateZeroZone(actor, spell, { verb: 'Cast', options: opts })
    : ZERO_ZONE_CLEAR;
  if (!zeroZoneGate.proceed) return null;

  // The cooldown gate.
  const cooldownGate = carriedByItem
    ? { proceed: true, flags: {}, commit: async () => {} }
    : (isGrantedSpell
        ? await gateGrantedCooldown(actor, spell, { options: opts })
        : await gateItemCooldown(actor, spell, { options: opts }));
  if (!cooldownGate.proceed) return null;

  // Range (3.48-8): a spell does not take hold of a target beyond its range unless the caster confirms a Rule Break.
  // An aura is self. Cancelled before Mana or the cooldown is spent. An attack spell's targets picked at the cast are
  // judged here too; the attack roll judges any target not confirmed here.
  const castRange = auraOnly
    ? { proceed: true, ruleBreak: false, outOfRange: [], flags: {} }
    : (offersSpellAttack(spell)
        ? await gateAttackSpellRange(actor, spell, opts)
        : await gateAttackRange(actor, spell, attackTargetEntries(actor, opts), { options: opts }));
  if (!castRange.proceed) return null;

  // A window the use before spent closes now, before this cast reads its cost; this cast's own use counts once the Mana is settled
  await spendActivationUses(actor, [], { settleOnly: true });
  return { isAura, auraOnly, isSelfLight, isGrantedSpell, shapeGate, zeroZoneGate, actionBlockGate, cooldownGate, castRange };
}

/**
 * An attack spell's range at the cast, when targets are picked then: the same confirm as a non-attack spell. A Yes
 * records the confirmed targets on the card (`rangeConfirmed`), so the attack roll does not ask about them again.
 * @param {Actor} actor
 * @param {Item} spell
 * @param {object} opts the cast's options
 */
async function gateAttackSpellRange(actor, spell, opts) {
  const gate = await gateAttackRange(actor, spell, attackTargetEntries(actor, opts), { options: opts });
  return gate.confirmed?.length ? { ...gate, flags: { ...gate.flags, rangeConfirmed: gate.confirmed } } : gate;
}

/**
 * Whether a cast costs no Mana: a granted spell, an item effect, a scroll or any caller's `freeCast`.
 * @param {Item} spell
 * @param {object} opts the cast's options
 * @param {{ isGrantedSpell?: boolean }} gates
 * @returns {boolean}
 */
function isFreeSpellCast(spell, opts, { isGrantedSpell }) {
  return Boolean(
    isGrantedSpell ||
    opts.freeCast ||
    opts.noMana ||
    opts.manaCost === 0 ||
    opts.originItem ||
    opts.isConsumable ||
    opts.isItemEffect ||
    spell.system?.freeCast
  );
}

/**
 * The cast option this cast uses (12.19), settled before the gates, so closing the dialog spends nothing. `opts.castOption`
 * answers outright ('' = a standard cast; an option whose break the Rank has not reached asks a Rule Break); otherwise the
 * caster is asked when at least one option is offered, unless the cast is not interactive (`interactive: false`, a
 * Shift-click's `skipDialog`) and so standard.
 * @param {Actor} actor
 * @param {Item} spell
 * @param {object} opts the cast's options
 * @returns {Promise<object|null>} the options to cast with (`castOption`, `resolvedCastOption`, `castOptionRuleBreak`), or null when the cast is cancelled
 */
export async function resolveCastOption(actor, spell, opts) {
  const standard = { ...opts, castOption: '', resolvedCastOption: null, castOptionRuleBreak: false };
  let id = opts.castOption;
  if (id === undefined) {
    if (opts.interactive === false || opts.skipDialog) return standard;
    const offered = castOptionsOffered(spell, castRankOf(spell, opts), { freeCast: isFreeSpellCast(spell, opts, { isGrantedSpell: isGrantedSpellOf(spell) }) });
    if (!offered.length) return standard;
    id = await askCastOption(spell, offered, { labelOf: conditionLabel });
    if (id === null) return null;
  }
  const found = castOptionOf(spell, { ...opts, castOption: id });
  if (!found) return standard;
  const check = await confirmCastOptionRank(spell, found, opts, { labelOf: conditionLabel });
  if (!check.confirmed) return null;
  return { ...opts, castOption: found.option.id, resolvedCastOption: found.option, castOptionRuleBreak: check.ruleBreak };
}

/**
 * The Mana the cast costs and the caster has: free casts, the favored penalty and the `manaCostModifiers` rows. Sync
 * and pure over its arguments; `resolveSpellCost` asks for the ticked situations first, the combat simulator passes none.
 * @param {Actor} actor
 * @param {Item} spell
 * @param {object} opts
 * @param {{ isGrantedSpell: boolean }} gates
 * @param {{ situations?: string[] }} [extra] the ticked `situation.*` tags the cost rows may read
 * @returns {{ isFreeCast: boolean, baseManaCost: number, favoredPenalty: number, isFavored: boolean, manaMods: object, manaCost: number, currentMana: number }}
 */
export function spellCostPlan(actor, spell, opts, { isGrantedSpell }, { situations = [] } = {}) {
  const sys = spell.system || {};
  const spellTags = spell.allTags || getItemAllTags(spell);
  const isFreeCast = isFreeSpellCast(spell, opts, { isGrantedSpell });
  // A cast option with a Mana cost (12.19, `resolvedCastOption`) replaces the spell's own; the favored penalty and the rows follow it
  const optionMana = opts.resolvedCastOption?.manaCost;
  const baseManaCost = Math.max(0, Number(optionMana ?? sys.manaCost) || 0);

  // Check Favored spell mechanics (+1 MP for non-favored classes when caster has a class)
  const favoredTags = Array.from(spellTags).filter(t => typeof t === 'string' && t.startsWith('favored.'));

  let isFavored = true;
  let favoredPenalty = 0;

  const actorArchetypes = typeof actor.getArchetypeTags === 'function' ? actor.getArchetypeTags() : new Set();
  if (favoredTags.length > 0 && actorArchetypes.size > 0) {
    isFavored = favoredTags.some(ft => {
      const def = getTagDefinition(ft);
      const targetArchetype = def?.references || `archetype.${ft.replace(/^favored\./, '')}`;
      return targetArchetype && actorArchetypes.has(targetArchetype);
    });

    if (!isFavored) {
      favoredPenalty = 1;
    }
  }

  // manaCostModifiers rows (race/class/gear/buff/debuff): adds first, then multiplies, rounded up (spec 3.6)
  let manaMods = { cost: baseManaCost + favoredPenalty, breakdown: [] };
  if (!isFreeCast && opts.manaCost === undefined) {
    const costContext = buildRollContext({ actor, phase: 'manaCost', item: spell, other: null });
    manaMods = computeManaCost(actor, baseManaCost + favoredPenalty, extendContext(costContext, { situations }));
  }
  const effectiveCost = isFreeCast ? 0 : (opts.manaCost !== undefined ? Number(opts.manaCost) : manaMods.cost);
  const manaCost = effectiveCost;
  const rawMana = actor.system?.attributes?.mana?.value !== undefined
    ? Number(actor.system.attributes.mana.value)
    : (Number(actor.system?.attributes?.mana?.max) || 0);
  const currentMana = Number.isFinite(rawMana) ? rawMana : 0;
  return { isFreeCast, baseManaCost, favoredPenalty, isFavored, manaMods, manaCost, currentMana };
}

/**
 * The Mana the cast costs and the caster has (`spellCostPlan`), after asking which cost situations are ticked.
 * @param {Actor} actor
 * @param {Item} spell
 * @param {object} opts
 * @param {{ isGrantedSpell: boolean }} gates
 * @returns {Promise<ReturnType<typeof spellCostPlan>>}
 */
export async function resolveSpellCost(actor, spell, opts, { isGrantedSpell }) {
  let situations = [];
  if (!isFreeSpellCast(spell, opts, { isGrantedSpell }) && opts.manaCost === undefined) {
    const costContext = buildRollContext({ actor, phase: 'manaCost', item: spell, other: null });
    situations = await resolveManaCostSituations(actor, costContext, opts);
  }
  return spellCostPlan(actor, spell, opts, { isGrantedSpell }, { situations });
}

/**
 * Insufficient Mana is a Rule Break the caster can confirm (CONTRIBUTING rule 2). Answering No calls the cast off, as the
 * other gates do; when nobody could be asked (the world refuses Rule Breaks, a cast with no dialogs) the cast fails.
 * @param {Actor} actor
 * @param {Item} spell
 * @param {{ manaCost: number, currentMana: number }} cost
 * @param {object} opts
 * @returns {Promise<{ outcome: 'cast'|'cancelled'|'failed', ruleBreak: boolean }>}
 */
export async function confirmSpellMana(actor, spell, cost, opts) {
  if (!(cost.manaCost > 0 && cost.currentMana < cost.manaCost)) return { outcome: 'cast', ruleBreak: false };
  const res = await confirmRuleBreak({
    title: 'Insufficient Mana',
    message: `Insufficient Mana (${cost.currentMana}/${cost.manaCost}). Cast ${spell.name} anyway as a Rule Break?`,
    options: opts
  });
  if (res.confirmed) return { outcome: 'cast', ruleBreak: true };
  return { outcome: res.refusal === RULE_BREAK_REFUSALS.CANCELLED ? 'cancelled' : 'failed', ruleBreak: false };
}

/**
 * The refusal path: warn, then post the failed card. The cooldown is not committed.
 * @param {Actor} actor
 * @param {Item} spell
 * @param {object} cost the `resolveSpellCost` result
 * @returns {Promise<*>} the posted message
 */
export async function postSpellFailedCard(actor, spell, cost) {
  const { manaCost, baseManaCost, favoredPenalty, isFavored, currentMana } = cost;
  globalThis.ui?.notifications?.warn?.(`Sprinter RPG | ${actor.name} has insufficient Mana to cast ${spell.name}! (Needs ${manaCost} MP, has ${currentMana} MP)`);

  return ChatMessage.create(withFlags({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: spellFailedCardHtml(actor, spell, cost)
  }, {
    isSpellCast: true,
    spellFailed: true,
    reason: 'insufficient_mana',
    manaCost,
    baseManaCost,
    favoredPenalty,
    isFavored,
    currentMana
  }), cardMessageOptions(actor));
}

/**
 * Subtract Mana on a successful cast (free casts never subtract) and start the cooldown timer.
 * @param {Actor} actor
 * @param {{ manaCost: number, currentMana: number }} cost
 * @param {{ cooldownGate: object }} gates
 * @returns {Promise<{ updates: object, newMana: number }>} `updates` is the pending actor update, which healing adds to
 */
export async function paySpellCost(actor, cost, { cooldownGate }) {
  const updates = {};
  const newMana = Math.max(0, cost.currentMana - cost.manaCost);
  if (actor.system?.attributes?.mana && cost.manaCost > 0) {
    updates['system.attributes.mana.value'] = newMana;
  }
  // The cast goes ahead: the cooldown timer starts now (hit or miss)
  await cooldownGate.commit();
  return { updates, newMana };
}

/**
 * A healing spell's heal on the caster: the heal formula is rolled (`rollHealing`), a reached rank break may replace it,
 * `full` heals the caster to their maximum and an unreadable formula heals nothing. Mutates `updates`: a self heal adds
 * its hp keys, so Mana and hp reach the actor in one update. The record adds `full`, `readable`, `formulaText` and the evaluated `roll` (the cast card posts it with the message's rolls).
 * @param {Actor} actor
 * @param {Item} spell
 * @param {object} opts
 * @param {object} updates the pending actor update from `paySpellCost`
 * @returns {Promise<object|null>} the heal record carried on the card and flags, or null when the spell does not heal
 */
export async function applySpellHealing(actor, spell, opts, updates) {
  if (!isHealingItem(spell)) return null;
  const sys = spell.system || {};
  const cleansedDebuffs = [];
  const hpPerBar = getHpPerBar(actor);
  const effectiveRank = castRankOf(spell, opts);
  const resolvedBreaks = resolveReachedRankBreaks(spell, effectiveRank);
  const debuffsToCleanse = cleanseListFor(sys, resolvedBreaks);

  const targetFilter = sys.healing?.targetFilter || sys.healing?.targetType || '';
  const isExplicitSelf = opts.target === 'self' || targetFilter === 'self';
  const isExplicitNonSelf = (targetFilter === 'ally' || targetFilter === 'allies' || targetFilter === 'area') && !isExplicitSelf;
  const isSelfTarget = isExplicitSelf || !isExplicitNonSelf;
  const singleTarget = isSingleTargetHeal(spell, { isSelfTarget, targetCount: globalThis.game?.user?.targets?.size ?? 0, targetFilter });
  const rolled = await rollHealing(actor, spell, { rank: effectiveRank, resolvedBreaks });
  const barsToHeal = rolled.readable && !rolled.full ? rolled.bars + healBonusSlots(actor, spell, { singleTarget }) : 0;

  const isHoT = Boolean(sys.healing?.isHoT) && rolled.readable && !rolled.full;
  const hotRounds = hotRoundsOf(sys.healing);

  const currentHp = Number(actor.system?.attributes?.hp?.value ?? actor.system?.attributes?.hp?.max ?? 0);
  const maxHp = Number(actor.system?.attributes?.hp?.max) || (10 * hpPerBar);
  let newHp = currentHp;
  let actualHealed = 0;
  let newPct = maxHp > 0 ? Math.min(100, Math.max(0, Math.round((currentHp / maxHp) * 100))) : 100;

  let restBenefit = false;
  if (isSelfTarget) {
    if (isHoT) {
      await actor.applyHoT({ name: `${spell.name} (HoT)`, healBars: barsToHeal, rounds: hotRounds });
    } else if (rolled.readable) {
      const gate = await confirmHealing(actor, { interactive: opts.interactive });
      if (gate.proceed) {
        restBenefit = resolvedBreaks.healing?.restBenefit === 'short';
        newHp = restoredHealth(actor, currentHp, rolled.full ? maxHp - currentHp : barsToHeal * hpPerBar, maxHp);
        actualHealed = Math.max(0, newHp - currentHp);
        newPct = maxHp > 0 ? Math.min(100, Math.max(0, Math.round((newHp / maxHp) * 100))) : 100;
        if (actor.system?.attributes?.hp) {
          updates['system.attributes.hp.value'] = newHp;
          updates['system.attributes.hp.pct'] = newPct;
        }
        await settleHealed(actor, { before: currentHp, after: newHp });
      }
    }
    for (const deb of debuffsToCleanse) {
      const c = await actor.cleanseDebuff(deb);
      cleansedDebuffs.push(...c);
    }
  }

  return {
    hasHealing: true,
    hpPerBar,
    barsToHeal,
    maxHealAmount: rolled.full ? maxHp : barsToHeal * hpPerBar,
    actualHealed,
    currentHp,
    newHp,
    maxHp,
    newPct,
    target: isSelfTarget ? 'self' : (targetFilter || 'allies'),
    isSelfTarget,
    isHoT,
    hotRounds,
    debuffsToCleanse,
    cleansedDebuffs,
    full: rolled.full,
    readable: rolled.readable,
    formulaText: rolled.text,
    roll: rolled.roll,
    restBenefit
  };
}

/**
 * Mana is paid (or the Rule Break confirmed): the light comes on (3.16c), the aura starts, and temporary bars are
 * granted, in that order.
 * @param {Actor} actor
 * @param {Item} spell
 * @param {{ isAura: boolean, isSelfLight: boolean }} gates
 * @returns {Promise<{ auraData: object|null, nonAuraTempBars: object|null }>}
 */
export async function applySpellCastEffects(actor, spell, { isAura, isSelfLight }, opts = {}) {
  const sys = spell.system || {};
  if (isSelfLight) await igniteLight(actor, spell);

  let auraData = null;
  if (isAura) {
    auraData = await actor.activateAura(spell);
  }

  let nonAuraTempBars = null;
  const hasTempBars = Boolean(sys.tempBars?.hasTempBars);
  if (hasTempBars && !isAura) {
    const spellRank = castRankOf(spell, opts);
    const resolvedBreaks = resolveReachedRankBreaks(spell, spellRank);
    nonAuraTempBars = await grantItemTempBars(actor, spell, resolvedBreaks);
  }
  return { auraData, nonAuraTempBars };
}

/**
 * The conditions the cast inflicts: Targeted or Burst Area spells apply them to in-range targets at the cast.
 * @param {Actor} actor
 * @param {Item} spell
 * @param {object} opts
 * @param {{ auraOnly: boolean, castRange: object }} gates
 * @returns {Promise<{ offersAttack: boolean, conditionTags: string[], isBurstOrArea: boolean, conditionRounds: *, appliedConditionTargets: object[], pendingConditions: object[], conditionTargetUuids: string[], contestTargets: object[] }>} `contestTargets`: the in-range targets of a non-attack spell with a contest
 */
export async function applySpellCastConditions(actor, spell, opts, { auraOnly, castRange }) {
  const sys = spell.system || {};
  const spellTags = spell.allTags || getItemAllTags(spell);
  // An attack spell's cast card offers the attack roll; its conditions come with the hit (3.47).
  const offersAttack = offersSpellAttack(spell);

  // Evaluate condition tags to inflict (Targeted or Burst Area)
  const conditionTags = getItemInflictedConditions(actor, spell, { isCrit: opts.isCrit === true, castOption: opts.resolvedCastOption });
  if (opts.conditionTag) conditionTags.push(opts.conditionTag);
  if (Array.isArray(opts.conditionTags)) {
    for (const ct of opts.conditionTags) {
      if (ct && !conditionTags.includes(ct)) conditionTags.push(ct);
    }
  }

  const isBurstOrArea = Boolean(
    (areaSystemAt(spell, castRankOf(spell, opts)).area?.hasArea && !auraOnly) ||
    (sys.delivery === 'burst') ||
    (isAreaTagSet(spellTags) && (Number(sys.area?.radius) > 0 || Number(sys.area?.lineLength) > 0)) ||
    opts.isBurst
  );
  const appliedConditionTargets = [];
  const pendingConditions = [];
  let conditionTargetUuids = [];
  // A reached duration bonus makes the spell's conditions last (structured rounds + bonus) combat rounds (Q-B3).
  const conditionRounds = rankBreakConditionRounds(spell);

  // An aura never applies its debuffs at the cast: the Step 5 pulse stamps them (3.40 d). An attack spell's hit card applies them (3.47).
  const inRangeTargets = () => actor.resolveActionTargets(spell, opts).filter(t => !findOutOfRange(castRange.outOfRange, {
    uuid: (t.actor ?? t)?.uuid ?? null, actorId: (t.actor ?? t)?.id ?? null, tokenId: t.actor ? (t.id ?? t.document?.id ?? null) : null
  }));
  // The cast card's contest block splits its defenders: a mob never rolls the save.
  const contestTargets = !offersAttack && sys.contest?.hasContest ? inRangeTargets() : [];
  // A contest decides who takes them: its fail debuffs land when a defender loses (`getContestData`), not at the cast.
  if (!auraOnly && !offersAttack && !sys.contest?.hasContest && conditionTags.length > 0 && opts.applyConditions !== false && opts.applyDebuffs !== false) {
    const targets = inRangeTargets();
    conditionTargetUuids = targets.filter(t => !spellSkipsCaster(actor, spell, t.actor ?? t, isBurstOrArea)).map(t => (t.actor ?? t)?.uuid).filter(Boolean);
    appliedConditionTargets.push(...await applySpellConditions(actor, spell, targets, { conditionTags, isBurstOrArea, conditionRounds, pending: pendingConditions }));
  }
  return { offersAttack, conditionTags, isBurstOrArea, conditionRounds, appliedConditionTargets, pendingConditions, conditionTargetUuids, contestTargets };
}

/**
 * Record the cast in the session log. Synchronous: the write is fire-and-forget and its failure is ignored.
 * @param {Actor} actor
 * @param {Item} spell
 * @param {{ isFreeCast: boolean, manaCost: number }} cost
 * @param {object|null} healInfo
 */
export function recordSpellCast(actor, spell, cost, healInfo) {
  const freeCastSuffix = cost.isFreeCast ? ' [0 MP Free Cast / Item Effect]' : '';
  COGSessionEngine.recordRoll({
    actor,
    roll: { total: 0, formula: cost.manaCost > 0 ? `${cost.manaCost} MP` : '0 MP' },
    type: 'spell',
    name: spell.name,
    notes: healInfo
      ? `Cast Heal (+${healInfo.actualHealed} HP to self, ${healInfo.newHp}/${healInfo.maxHp} HP)${freeCastSuffix}`
      : `Cast ${spell.name} (${cost.manaCost} MP)${freeCastSuffix}`
  }).catch(() => {});
}
