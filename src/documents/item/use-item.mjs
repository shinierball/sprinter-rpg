import { cardSummary, CARD_PROFILES } from '../../utils/item-describer/card-summary.mjs';
import { cardMessageOptions } from '../../utils/card/chat-mode.mjs';
import { escapeAttr, trustedHtml } from '../../utils/escape-attr.mjs';
import { outcomeWeight, outcomeWeightTotal } from '../../utils/loot/outcome-weights.mjs';
import { ENCHANT_ITEM_OUTCOME, RECHARGE_OUTCOME, COAT_WEAPON_OUTCOME } from '../../utils/loot/outcome-defaults.mjs';
import { coatTargetsOf, confirmCoat } from './weapon-coat.mjs';
import { pickOwnedItem } from './item-pick.mjs';
import { enchantTargetQuery, pickEnchantTarget } from './enchant-target.mjs';
import { pickRechargeTarget } from './recharge.mjs';
import { withFlags } from '../../utils/flags.mjs';
import { isScratchLootType } from '../../models/items/loot-model.mjs';
import { itemUsage, usageLabel } from '../../utils/tag/tag-mechanics.mjs';
import { confirmRuleBreak, isRuleBreak, RULE_BREAK_REFUSALS } from '../../utils/rule-break.mjs';
import { spendConsumableUnit } from '../actor/used-items.mjs';
import { ruleBreakBadgeHtml } from '../../utils/rule-break-visibility.mjs';
import { emitsLight, igniteLight } from '../actor/light-source.mjs';
import { cooldownLabel, hasCooldown } from '../../utils/time/cooldowns.mjs';
import { gateItemCooldown } from '../actor/cooldown-gate.mjs';
import { gateHeldUnits } from '../actor/contingency-hold.mjs';
import { itemUseSpend } from './use-spend.mjs';
import { lifetimeKindsOf } from '../../data/rules/potion-rules.mjs';
import { gatePotionUse, wastedPotionText, askPotionRecipient, pourThroughGm, POTION_GATE_CLEAR } from './potion-gate.mjs';
import { gateActionBlock, actionBlockApplies, ACTION_BLOCK_CLEAR } from '../actor/action-block.mjs';
import { gateZeroZone, zeroZoneApplies, ZERO_ZONE_CLEAR } from '../actor/zero-zone-gate.mjs';
import { isActivatedGearAura, toggleGearAura } from '../actor/gear-aura.mjs';
import { gateOutcomeTarget } from './outcome-target.mjs';
import { resolveSingleOutcome, enchantWasRefused, outcomeCardSummary } from './resolve-outcome.mjs';
import { addKnownDeity } from '../actor/worship.mjs';
import { deityRecords } from '../../utils/deity/deity-names.mjs';
import { deityIdOf } from '../../utils/deity/worship-state.mjs';
import { say } from '../actor/vehicle-drive-common.mjs';
import { spellByIdentifier, scrollCastOptions } from './spell-tome.mjs';
import { spendActivationUses } from '../actor/buff-activation.mjs';
import { rollSpellCard } from './spell-card.mjs';
import { isBoxTemplate } from '../actor/gm-only-items.mjs';
import { langText } from '../../utils/lang-text.mjs';
import { recordItemUse } from './item-history-record.mjs';
import { useCardAreaHtml } from './use-card-area.mjs';

const coatText = langText(Object.freeze({
  'COG.WeaponCoat.PickLabel': 'Weapon to coat',
  'COG.WeaponCoat.PickOk': 'Coat'
}));

const WASTED_SCROLL_TEXT = '{name} read {item} with nothing equipped. The dumbass has wasted a valuable scroll. No reward. We do not encourage this behavior.';

/** The wasted-scroll line (lang `COG.Craft.WastedScroll`, with a built-in fallback when lang is not loaded). */
function wastedScrollText(name, item) {
  const i18n = globalThis.game?.i18n;
  if (i18n?.has?.('COG.Craft.WastedScroll') && typeof i18n.format === 'function') return i18n.format('COG.Craft.WastedScroll', { name, item });
  return WASTED_SCROLL_TEXT.replace('{name}', name).replace('{item}', item);
}

