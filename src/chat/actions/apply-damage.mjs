/**
 * "Apply Damage to Target(s)" chat button.
 */
import { COGDamage } from '../../documents/actor/damage-pipeline.mjs';
import { getTagDefinition } from '../../data/tag-definitions.mjs';
import { elementToDamageType } from '../../data/tag-vocabulary.mjs';
import { parseRollContext } from '../../utils/roll/roll-context.mjs';
import { parseCardParts, parseRoundEndParts, parseSpellBase } from '../../utils/damage/damage-parts.mjs';
import { parseTargetRows, targetRowsFor } from '../../utils/damage/per-target-damage.mjs';
import { resolveActorByUuid, findTokenByActorUuid, isSameActor } from '../../utils/actor-uuid.mjs';
import { clickTargetsOf } from '../../utils/roll/scalars.mjs';
import { getActiveGM } from '../../utils/gm-relay.mjs';
import { applyCardEffect, canWriteTarget, isAuthoredByGmOrOwnerOf, registerChatApplier } from '../chat-relay.mjs';
import { multiplierOf } from '../../utils/damage/per-target-damage.mjs';
import { findEvadeFor } from '../../utils/attack/evade-link.mjs';
import { catchOfAllyHit } from '../catch-of-ally.mjs';
import { combatOfDeclaration } from '../../utils/combat/combat-of-declaration.mjs';
import { cardCombatIdOf } from '../../utils/combat/card-flags.mjs';
import { confirmRuleBreak } from '../../utils/rule-break.mjs';
import { mobAttackText } from '../../utils/combat/declared-attacks.mjs';
import { isTrustedEvade } from '../../documents/actor/evade-aftermath.mjs';
import { findInterceptionFor } from '../../utils/combat/interrupts.mjs';
import { tokensInCardArea } from './area-membership.mjs';
import { boundTargetActors } from './targets.mjs';
import { postReflectOffers } from './apply-reflect.mjs';
import { offerPaidDr } from './paid-dr.mjs';
import { newApplicationId, setDamageUndoInflictedItems } from '../../utils/damage/damage-undo.mjs';
import { indexDamageApplication } from '../damage-applications.mjs';
import { appliedEffectLine } from '../../utils/item-describer/card-summary.mjs';
import { amazingSuccessFor, asTriggerLandings, parseAsTriggers } from '../../utils/roll/amazing-success.mjs';
import { getCurrentFloor } from '../../utils/floor/current-floor.mjs';
import { parseOnHitCard } from '../../utils/attack/on-hit.mjs';
import { evadeFailDegree, meetsEvadeGate } from '../../utils/attack/evade-degrees.mjs';
import { conditionLabel } from '../../documents/actor/condition-data.mjs';
import { addDispelEntry } from '../../utils/effects/dispel.mjs';
import { isOutOfRangeOnMessage, rangeText } from '../../utils/attack/attack-range.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { onLethalDamage } from '../../documents/actor/transform-cues.mjs';
import { langText } from '../../utils/lang-text.mjs';
import { filterImmuneRiders, riderImmunity } from '../../utils/damage/rider-immunity.mjs';
import { findDebuffDefinition } from '../../content/catalog-lookup.mjs';
import { addPendingRoundDamage } from '../../documents/actor/pending-round-damage.mjs';
import { activeCombatFor } from '../../documents/combat/combatants.mjs';
import { hitFactors, targetDamageContexts } from '../../documents/actor/damage-math.mjs';
import { splashAdvantageFor, SPLASH_DAMAGE_FACTOR } from '../../documents/actor/splash-advantage.mjs';
import { castOptionText } from '../../utils/skill/cast-option-label.mjs';

/** The Amazing Success mode of a clicked button (E6.9 D6): `auto` (absent), `force` or `off`. */
function amazingModeOf(raw) {
  const mode = typeof raw === 'string' ? raw.trim() : '';
  return mode === 'force' || mode === 'off' ? mode : 'auto';
}