/** Why a box template item does not open, with the English default when the lang file is not loaded. */
const useText = langText(Object.freeze({
  'COG.LootBoxHeld.TemplateUse': "Loot boxes open from a crawler's Loot Boxes strip. This item is a box template."
}));

/**
 * The `coat_weapon` rows of an item's outcomes, and whether the use is a coat only (at least one row, every row a coat).
 * @param {*} outcomes `system.outcomes`
 * @returns {{ coatRows: object[], coatOnly: boolean }}
 */
export function coatRowsOf(outcomes) {
  const rows = Array.isArray(outcomes) ? outcomes : [];
  const coatRows = rows.filter((o) => String(o?.type || '').toLowerCase().trim() === COAT_WEAPON_OUTCOME);
  return { coatRows, coatOnly: coatRows.length > 0 && coatRows.length === rows.length };
}

/**
 * Use a loot / consumable item (e.g. Normal Mana Potion, healing items, scratch-off lottery tickets, wands, scrolls)
 * or activate gear with on-use effects.
 * Refills resources, decrements uses/charges, checks scene limits, resolves outcome tables, and outputs rich chat cards.
 * @param {Item} item
 * @param {object} options
 * @returns {Promise<ChatMessage|object>}
 */
export async function useItem(item, options = {}) {
  const result = await runUseItem(item, options);
  if (result && !result.error && !result.wasted) {
    await recordItemUse(item, { kind: 'use', actor: item.actor, ruleBreak: isRuleBreak(result) });
  }
  return result;
}