/** A JSON array from a data attribute (string, or already parsed); [] when absent or malformed. */
function readJsonArray(raw) {
  if (!raw) return [];
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

/**
 * Read the damage card and button into plain params. Pure: runs on the clicker and on the GM's copy.
 * @param {HTMLElement} button the [data-action] element
 * @returns {object|null} null when the button is not inside a damage card
 */
export function parseApplyDamage(button) {
  const card = button.closest('.cog-damage-card') || button.closest('.cog-chat-card');
  if (!card) return null;

  const rawTyped = card.dataset?.typedDamage;
  let typedDamage = null;
  if (rawTyped) {
    try {
      typedDamage = typeof rawTyped === 'string' ? JSON.parse(rawTyped) : rawTyped;
    } catch (_) {}
  }

  // Per-part amounts (with their rolled bases, so each target can recompute them), the card's target rows, and the
  // attack's context in `data-roll-context`: the target's conditional defenseModifiers resolve against it.
  // Only a Critical Hit button counts the card's extra Critical Hit dice parts.
  const isCrit = button.dataset?.crit === 'true' || button.dataset?.crit === true;
  const damageParts = parseCardParts(card.dataset?.damageParts, { crit: isCrit });
  const targetRows = targetRowsFor({ targetRows: parseTargetRows(card.dataset?.targetRows) });
  const rollContext = parseRollContext(card.dataset?.rollContext);

  const conditionTags = [];
  const rawConditionTags = button.dataset?.conditionTags || card?.dataset?.conditionTags;
  if (rawConditionTags) {
    try {
      const parsed = typeof rawConditionTags === 'string' ? JSON.parse(rawConditionTags) : rawConditionTags;
      if (Array.isArray(parsed)) conditionTags.push(...parsed);
      else if (parsed) conditionTags.push(parsed);
    } catch (_) {
      if (typeof rawConditionTags === 'string') conditionTags.push(...rawConditionTags.split(',').map(s => s.trim()).filter(Boolean));
    }
  }
  const singleCondition = button.dataset?.conditionTag || button.dataset?.conditionName || button.dataset?.inflictDebuff || card?.dataset?.inflictDebuff;
  if (singleCondition && !conditionTags.includes(singleCondition)) {
    conditionTags.push(singleCondition);
  }
  // Only a Critical Hit apply inflicts the crit-only debuffs; the normal button never does.
  const critDebuffs = isCrit ? readJsonArray(card?.dataset?.critDebuffs).filter(d => typeof d === 'string' && d) : [];
  for (const d of critDebuffs) if (!conditionTags.includes(d)) conditionTags.push(d);
  const rawDebuffs = card?.dataset?.debuffs;
  if (rawDebuffs) {
    try {
      const parsed = typeof rawDebuffs === 'string' ? JSON.parse(rawDebuffs) : rawDebuffs;
      if (Array.isArray(parsed)) {
        for (const d of parsed) if (!conditionTags.includes(d)) conditionTags.push(d);
      }
    } catch (_) {}
  }

  const onHit = parseOnHitCard(card.dataset);

  return {
    itemName: card.dataset?.itemName || 'Attack',
    attackType: card.dataset?.attackType || 'attack',
    rawDamage: Number(card.dataset?.damageValue) || 0,
    multiplier: multiplierOf(button.dataset?.multiplier),
    ignoreDR: Boolean(
      button.dataset?.ignoreDr === 'true' ||
      button.dataset?.ignoreDr === true ||
      card.dataset?.isArmorPiercing === 'true' ||
      card.dataset?.isArmorPiercing === true
    ),
    attackerUuid: card.dataset?.attackerUuid,
    typedDamage,
    damageParts,
    roundEndParts: parseRoundEndParts(card.dataset?.damageParts),
    targetRows,
    rollContext,
    isCrit,
    damageType: card.dataset?.damageType || '',
    conditionTags,
    lifesteal: onHit.lifesteal,
    dispel: onHit.dispel,
    debuffPick: onHit.debuffPick,
    evadeFailDebuffs: onHit.evadeFail,
    slotLossDebuffs: onHit.slotLoss,
    lethalDebuffs: onHit.lethal,
    sourceMessageId: typeof card.dataset?.sourceMessageId === 'string' && card.dataset.sourceMessageId ? card.dataset.sourceMessageId : null,
    ignoreEvade: button.dataset?.evade === 'ignore',
    asTriggers: parseAsTriggers(card.dataset?.asTriggers),
    spellBase: parseSpellBase(card.dataset?.spellBase),
    amazingMode: amazingModeOf(button.dataset?.amazing),
    fallbackTargetUuid: button.dataset?.targetUuid || card.dataset?.targetUuid
  };
}

/**
 * One click's batch with its identity tags captured once, before the first write (E3.5, A13): a debuff the card puts on
 * target 1 must not change target 2's count. Keyed by the `ctx.targets` array, which is the same for every call of a batch.
 */
const clickBatches = new WeakMap();
function clickBatchOf(targets) {
  if (!Array.isArray(targets) || !targets.length) return null;
  if (!clickBatches.has(targets)) clickBatches.set(targets, clickTargetsOf(targets));
  return clickBatches.get(targets);
}

/**
 * An interception card counts only when its author is the GM or owns the interrupter: a player can claim a Catcher's DR only for
 * an actor they own (the same rule as `isTrustedEvade`).
 */
function isTrustedInterception(message, record) {
  return isAuthoredByGmOrOwnerOf(message, resolveActorByUuid(record.interrupterUuid));
}

/**
 * This target's Amazing Success for the click (E6.9 D3/D6): none on a Critical Hit click or mode `off`; every target in
 * mode `force` (the source card's Floor, else the current one); otherwise the source attack card's record judges the target.
 * @returns {{ floorBonus: number, triggers: object[], forced: boolean }|null}
 */
function amazingFor(targetActor, params) {
  const mode = params.amazingMode ?? 'auto';
  if (params.isCrit || mode === 'off') return null;
  const source = params.sourceMessageId ? game.messages?.get?.(params.sourceMessageId) ?? null : null;
  const triggers = params.asTriggers ?? [];
  if (mode === 'force') {
    const floor = source ? amazingSuccessFor(source, targetActor).floor : null;
    return { floorBonus: floor ?? getCurrentFloor(), triggers, forced: true };
  }
  if (!source) return null;
  const as = amazingSuccessFor(source, targetActor);
  return as.amazing ? { floorBonus: as.floor ?? getCurrentFloor(), triggers, forced: false } : null;
}

/**
 * The lifesteal and dispel of the card's On Hit block, after the final damage is known (3.13-2). Neither happens to a
 * fully evaded target or to a hit that dealt nothing after DR and resistance. Runs on the writing client: with a GM
 * connected that is the GM, who may write the unowned attacker; otherwise `canApplyDamageLocally` has checked it.
 * @returns {Promise<{ lifesteal: { slots: number, healed: number, attackerName: string, skipped: boolean }|null,
 *   dispelled: Array<{ source: string, count: number }> }>}
 */
async function applyOnHitRiders({ targetActor, attacker, params, res, evaded, message }) {
  const none = { lifesteal: null, dispelled: [] };
  if (evaded || !res || res.error || !(Number(res.damageAfterDR) > 0)) return none;

  let lifesteal = null;
  const slotsLost = Number(res.slotsLost) || 0;
  const slots = (params.lifesteal ?? []).reduce((sum, e) => sum + (slotsLost >= e.minSlotsLost ? e.heal : 0), 0);
  // A card's attacker is a claim: the heal lands only when a GM or an owner of that attacker wrote the card (A-L5).
  if (slots > 0 && attacker && typeof attacker.applyHealingBars === 'function' && isAuthoredByGmOrOwnerOf(message, attacker)) {
    lifesteal = { slots, healed: 0, attackerName: attacker.name, skipped: false };
    if (game.user?.isGM || canWriteTarget(attacker)) {
      const healed = await attacker.applyHealingBars(slots);
      lifesteal.healed = healed?.actualHealed ?? 0;
    } else {
      lifesteal.skipped = true;
    }
  }

  const dispelled = [];
  for (const d of (params.dispel ?? [])) {
    await addDispelEntry(targetActor, {
      source: d.label || params.itemName, sourceUuid: params.attackerUuid ?? '', applicationId: res.applicationId,
      combatId: game.combat?.id ?? '', count: d.count, query: d.query
    });
    dispelled.push({ source: d.label || params.itemName, count: d.count });
  }
  return { lifesteal, dispelled };
}

/** The Life Drain heal as a breakdown line for the card's damage-application row (empty when there was no lifesteal). */
export function lifestealLines(lifesteal) {
  if (!lifesteal) return [];
  const plural = lifesteal.slots === 1 ? '' : 's';
  const text = lifesteal.skipped
    ? `Life Drain: heal ${lifesteal.attackerName} ${lifesteal.slots} slot${plural} by hand`
    : `Life Drain: ${lifesteal.attackerName} +${lifesteal.slots} slot${plural}`;
  return [{ stage: 'heal', text }];
}

/**
 * Ask which of a `pickOne` rider's debuffs to apply to this target (DialogV2.wait with one button per choice, the
 * pattern the Evade crawler and target pickers use). Runs on the client that applies. A single ref needs no prompt.
 * @param {string[]} refs
 * @param {{ title?: string, target?: string }} [ctx]
 * @returns {Promise<string|null>} the chosen ref, or null on Cancel or a closed window (nothing is applied)
 */
export async function chooseOneDebuff(refs, { title = '', target = '' } = {}) {
  if (!Array.isArray(refs) || !refs.length) return null;
  if (refs.length === 1) return refs[0];
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  if (typeof DialogV2?.wait !== 'function') return null;
  const who = target ? ` on ${escapeAttr(target)}` : '';
  const picked = await DialogV2.wait({
    window: { title: title || 'Choose a debuff' },
    content: `<p>Choose the debuff to inflict${who}.</p>`,
    buttons: [
      ...refs.map((ref, i) => ({ action: `pick${i}`, label: conditionLabel(ref) })),
      { action: 'cancel', label: 'Cancel' }
    ],
    rejectClose: false
  });
  const match = typeof picked === 'string' ? /^pick(\d+)$/.exec(picked) : null;
  return match ? refs[Number(match[1])] ?? null : null;
}

/** The refs to apply from gated entries: every `all` entry, and one prompted choice per `pickOne` group. */
async function resolvePicks(entries, targetActor, params) {
  const refs = [];
  const groups = new Map();
  for (const e of entries) {
    if (e.mode === 'pickOne' && e.group) {
      if (!groups.has(e.group)) groups.set(e.group, []);
      groups.get(e.group).push(e.ref);
    } else if (!refs.includes(e.ref)) {
      refs.push(e.ref);
    }
  }
  for (const list of groups.values()) {
    const ref = await chooseOneDebuff(list, { title: params.itemName, target: targetActor.name });
    if (ref && !refs.includes(ref)) refs.push(ref);
  }
  return refs;
}

const immuneText = langText({
  'COG.Damage.ImmuneRider': 'Immune ({type}): {debuff} not applied',
  'COG.Damage.ImmuneRiderAll': 'Immune: {debuff} not applied'
});

/** The immune target's breakdown line for a rider it did not take (core p. 93). Plain text; the card escapes it. */
const immuneRiderLine = ({ ref, type }) => ({
  stage: 'defense',
  text: type ? immuneText('COG.Damage.ImmuneRider', { type, debuff: conditionLabel(ref) }) : immuneText('COG.Damage.ImmuneRiderAll', { debuff: conditionLabel(ref) })
});

/**
 * The card's round-end Rank dice for one hit target (12.19): each part's amount for this target (the pipeline's per-target
 * context, the button's multiplier and the target's Evade), stamped as pending damage when a started combat holds the target
 * (a stage of the round-end effects applies it), else dealt at once with no riders (Question 3791 a). A part is never
 * stamped for an evaded or out-of-range target. Runs on the writing client, which is the GM with a GM connected.
 * @returns {Promise<Array<{ stage: string, text: string }>>} lines for the damage application row
 */
async function landRoundEndParts({ targetActor, attacker, params, evade, evaded, res, ctx }) {
  if (evaded || !res || res.error || !params.roundEndParts?.length) return [];
  // The amount is worked out in the damage pipeline's own per-target context (the retargeted roll context, this target's
  // Evade degree and the click's batch), so a row conditioned on the target reads the same here as on the hit
  const { stageA } = targetDamageContexts({
    targetActor, attackerActor: attacker, rollContext: params.rollContext, isCrit: false, amazingOn: false,
    targetRows: params.targetRows, clickTargets: clickBatchOf(ctx?.targets), parts: params.roundEndParts, evadeDegree: evadeFailDegree(evade)
  });
  const { parts } = stageA;
  const factors = hitFactors({ multiplier: params.multiplier, evade, isCrit: false });
  const combat = activeCombatFor(targetActor);
  const lines = [];
  for (const part of parts) {
    const amount = Math.max(0, Math.floor(part.amount * factors.mult * factors.evadeMult));
    if (amount <= 0) continue;
    if (combat) {
      await addPendingRoundDamage(targetActor, {
        amount, damageType: part.type, ignoreDR: params.ignoreDR, combatId: combat.id, round: combat.round,
        source: params.itemName, attackerUuid: params.attackerUuid ?? ''
      });
      lines.push({ stage: 'effect', text: castOptionText('COG.CastOption.RoundEnd', { n: amount, type: part.type }) });
    } else {
      await targetActor.applyDamage(amount, {
        damageType: part.type, ignoreDR: params.ignoreDR, attackName: params.itemName, attackType: params.attackType,
        attackerActor: attacker, rollContext: params.rollContext
      });
      lines.push({ stage: 'effect', text: castOptionText('COG.CastOption.RoundEndNow', { n: amount, type: part.type }) });
    }
  }
  return lines;
}

/**
 * The catch of this target's hit on the attack a damage card answers (10.72), or null.
 * @returns {{ toName: string, toUuid: string }|null}
 */
function caughtHitOn(targetActor, params, sourceCard) {
  if (!params.sourceMessageId || !sourceCard) return null;
  const declaration = combatOfDeclaration(params.sourceMessageId, cardCombatIdOf(sourceCard))?.getDeclaredAttack?.(params.sourceMessageId) ?? null;
  const record = catchOfAllyHit(params.sourceMessageId, targetActor.uuid, { declaration });
  return record ? { toUuid: record.toUuid, toName: record.toName || resolveActorByUuid(record.toUuid)?.name || '' } : null;
}

/**
 * What the Splash leaves of the hit for a target the card placed an area for: half when it stands in the ring beyond the
 * full-damage area (core p. 83), read from the Regions the card's Place Area made (the same lookup the Evade's Advantage uses),
 * so a card with no check, which has no declared-attack row to carry it, halves the ring too. A card that brings its own
 * `targetFactors` (Step 3) has already been judged.
 */
function splashFactorOnCard(targetActor, params) {
  if (params.targetFactors || !params.sourceMessageId) return 1;
  const sourceCard = game.messages?.get?.(params.sourceMessageId) ?? null;
  return splashAdvantageFor({ attackCard: sourceCard, evader: targetActor }).standing === 'splash' ? SPLASH_DAMAGE_FACTOR : 1;
}

/** Apply the parsed damage (and any condition tags) to one target. Runs on whichever client writes. */
export async function applyDamageTo(targetActor, cardParams, ctx) {
  // `targetFactors` (Step 3 only, never read from a button): what reaches this one target, such as half in an area's Splash
  const factor = cardParams.targetFactors?.[targetActor.uuid] ?? splashFactorOnCard(targetActor, cardParams);
  const params = factor === 1 ? cardParams : { ...cardParams, multiplier: cardParams.multiplier * factor };
  const attacker = resolveActorByUuid(params.attackerUuid);
  // A target the attack card marked out of range (3.48-8, not confirmed as a Rule Break) is not hit: no damage, rider or save.
  const sourceCard = params.sourceMessageId ? game.messages?.get?.(params.sourceMessageId) ?? null : null;
  if (sourceCard && isOutOfRangeOnMessage(sourceCard, targetActor, targetActor.token?.id ?? null)) {
    return { skipped: 'out-of-range', targetUuid: targetActor.uuid, targetName: targetActor.name, actualDamage: 0, conditions: [], inflictedItemIds: [] };
  }
  // A hit this target's Catcher caught is not this target's, unless the clicker confirmed the Rule Break.
  const caught = caughtHitOn(targetActor, params, sourceCard);
  if (caught && ctx?.choice?.ignoreCatch !== true) {
    return { skipped: 'caught', caughtBy: caught.toName, targetUuid: targetActor.uuid, targetName: targetActor.name, actualDamage: 0, conditions: [], inflictedItemIds: [] };
  }
  const caughtRuleBreak = Boolean(caught);
  // This target's Evade for the attack the card answers, read from the writing client's chat log (E6.3).
  const link = params.sourceMessageId
    ? findEvadeFor(game.messages, { attackMessageId: params.sourceMessageId, targetUuid: targetActor.uuid, isTrusted: isTrustedEvade })
    : null;
  const evade = link ? { ...link, ignored: Boolean(params.ignoreEvade) } : null;
  const amazing = amazingFor(targetActor, params);
  // What this target's interrupt to this one attack adds (Catcher): +N DR and no rider debuffs. Found by the attack message
  // and the interrupter, so the next attack gets nothing.
  const interception = params.sourceMessageId
    ? findInterceptionFor(game.messages, { attackMessageId: params.sourceMessageId, interrupterUuid: targetActor.uuid, isTrusted: isTrustedInterception })
    : null;
  // A fully evaded target takes no on-hit conditions (the book's Step 3); Ignore Evade applies them.
  const evaded = Boolean(evade && !evade.ignored && evade.multiplier === 0);
  // An interrupt with `ignoreDebuffs` (Catcher Rank 15) takes the hit without the debuffs attached to it.
  const ignoreRiders = interception?.ignoreDebuffs === true;
  // The kill riders land at the death: at once for a target that dies at 0, or (asked only then) with the downing record of
  // a crawler or mercenary put at 0, who takes them when the countdown ends.
  // Immunity to the hit's damage also stops the debuffs that come from it (core p. 93).
  const immuneRiders = [];
  const typeOf = (ref) => findDebuffDefinition(ref)?.system?.damageType ?? '';
  /** The entries this target's Immunity lets through; what it stops is recorded for the card line. */
  const letThrough = (entries, immunity) => {
    if (!immunity) return entries;
    const { kept, skipped } = filterImmuneRiders(entries, immunity, typeOf);
    for (const s of skipped) if (!immuneRiders.some((r) => r.ref === s.ref)) immuneRiders.push(s);
    return kept;
  };
  const killRiders = !evaded && !ignoreRiders && (params.lethalDebuffs ?? []).length > 0;
  // A holder of a `paidDr` row may spend AI Favor for DR on this one application (asked on this client, before the hit lands)
  const paid = await offerPaidDr(targetActor, attacker, params, ctx);
  const res = await COGDamage.applyDamageToTarget({
    targetActor,
    rawDamage: params.rawDamage,
    typedDamage: params.typedDamage,
    parts: params.damageParts,
    rollContext: params.rollContext,
    isCrit: params.isCrit,
    targetRows: params.targetRows,
    clickTargets: clickBatchOf(ctx?.targets),
    damageType: params.damageType,
    attackerActor: attacker,
    attackName: params.itemName,
    attackType: params.attackType,
    ignoreDR: params.ignoreDR,
    multiplier: params.multiplier,
    evade,
    amazing,
    spellBase: params.spellBase ?? null,
    extraDr: (interception?.drBonus ?? 0) + paid.extraDr,
    extraDrLabel: [interception?.name, paid.label].filter(Boolean).join(', '),
    intercepting: Boolean(interception),
    applicationId: newApplicationId(),
    messageId: ctx?.message?.id ?? null,
    resolveLethal: killRiders ? (info) => resolvePicks(letThrough(params.lethalDebuffs, riderImmunity(info ?? {})), targetActor, params) : null
  });

  const immunity = res && !res.error ? riderImmunity(res) : null;
  const inflictedItemIds = [];
  const appliedEffects = [];
  const prevItemIds = new Set(Array.from(targetActor.items || []).map(i => i.id || i._id).filter(Boolean));
  // An Amazing Success's debuff triggers (E6.9 D9) go through the same loop for this target alone, after the card-wide
  // conditions; a crit click or a mode of `off` leaves `amazing` null, and a full Evade skips them like any on-hit debuff.
  const cardTags = params.conditionTags || [];
  // A coated weapon's trigger carries a round damage bonus: it is never dropped as a duplicate of the card's own on-hit
  // debuff (Poisoned is Stackable, so the two are two stacks, the second with the bonus).
  const landings = [...cardTags.map(ref => ({ ref, roundDamageBonus: 0 })),
    ...(amazing ? asTriggerLandings(amazing.triggers).filter(l => l.roundDamageBonus > 0 || !cardTags.includes(l.ref)) : [])];
  for (const { ref: cTag, roundDamageBonus } of (evaded || ignoreRiders ? [] : letThrough(landings, immunity))) {
    let created = null;
    if (typeof targetActor.applyCondition === 'function') {
      created = await targetActor.applyCondition(cTag, { source: params.itemName, appId: res?.applicationId, ...(roundDamageBonus > 0 ? { roundDamageBonus } : {}) });
    } else if (typeof targetActor.applyDebuff === 'function') {
      created = await targetActor.applyDebuff(cTag, { source: params.itemName });
    }
    const createdId = created?.id || created?._id;
    if (createdId && !prevItemIds.has(createdId) && !inflictedItemIds.includes(createdId)) {
      inflictedItemIds.push(createdId);
    }
  }
  // The On Hit block's other lists (3.48-4a). Each ref lands once per target and is recorded for undo. A fully evaded
  // target or one whose interrupt ignores riders takes none. `pickOne` lists ask once per target on this client.
  if (!evaded && !ignoreRiders) {
    const anyHit = [];
    for (const pick of (params.debuffPick ?? [])) {
      const refs = letThrough(pick.refs ?? [], immunity);
      if (refs.length === 0) continue;
      const ref = await chooseOneDebuff(refs, { title: pick.label || params.itemName, target: targetActor.name });
      if (ref) anyHit.push(ref);
    }
    // Evade-gated: this target's own Evade degree (no record, or Ignore Evade, is a plain fail).
    const degree = evadeFailDegree(evade);
    const gated = letThrough((params.evadeFailDebuffs ?? []).filter(e => meetsEvadeGate(degree, e.degree)), immunity);
    // Slot loss: only when the hit removed at least `minSlotsLost` Health Bar slots from this target.
    const lost = res && !res.error ? Number(res.slotsLost) || 0 : 0;
    const slotLoss = letThrough((params.slotLossDebuffs ?? []).filter(e => lost >= e.minSlotsLost), immunity);
    const dying = killRiders && res?.lethalNow ? await resolvePicks(letThrough(params.lethalDebuffs, immunity), targetActor, params) : [];
    const refs = [...anyHit, ...await resolvePicks(gated, targetActor, params), ...await resolvePicks(slotLoss, targetActor, params), ...dying];
    for (const ref of refs) {
      const created = typeof targetActor.applyCondition === 'function'
        ? await targetActor.applyCondition(ref, { source: params.itemName, appId: res?.applicationId })
        : await targetActor.applyDebuff?.(ref, { source: params.itemName });
      const createdId = created?.id || created?._id;
      if (createdId && !prevItemIds.has(createdId) && !inflictedItemIds.includes(createdId)) inflictedItemIds.push(createdId);
      // These land with no card text of their own (the target's Evade or the slots lost decide them): say what landed (3.71 B6)
      if (created) appliedEffects.push({ stage: 'effect', text: await appliedEffectLine(ref) });
    }
  }

  // A killing blow that landed an affliction after the pipeline's own card pass: its `death` card, once per application
  if (res?.isLethal && inflictedItemIds.length > 0) await onLethalDamage(targetActor, { isLethal: true, appId: res.applicationId });

  const { lifesteal, dispelled } = await applyOnHitRiders({ targetActor, attacker, params, res, evaded, message: ctx?.message });
  appliedEffects.push(...await landRoundEndParts({ targetActor, attacker, params, evade, evaded, res, ctx }));

  if (inflictedItemIds.length > 0 && res?.applicationId) {
    await setDamageUndoInflictedItems(targetActor, res.applicationId, inflictedItemIds);
  }

  if (res?.applicationId && !res.error) {
    await indexDamageApplication(ctx?.message, {
      applicationId: res.applicationId,
      targetUuid: targetActor.uuid,
      targetName: res.targetName ?? targetActor.name,
      actualDamage: res.actualDamage,
      lines: [...(res.perTarget?.lines ?? []), ...lifestealLines(lifesteal), ...appliedEffects, ...immuneRiders.map(immuneRiderLine)]
    });
  }
  // Damage Reflection and Retaliation: the holder's player is offered each; nothing is written to the attacker until they accept.
  const { reflections, retaliations } = res ?? {};
  if ((reflections?.length || retaliations?.length) && !res.error) {
    try {
      await postReflectOffers({ holder: targetActor, attacker, reflections, retaliations, applicationId: res.applicationId });
    } catch (err) {
      console.error('Sprinter RPG | Could not post the defence trigger offers:', err);
    }
  }
  return {
    ...res, applicationId: res?.applicationId, targetUuid: targetActor.uuid,
    targetName: res?.targetName ?? targetActor.name, conditions: [...params.conditionTags],
    inflictedItemIds, lifesteal, dispelled, immuneRiders, ...(caughtRuleBreak ? { ruleBreak: true } : {})
  };
}

/**
 * Damage also writes the Combat metrics flag, the session ledger and kill trophies, which a player cannot
 * write. With a GM connected the GM applies all player damage so one client does the whole application.
 */
function canApplyDamageLocally(target, params) {
  const user = game.user;
  if (!user || user.isGM) return true;
  if (getActiveGM()) return false;
  const attacker = resolveActorByUuid(params.attackerUuid);
  return canWriteTarget(target) && (!attacker || canWriteTarget(attacker));
}

/** The clicker's confirmed Rule Break for a caught ally (10.72): only `ignoreCatch: true` survives the relay. */
const sanitizeApplyChoice = (raw) => (raw && typeof raw === 'object' && raw.ignoreCatch === true ? { ignoreCatch: true } : null);

registerChatApplier('crawlerApplyDamage', { parse: parseApplyDamage, apply: applyDamageTo, canApplyLocally: canApplyDamageLocally, sanitizeChoice: sanitizeApplyChoice });

/**
 * Who a press of an Apply Damage button would hit now.
 * @param {HTMLElement} button
 * @param {ChatMessage} message
 * @returns {{ tokens: Array<{ actor: Actor }>, selected: boolean }} `selected`: they are the user's selected tokens, taken because
 *   nothing was targeted
 */
export function damageTargets(button, message) {
  const card = button.closest('.cog-damage-card') || button.closest('.cog-chat-card');
  const params = parseApplyDamage(button);
  // A card bound to one actor (a fall) applies to that actor only, whatever the user has targeted or selected.
  const bound = boundTargetActors(card);
  let tokens = bound ? bound.map((actor) => ({ actor })) : Array.from(game.user?.targets || []);
  // No targets of the user's own: whoever stands in the area this card placed, read now (E2.2).
  if (!tokens.length) tokens = tokensInCardArea(message, card);
  if (tokens.length) return { tokens, selected: false };
  const attacker = resolveActorByUuid(params?.attackerUuid);
  tokens = (canvas?.tokens?.controlled ?? []).filter(t => t.actor && !isSameActor(t.actor, attacker));
  if (tokens.length) return { tokens, selected: true };
  const found = params?.fallbackTargetUuid && canvas?.tokens?.placeables
    ? findTokenByActorUuid(canvas.tokens.placeables, params.fallbackTargetUuid) : null;
  return { tokens: found ? [found] : [], selected: false };
}

/**
 * @param {Event} event
 * @param {HTMLElement} button the [data-action] element
 * @param {ChatMessage} message
 */
export async function handleApplyDamage(event, button, message) {
  const card = button.closest('.cog-damage-card') || button.closest('.cog-chat-card');
  const params = parseApplyDamage(button);
  if (!card || !params) return;

  const { tokens: targetTokens, selected } = damageTargets(button, message);
  // A player with nothing targeted would silently hit their own selected token; ask first. The GM path is unchanged.
  if (selected && !game.user?.isGM) {
    const apply = await foundry.applications.api.DialogV2.confirm({
      window: { title: 'No Target' },
      content: '<p>No target. Apply to your own token?</p>',
      rejectClose: false
    });
    if (!apply) return;
  }

  if (!targetTokens.length) {
    ui.notifications?.warn('Sprinter RPG | No targets selected! Please target or select at least one token on the canvas.');
    return;
  }

  const targetActors = targetTokens.map(t => t.actor).filter(Boolean);
  // One Rule Break ask for the clicked targets whose hit a Catcher caught.
  let choice;
  const sourceCard = params.sourceMessageId ? game.messages?.get?.(params.sourceMessageId) ?? null : null;
  const caught = targetActors.map((actor) => ({ actor, hit: caughtHitOn(actor, params, sourceCard) })).filter((c) => c.hit);
  if (caught.length) {
    const catchers = [...new Set(caught.map((c) => c.hit.toName))].join(', ');
    const verdict = await confirmRuleBreak({
      title: mobAttackText('COG.MobAttack.RuleBreakTitle'),
      message: mobAttackText('COG.MobAttack.ApplyToCaught', { names: caught.map((c) => c.actor.name).join(', '), catcher: catchers })
    });
    if (verdict.confirmed) choice = { ignoreCatch: true };
  }
  const { results } = await applyCardEffect('crawlerApplyDamage', { message, button, params, targets: targetActors, ...(choice ? { choice } : {}) });
  if (!results.length) return;

  // A condition an Immunity stopped on every target did not land (core p. 93): the notification does not name it.
  const stoppedEverywhere = (ref) => results.every((r) => r.skipped === 'out-of-range' || r.skipped === 'caught' || (r.immuneRiders ?? []).some((s) => s.ref === ref));
  const conditionTagsToApply = params.conditionTags.filter((ref) => !stoppedEverywhere(ref));
  const applied = results.filter(r => r.skipped !== 'out-of-range' && r.skipped !== 'caught');
  const summary = results.map(r => {
    if (r.skipped === 'out-of-range') return `${r.targetName}: ${rangeText('COG.AttackRange.Badge').toLowerCase()}, not hit`;
    if (r.skipped === 'caught') return `${r.targetName}: ${mobAttackText('COG.MobAttack.CaughtLine', { catcher: r.caughtBy })}`;
    let text = `${r.targetName}: ${r.actualDamage} net dmg`;
    if (r.tempBarsDamage > 0) {
      const only = r.tempBarsElement ? ` (${elementToDamageType(r.tempBarsElement) || r.tempBarsElement} only)` : '';
      text += ` (${r.tempBarsDamage} absorbed by bonus bars${only}, ${r.tempBarsRemaining ?? 0} bonus bars left)`;
    }
    if (r.tempBarsPassed > 0) {
      text += ` (${r.tempBarsPassed} of other damage passed the ${elementToDamageType(r.tempBarsElement) || 'element'}-only bonus bars)`;
    }
    text += ` (${r.barsRemoved ?? 0} regular bar${r.barsRemoved === 1 ? '' : 's'}, ${r.newHp} HP left`;
    if (r.excessDamage > 0) {
      text += `, ${r.excessDamage} excess ignored`;
    }
    text += ')';
    if (r.dying) text += r.dying.died ? ' (Dying: the countdown ran out)' : ` (Dying: ${r.dying.remaining} round${r.dying.remaining === 1 ? '' : 's'} left)`;
    if (r.lifesteal) {
      text += r.lifesteal.skipped
        ? ` (Life Drain: heal ${r.lifesteal.attackerName} ${r.lifesteal.slots} slot${r.lifesteal.slots === 1 ? '' : 's'} by hand)`
        : ` (Life Drain: ${r.lifesteal.attackerName} +${r.lifesteal.slots} slot${r.lifesteal.slots === 1 ? '' : 's'})`;
    }
    if (r.dispelled?.length) text += ` (Buffs dispelled${r.dispelled.some(d => d.count > 0) ? ` (${r.dispelled.reduce((n, d) => n + d.count, 0)})` : ''} until the combat ends)`;
    // A rider an Immunity stopped is said beside the other notes
    const notes = [...(r.perTarget?.lines ?? []).filter(l => l.stage === 'attacker' || l.stage === 'crit'), ...(r.immuneRiders ?? []).map(immuneRiderLine)].map(l => l.text);
    if (notes.length) text += ` (${notes.join(', ')})`;
    return text;
  }).join(', ');
  const conditionNote = conditionTagsToApply.length > 0 ? ` and inflicted [${conditionTagsToApply.map(c => getTagDefinition(c)?.label || c).join(', ')}]` : '';
  ui.notifications?.info(`Sprinter RPG | Damage applied${conditionNote}: ${summary}`);

  card.querySelectorAll('.cog-damage-applied-feedback').forEach(el => el.remove());

  const stoppedLines = applied.flatMap((r) => (r.immuneRiders ?? []).map((s) => `${r.targetName}: ${immuneRiderLine(s).text}`));
  const caughtLines = results.filter((r) => r.skipped === 'caught').map((r) => `${r.targetName}: ${mobAttackText('COG.MobAttack.CaughtLine', { catcher: r.caughtBy })}`);
  const stoppedHtml = [...stoppedLines, ...caughtLines].map((line) => `<div>${escapeAttr(line)}</div>`).join('');
  const feedbackHtml = `
        <div class="cog-damage-applied-feedback cog-bg-success-tint cog-text-success" style="margin-top: 6px; font-size: 11px; border: 1px solid var(--cog-success); padding: 4px 6px; border-radius: 3px; font-family: 'Oswald', sans-serif;">
          <i class="fa-solid fa-check"></i> Applied to ${escapeAttr(applied.length)} target(s). Logged to combat!
          ${stoppedHtml}
        </div>
      `;
  card.insertAdjacentHTML('beforeend', feedbackHtml);
}