async function runUseItem(item, options = {}) {
  const actor = item.actor;
  const sys = item.system || {};
  const itemName = item.name || 'Item';

  // A box item is a template, not a box anyone holds: held boxes are a crawler's entries, opened from its strip.
  if (isBoxTemplate(item)) {
    const message = useText('COG.LootBoxHeld.TemplateUse');
    globalThis.ui?.notifications?.info?.(message);
    return { error: 'box_template', message };
  }

  // A bearer who cannot take Actions asks first, so a declined gate asks nothing else.
  const actionBlockGate = actionBlockApplies(actor, 'item', options) ? await gateActionBlock(actor, 'item', { options }) : ACTION_BLOCK_CLEAR;
  if (!actionBlockGate.proceed) return { error: 'action_block_cancelled', message: `"${itemName}" was not used.` };

  // In a zero zone a player's crawler has no working interface: any use (loot box, gear aura, potion, scroll) asks first.
  const zeroZoneGate = actor && zeroZoneApplies(actor, options) ? await gateZeroZone(actor, item, { verb: 'Use', options }) : ZERO_ZONE_CLEAR;
  if (!zeroZoneGate.proceed) return { error: 'zero_zone_cancelled', message: `"${itemName}" was not used.` };

  // Activated gear that emits an aura: using it switches the aura on, using it again switches it off (3.17-6).
  // Gear that also has outcomes goes on to resolve them when it switches on; the aura alone costs nothing.
  if (actor && isActivatedGearAura(item)) {
    const wasActive = Boolean(sys.active);
    await toggleGearAura(item);
    if (wasActive || !(sys.outcomes?.length > 0)) {
      return ChatMessage.create(withFlags({
        speaker: ChatMessage.getSpeaker({ actor }),
        content: `<div class="cog-chat-card cog-item-card cog-aura-toggle"><strong>${escapeAttr(actor.name)}</strong> ${wasActive ? 'switched off' : 'switched on'} <strong>${escapeAttr(itemName)}</strong>.</div>`
      }, { isAuraToggle: true, auraItem: item.id, auraActive: !wasActive, ...zeroZoneGate.flags }), cardMessageOptions(actor));
    }
  }
  const lootType = String(sys.lootType || '').toLowerCase().trim();
  const isScratch = isScratchLootType(lootType);

  // 2. Uses / Charges / Quantity Check. The usage tag decides what a use spends (itemUseSpend); a used-up item is a
  // Rule Break, never a refusal (core directive 2).
  const usage = itemUsage(item);
  const spend = itemUseSpend(item);
  const hasCharges = spend.spends === 'charges';
  const currentCharges = hasCharges ? spend.have : 0;
  const currentQty = spend.quantity;
  const spendsQuantity = spend.spends === 'quantity';

  // 2a. A scroll or wand that names a spell the actor cannot resolve is refused and kept: no generic card, nothing consumed (3.40 o4).
  if (sys.spellIdentifier && !(Array.isArray(sys.outcomes) && sys.outcomes.length > 0) && !spellByIdentifier(actor, sys.spellIdentifier)) {
    const msg = `"${itemName}" names a spell that could not be found ("${sys.spellIdentifier}"). It was not used.`;
    if (typeof ui !== 'undefined' && ui.notifications?.warn) ui.notifications.warn(msg);
    return { error: 'spell_not_found', message: msg };
  }

  // 2a'. A scroll of prayer names a god (p. 163): reading it teaches the reader that god. An unknown god keeps the scroll.
  const prayerId = actor ? String(sys.deity ?? '').trim() : '';
  const prayerDeity = prayerId ? deityRecords().find((d) => deityIdOf(d) === prayerId) ?? null : null;
  if (prayerId && !prayerDeity) {
    const msg = say('COG.Deity.Obligations.ScrollUnknown', '{item} names a god that could not be found ("{id}"). It was not used.', { item: itemName, id: prayerId });
    if (typeof ui !== 'undefined' && ui.notifications?.warn) ui.notifications.warn(msg);
    return { error: 'deity_not_found', message: msg };
  }

  // 2b. Usage gate: charges at 0, or a consumable already used up, asks for a Rule Break and records it on the card.
  let usageFlags = {};
  if (hasCharges ? currentCharges <= 0 : (spendsQuantity && currentQty <= 0)) {
    const reason = hasCharges ? `"${itemName}" has no charges remaining.` : `"${itemName}" has already been used up.`;
    const verdict = await confirmRuleBreak({
      title: 'Rule Break Confirmation',
      message: `${reason} Use it anyway as a Rule Break?`,
      reason,
      options
    });
    if (!verdict.confirmed) {
      if (verdict.refusal !== RULE_BREAK_REFUSALS.CANCELLED && typeof ui !== 'undefined' && ui.notifications?.warn) ui.notifications.warn(reason);
      return { error: 'depleted', message: reason };
    }
    usageFlags = { ruleBreak: true, usageRuleBreak: true };
  } else if (actor) {
    // A unit or charge a Contingency holds back asks its own Rule Break (one question per use: not after the used-up one).
    const held = await gateHeldUnits(actor, item, { spend, options });
    if (!held.proceed) return { error: 'held_cancelled', message: `"${itemName}" was not used.` };
    if (held.ruleBreak) usageFlags = { ...held.flags };
  }
  // A use that already asked about its units is not asked again about its held daily uses.
  const cooldownOptions = usageFlags.ruleBreak ? { ...options, heldChecked: true } : options;

  // 2c. Cooldown gate (3.12c): on cooldown asks for a Rule Break; the record is written when the use goes ahead,
  // whether or not the item has outcomes. Items with no owner carry no record.
  const cooldownGate = actor ? await gateItemCooldown(actor, item, { options: cooldownOptions }) : { proceed: true, flags: {}, commit: async () => {} };
  if (!cooldownGate.proceed) return { error: 'cooldown_cancelled', message: `"${itemName}" is on cooldown.` };
  // A coat-only use spreads the poison on a weapon: nobody drinks it, so no recipient, no pour, and no Potion Sickness (core p. 99
  // limits consuming a potion).
  const { coatRows, coatOnly } = coatRowsOf(sys.outcomes);
  // Potion rules (9.8): who takes it, then Potion Sickness and the lifetime limit ask before anything is spent.
  const recipient = actor && !coatOnly ? (options.recipient ?? await askPotionRecipient(actor, item, options)) : null;
  const potionGate = actor && !coatOnly
    ? await gatePotionUse(actor, item, { recipient, options, outcomes: Array.isArray(sys.outcomes) ? sys.outcomes : [] })
    : POTION_GATE_CLEAR;
  if (!potionGate.proceed) return { error: 'potion_cancelled', message: `"${itemName}" was not used.` };
  // A pour into a crawler this user does not own is run by the GM from the two uuids.
  const poured = coatOnly ? null : await pourThroughGm(item, recipient, { sickness: potionGate.sickness ?? null });
  if (poured) return poured;
  // The lifetime kinds the use applied; a random outcome narrows it to the one rolled.
  let potionKinds = lifetimeKindsOf(sys.outcomes);
  // False when nothing was spent: a light source could not be lit (no token on the viewed scene), or every enchantment
  // the use tried was refused. The card's remaining count reads it.
  let unitSpent = true;
  const consumeItemUse = async () => {
    // A used light (torch) burns on as its own token whether or not this use deletes the stack: light it first, flagged
    // `consumed`, so the delete trigger leaves it alone (3.16c, Q128 a). Nothing lit, nothing taken.
    if (actor && emitsLight(item) && !(await igniteLight(actor, item, { consumed: true }))) {
      unitSpent = false;
      return;
    }
    await cooldownGate.commit();
    await potionGate.commit(potionKinds);
    if (prayerDeity) await addKnownDeity(actor, prayerDeity, { via: 'scroll' });
    // The last unit of a consumable leaves its used form; a consumed light leaves it when the light ends (3.76 B3).
    const unit = { quantity: currentQty, leaveForm: !(actor && emitsLight(item)) };
    if (coatOnly && usage === 'consumable') {
      // A coat takes the whole potion (core p. 227): the unit goes whatever its charges, and units left start full.
      await spendConsumableUnit(item, actor, { ...unit, refillCharges: hasCharges });
    } else if (hasCharges) {
      const next = Math.max(0, currentCharges - 1);
      if (usage === 'consumable' && next === 0) {
        // A multi-dose consumable took its last dose: one unit becomes its used form, and any units left start full.
        await spendConsumableUnit(item, actor, { ...unit, refillCharges: true });
      } else {
        await item.update({ 'system.charges.value': next });
      }
    } else if (spendsQuantity && currentQty > 0) {
      await spendConsumableUnit(item, actor, unit);
    }
  };

  // A potion taken too soon (10.77): used up with no effect and Poisoned; no picker, outcome, roll or activation use.
  if (potionGate.wasted) {
    await consumeItemUse();
    const message = wastedPotionText({ pourer: actor, consumer: potionGate.consumer, item: itemName });
    await ChatMessage.create(withFlags({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: `<div class="cog-chat-card cog-item-card"><p>${escapeAttr(message)}</p></div>`
    }, { ...cooldownGate.flags, ...usageFlags, ...zeroZoneGate.flags, ...actionBlockGate.flags, ...potionGate.flags }), cardMessageOptions(actor));
    return { wasted: true, message };
  }
  // A `recharge` outcome refills one of the user's own items: the user picks it now, before anything is spent. A
  // cancelled pick ends the use; nothing able to take a recharge asks whether to use it anyway (no effect, no Rule Break).
  const rechargeRows = (Array.isArray(sys.outcomes) ? sys.outcomes : []).filter((o) => String(o?.type || '').toLowerCase().trim() === RECHARGE_OUTCOME);
  let recharge = null;
  if (actor && rechargeRows.length) {
    recharge = await pickRechargeTarget(actor, item, { rows: rechargeRows, options });
    if (recharge.cancelled) return { error: 'recharge_cancelled', message: `"${itemName}" was not used.` };
  }
  // An `enchant_item` outcome upgrades one equipped item: the user picks it now, before anything is spent (a buff-activation use included). A cancelled
  // pick ends the use with nothing spent. With nothing equipped the unit is spent and nothing is applied (wasted below).
  const enchantOutcomes = (Array.isArray(sys.outcomes) ? sys.outcomes : []).filter((o) => String(o?.type || '').toLowerCase().trim() === ENCHANT_ITEM_OUTCOME);
  let enchantTarget = null;
  let enchantRuleBreak = false;
  const nothingEquipped = enchantOutcomes.length > 0
    && ![...(actor?.items ?? [])].some((i) => i.type === 'gear' && i.system?.equipped === true);
  if (enchantOutcomes.length && !nothingEquipped) {
    const equipped = [...(actor?.items ?? [])].filter((i) => i.type === 'gear' && i.system?.equipped === true);
    const fitQuery = enchantTargetQuery(enchantOutcomes);
    if (fitQuery) {
      // The row names the gear it fits (12.43i): fitting gear first, a pick outside it a Rule Break.
      const picked = await pickEnchantTarget(actor, equipped, fitQuery, { itemName, options });
      if (picked.declined) return { error: 'enchant_cancelled', message: `"${itemName}" was not used.` };
      enchantTarget = picked.item;
      enchantRuleBreak = picked.ruleBreak;
    } else {
      enchantTarget = await pickOwnedItem(actor, {
        candidates: equipped.map((item) => ({ item })),
        title: itemName,
        label: 'Item to enchant',
        okLabel: 'Enchant'
      });
    }
    if (!enchantTarget) return { error: 'no_enchant_target', message: `"${itemName}" needs an equipped item to enchant. It was not used.` };
  }

  // A `coat_weapon` outcome coats one of the user's weapons: the weapon is picked (or handed in as `options.coatTarget`) and a coat
  // outside the book asks one Rule Break, before anything is spent. A cancelled pick or a declined prompt ends the use.
  let coat = {};
  if (actor && coatRows.length) {
    const coatTarget = options.coatTarget ?? await pickOwnedItem(actor, {
      candidates: coatTargetsOf(actor).map((weapon) => ({ item: weapon })),
      title: itemName,
      label: coatText('COG.WeaponCoat.PickLabel'),
      okLabel: coatText('COG.WeaponCoat.PickOk')
    });
    if (!coatTarget) return { error: 'no_coat_target', message: `"${itemName}" needs a weapon to coat. It was not used.` };
    const verdict = await confirmCoat(coatTarget, { actor, potion: item, partDose: hasCharges && currentCharges < Number(sys.charges.max), options });
    if (!verdict.proceed) return { error: 'coat_cancelled', message: `"${itemName}" was not used.` };
    coat = { coatTarget, coatRuleBreak: verdict.ruleBreak };
  }

  // Rows meant for one kind of target (12.43b): the target's tags pick the rows; off-target asks a Rule Break before anything is spent.
  const targetGate = await gateOutcomeTarget(actor, item, sys.outcomes, { recipient, options });
  if (!targetGate.proceed) return { error: 'target_cancelled', message: `"${itemName}" was not used.` };

  if (actor) await spendActivationUses(actor, [item]);
  const gateFlags = { ...cooldownGate.flags, ...usageFlags, ...(recharge?.ruleBreak ? { ruleBreak: true, rechargeRuleBreak: true } : {}), ...zeroZoneGate.flags, ...actionBlockGate.flags, ...potionGate.flags, ...targetGate.flags, ...(enchantRuleBreak ? { ruleBreak: true, enchantRuleBreak: true } : {}), ...(coat.coatRuleBreak ? { ruleBreak: true, coatRuleBreak: true } : {}) };
  // A confirmed Rule Break (no charges, used up, on cooldown) shows on the card like every other Rule Break card.
  const ruleBreakBadge = gateFlags.ruleBreak ? ` ${ruleBreakBadgeHtml()}` : '';

  // Nothing equipped to enchant: the unit is gone, nothing is applied, and the card says so.
  if (nothingEquipped) {
    await consumeItemUse();
    await ChatMessage.create(withFlags({
      speaker: actor ? ChatMessage.getSpeaker({ actor }) : undefined,
      content: `<div class="cog-chat-card cog-item-card"><p>${escapeAttr(wastedScrollText(actor?.name ?? 'Someone', itemName))}</p></div>`
    }, { ...gateFlags, wastedEnchant: true }), cardMessageOptions(actor));
    return { wasted: true, message: wastedScrollText(actor?.name ?? 'Someone', itemName) };
  }

  /** The "remaining" line of a card: charges for a counter, the stack for a consumable, nothing to count for the rest. */
  const remainingLabel = () => {
    const taken = unitSpent ? 1 : 0;
    if (hasCharges && coatOnly && usage === 'consumable' && unitSpent) return `<strong>Remaining Charges:</strong> ${currentQty > 1 ? escapeAttr(sys.charges.max) : 0} / ${escapeAttr(sys.charges.max)}`;
    if (hasCharges) return `<strong>Remaining Charges:</strong> ${Math.max(0, currentCharges - taken)} / ${escapeAttr(sys.charges.max)}`;
    if (spendsQuantity) return `<strong>Remaining Uses:</strong> ${Math.max(0, currentQty - taken)}`;
    return `<strong>${escapeAttr(usageLabel(usage))}</strong>`;
  };

  // 3. Multi-Outcome Logic
  const outcomes = targetGate.rows;
  let executionMode = String(sys.executionMode || '').toLowerCase().trim();
  if (!executionMode) {
    executionMode = isScratch ? 'random' : (outcomes.length > 0 ? 'all' : 'none');
  }

  if (outcomes.length > 0) {
    // --- RANDOM SELECTION MODE (Scratch-Off / Gamble) ---
    if (executionMode === 'random') {
      const totalWeight = outcomeWeightTotal(outcomes);
      let rollVal;
      if (typeof Roll !== 'undefined') {
        const rollObj = await (new Roll(`1d${totalWeight}`)).evaluate();
        rollVal = rollObj.total;
      } else {
        rollVal = Math.floor(Math.random() * totalWeight) + 1;
      }

      let runningWeight = 0;
      let chosenOutcome = outcomes[0];
      for (const out of outcomes) {
        runningWeight += outcomeWeight(out);
        if (rollVal <= runningWeight) {
          chosenOutcome = out;
          break;
        }
      }

      // Read before the use can delete the item; only the rolled outcome's effect is described (3.71)
      const summaryHtml = await outcomeCardSummary(item, actor, [chosenOutcome]);
      // Consume only once the outcome resolved: a cast that throws leaves the scroll in the pack.
      potionKinds = lifetimeKindsOf([chosenOutcome]);
      // Destructured: each field the card prints is read by name, so the escaping rail can follow `outcomeHtml` to its builder.
      const {
        outcomeHtml, isDamageCard, evaluatedDmg, damageType, healBars, healAmount, buff, debuff, targetActor,
        enchantAttempts, enchantApplied, enchantDestroyed
      } = await resolveSingleOutcome(chosenOutcome, actor, item, false, { enchantTarget, recipient, recharge, targets: options.targets, ...coat });
      // A refused or cancelled enchantment keeps the unit; a destroyed item still spends the scroll (the book's roll).
      if (enchantWasRefused({ enchantAttempts, enchantApplied, enchantDestroyed })) unitSpent = false;
      else await consumeItemUse();
      const remainingUsesLabel = remainingLabel();

      const cardHtml = `
        <div class="cog-chat-card cog-item-card ${isDamageCard ? 'cog-damage-card' : ''} cog-scratchoff-card"
          data-attacker-uuid="${escapeAttr(actor?.uuid || '')}"
          data-item-name="${escapeAttr(itemName)}"
          data-damage-value="${escapeAttr(evaluatedDmg)}"
          data-damage-type="${escapeAttr(damageType || '')}"
          data-target-uuid="${escapeAttr(targetActor?.uuid || '')}"
          style="font-family: var(--font-primary, sans-serif);">
          <div class="cog-chat-card-header" style="display: flex; align-items: center; gap: 8px; border-bottom: 2px solid var(--cog-magic); padding-bottom: 4px; margin-bottom: 6px;">
            <img class="cog-bg-icon-box" src="${escapeAttr(item.img || 'icons/svg/item-bag.svg')}" style="width: 34px; height: 34px; border: 1px solid var(--cog-border-strong); border-radius: 4px;" />
            <div>
              <h3 class="cog-text-strong" style="margin: 0; font-size: 15px; font-weight: bold;">${escapeAttr(itemName)}${ruleBreakBadge}</h3>
              <span class="cog-text-magic" style="font-size: 11px; text-transform: uppercase; font-weight: bold;">
                <i class="fa-solid fa-ticket"></i> Random Result
              </span>
            </div>
          </div>
          <div class="cog-text-muted" style="display: flex; justify-content: space-between; font-size: 11px; margin-bottom: 4px;">
            <span>${remainingUsesLabel}</span>
            ${hasCooldown(sys) ? `<span><strong>Limit:</strong> ${escapeAttr(cooldownLabel(sys))}</span>` : ''}
          </div>
          ${outcomeHtml}
          ${summaryHtml}
        </div>
      `;

      return ChatMessage.create(withFlags({
        speaker: actor ? ChatMessage.getSpeaker({ actor }) : undefined,
        content: cardHtml
      }, {
        ...gateFlags,
        outcome: chosenOutcome,
        roll: rollVal,
        damage: evaluatedDmg,
        healBars,
        healAmount,
        buff,
        debuff,
        targetId: targetActor?.id || null
      }), cardMessageOptions(actor));
    }

    // --- ALL EFFECTS MODE (Guaranteed Consumable / Potion Combo / Activated Gear) ---
    const summaryHtml = await outcomeCardSummary(item, actor, outcomes);
    const outcomeHtmls = [];
    const appliedResults = [];
    let totalHealBars = 0;
    let totalDmg = 0;

    for (const out of outcomes) {
      const {
        outcomeHtml, evaluatedDmg, damageType, healAmount, healBars, buff, debuff, isDamageCard, targetActor, targetName,
        enchantAttempts, enchantApplied, enchantDestroyed
      } = await resolveSingleOutcome(out, actor, item, true, { enchantTarget, recipient, recharge, targets: options.targets, ...coat });
      outcomeHtmls.push(outcomeHtml);
      // The stored result keeps every field the outcome resolver returned.
      appliedResults.push({
        outcomeHtml, evaluatedDmg, damageType, healAmount, healBars, buff, debuff, isDamageCard, targetActor, targetName,
        enchantAttempts, enchantApplied, enchantDestroyed
      });
      totalHealBars += healBars || 0;
      totalDmg += evaluatedDmg || 0;
    }
    // Spent unless every enchantment the use tried was refused or cancelled (nothing applied, nothing destroyed).
    const enchantTried = appliedResults.filter((r) => r.enchantAttempts > 0);
    const nothingTaken = enchantTried.length > 0 && enchantTried.every(enchantWasRefused)
      && enchantTried.length === appliedResults.length;
    if (nothingTaken) unitSpent = false;
    else await consumeItemUse();

    const remainingUsesLabel = remainingLabel();

    const headerColor = item.type === 'gear' ? 'var(--cog-accent)' : (lootType === 'wand' ? 'var(--cog-magic)' : 'var(--cog-success)');
    const headerTitle = item.type === 'gear' ? 'Activated Gear' : (lootType === 'wand' ? 'Wand Activated' : (lootType === 'scroll' ? 'Scroll Used' : 'Consumable Used'));
    const headerIcon = item.type === 'gear' ? 'fa-shield-halved' : (lootType === 'wand' ? 'fa-wand-magic-sparkles' : (lootType === 'scroll' ? 'fa-scroll' : 'fa-flask'));

    const multiCardHtml = `
      <div class="cog-chat-card cog-item-card cog-multi-effect-card ${totalDmg > 0 ? 'cog-damage-card' : ''}"
        data-attacker-uuid="${escapeAttr(actor?.uuid || '')}"
        data-item-name="${escapeAttr(itemName)}"
        data-damage-value="${escapeAttr(totalDmg)}"
        style="font-family: var(--font-primary, sans-serif);">
        <div class="cog-chat-card-header" style="display: flex; align-items: center; gap: 8px; border-bottom: 2px solid ${headerColor}; padding-bottom: 4px; margin-bottom: 6px;">
          <img class="cog-bg-icon-box" src="${escapeAttr(item.img || (lootType === 'wand' ? 'icons/svg/aura.svg' : (lootType === 'scroll' ? 'icons/svg/book.svg' : 'icons/svg/item-bag.svg')))}" style="width: 34px; height: 34px; border: 1px solid var(--cog-border-strong); border-radius: 4px;" />
          <div>
            <h3 class="cog-text-strong" style="margin: 0; font-size: 15px; font-weight: bold;">${escapeAttr(itemName)}${ruleBreakBadge}</h3>
            <span class="cog-fg-dyn" style="--cog-fg-dyn: ${headerColor}; font-size: 11px; text-transform: uppercase; font-weight: bold;">
              <i class="fa-solid ${headerIcon}"></i> ${headerTitle} (${outcomes.length} Effect${outcomes.length > 1 ? 's' : ''})
            </span>
          </div>
        </div>
        <div class="cog-text-muted" style="display: flex; justify-content: space-between; font-size: 11px; margin-bottom: 4px;">
          <span>${remainingUsesLabel}</span>
          ${hasCooldown(sys) ? `<span><strong>Limit:</strong> ${escapeAttr(cooldownLabel(sys))}</span>` : ''}
        </div>
        ${sys.notes ? `<p class="cog-text-secondary" style="margin: 3px 0 6px 0; font-size: 11px;">${escapeAttr(sys.notes)}</p>` : ''}
        <div class="cog-outcomes-container" style="display: flex; flex-direction: column; gap: 4px;">
          ${outcomeHtmls.join('')}
        </div>
        ${summaryHtml}
        ${useCardAreaHtml(actor, item)}
      </div>
    `;

    return ChatMessage.create(withFlags({
      speaker: actor ? ChatMessage.getSpeaker({ actor }) : undefined,
      content: multiCardHtml
    }, {
      ...gateFlags,
      executionMode: 'all',
      itemType: item.type,
      lootType: sys.lootType,
      outcomes: outcomes,
      totalHealBars,
      totalDmg,
      results: appliedResults
    }), cardMessageOptions(actor));
  }

  // 4. Scrolls, Wands, & Direct Spell Consumables (without explicit outcome array)
  if (sys.spellIdentifier) {
    const match = spellByIdentifier(actor, sys.spellIdentifier);
    const scrollRank = scrollCastOptions(item);

    if (match) {
      await consumeItemUse();
      if (actor && typeof actor.rollSpell === 'function') {
        return actor.rollSpell(match, {
          zeroZoneChecked: true,
          freeCast: true,
          originItem: item,
          isConsumable: true,
          isItemEffect: true,
          itemRuleBreak: gateFlags.ruleBreak === true,
          ...scrollRank
        });
      }
      return rollSpellCard(match, {
        freeCast: true,
        originItem: item,
        isConsumable: true,
        isItemEffect: true,
        ...scrollRank
      });
    }
  }

  // 5. A plain consumable (no outcomes, no spell): the generic used-item card.
  const plainSummaryHtml = await cardSummary(item, CARD_PROFILES.use, { actor });
  await consumeItemUse();

  const remainingUsesLabel = hasCharges || !spendsQuantity
    ? remainingLabel()
    : (currentQty > 1 ? `<strong>Remaining Quantity:</strong> ${currentQty - 1}` : '<em>Last consumable used.</em>');
  const plainTitle = spendsQuantity ? 'Used Consumable' : (item.type === 'gear' ? 'Activated Gear' : 'Item Used');

  return ChatMessage.create(withFlags({
    speaker: actor ? ChatMessage.getSpeaker({ actor }) : undefined,
    content: `
      <div class="cog-chat-card cog-item-card" style="font-family: var(--font-primary, sans-serif);">
        <div class="cog-chat-card-header" style="display: flex; align-items: center; gap: 8px; border-bottom: 2px solid var(--cog-info); padding-bottom: 4px; margin-bottom: 6px;">
          <img class="cog-bg-icon-box" src="${escapeAttr(item.img || 'icons/svg/item-bag.svg')}" style="width: 32px; height: 32px; border: 1px solid var(--cog-border-strong); border-radius: 4px;" />
          <div>
            <h3 class="cog-text-strong" style="margin: 0; font-size: 15px; font-weight: bold;">${escapeAttr(itemName)}${ruleBreakBadge}</h3>
            <span class="cog-text-info" style="font-size: 11px; text-transform: uppercase; font-weight: bold;">${plainTitle}</span>
          </div>
        </div>
        <p style="margin: 2px 0; font-size: 12px;">${remainingUsesLabel}</p>
        ${sys.notes ? `<p style="margin: 4px 0; font-size: 12px;">${escapeAttr(sys.notes)}</p>` : ''}
        ${sys.description ? `<div style="font-size: 12px; margin-top: 4px;">${trustedHtml(item.system.description)}</div>` : ''}
        ${plainSummaryHtml}
        ${useCardAreaHtml(actor, item)}
      </div>
    `
  }, { ...gateFlags }), cardMessageOptions(actor));
}
