import { htmlSnippet } from '../../utils/ui/html-snippet.mjs';
import { resolveInterception, renderInterceptionHtml, interruptCardHtml, findActorToken } from '../../utils/combat/interrupts.mjs';
import { CORE_INTERRUPTS } from '../../data/core-interrupts.mjs';
import { buildRollContext } from '../../utils/roll/roll-context.mjs';
import { computeManaCost } from '../../utils/roll/narrow-modifiers.mjs';
import {
  isPotion, isHealingItem, isInterruptItem, isFreeInterruptItem, getFreeInterruptRankBreak, getTagsOf, getInterruptTriggersFromTags, getInterceptModeFromTags, getInterruptRange, getInterruptEffects, TOUCH_REACH_FEET, NOT_VS_AREA_TAG, INTERRUPT_RANGE_FROM
} from '../../utils/tag/tag-mechanics.mjs';
import { combatantOfActor } from '../combat/combatants.mjs';
import { recordInterceptionOnDeclaration } from '../combat-declarations.mjs';
import { withFlags } from '../../utils/flags.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { gateUseInterrupt } from './cooldown-gate.mjs';
import { actionBlockApplies, actionBlockLines } from './action-block.mjs';
import { skillUseStandIns } from '../../utils/skill/skill-use.mjs';
import { workingGear } from '../../utils/effects/gear-suppression.mjs';
import { bodyReachFeet } from '../../utils/attack/creature-reach.mjs';

const INTERRUPT_ITEM_TYPES = ['spell', 'skill', 'gear', 'attack'];

/** Range of a built-in interrupt entry (no rank breaks); a range of 0 is touch, `touchFeet` long (the bearer's body reach). */
function getRangeOf(interrupt, touchFeet = TOUCH_REACH_FEET) {
  // A built-in without an interrupt block (Evade, Intervene) has no distance limit.
  const unlimited = !interrupt || interrupt.unlimited === true;
  const base = Math.max(0, Number(interrupt?.range) || 0);
  return {
    feet: unlimited ? 0 : base,
    unlimited,
    reach: unlimited ? null : (base === 0 ? touchFeet : base),
    from: INTERRUPT_RANGE_FROM.includes(interrupt?.rangeFrom) ? interrupt.rangeFrom : 'defender'
  };
}

/** Trigger/mode fields shared by built-in and owned interrupts. */
function describeInterrupt(tagSet, range, effects = null) {
  const triggers = getInterruptTriggersFromTags(tagSet);
  return {
    drBonus: effects?.drBonus ?? 0,
    ignoreDebuffs: effects?.ignoreDebuffs === true,
    triggers: triggers.map(t => t.id),
    trigger: triggers[0].id,
    triggerLabel: triggers[0].label,
    interceptMode: getInterceptModeFromTags(tagSet),
    notVsArea: tagSet.has(NOT_VS_AREA_TAG),
    range
  };
}

/** The trigger ids a healing potion is offered on: the holder when attacked (`any`) and an attacked ally. */
const POTION_TRIGGER_IDS = Object.freeze(['any', 'on_ally_attack']);

/** The Interrupt list entry of a healing potion the actor holds. */
function potionInterrupt(actor, item, { hasBudgetRemaining, touchFeet }) {
  const units = Number(item.system?.quantity);
  let canUse = true;
  let reasonCannotUse = null;
  if (!hasBudgetRemaining) {
    canUse = false;
    reasonCannotUse = 'Action budget depleted';
  } else if (Number.isFinite(units) && units <= 0) {
    canUse = false;
    reasonCannotUse = 'None left';
  } else if (actionBlockApplies(actor, 'item')) {
    canUse = false;
    reasonCannotUse = actionBlockLines(actor, 'item').join('; ');
  }
  return {
    id: `item:${item.id || item._id}`,
    itemId: item.id || item._id,
    name: item.name,
    item,
    type: 'loot',
    category: 'defensive',
    icon: item.img || 'fa-solid fa-flask',
    isFree: false,
    actionCost: 1,
    costDesc: '1 Action',
    manaCost: 0,
    drBonus: 0,
    ignoreDebuffs: false,
    triggers: [...POTION_TRIGGER_IDS],
    trigger: 'any',
    triggerLabel: 'Anytime',
    interceptMode: null,
    notVsArea: false,
    range: { feet: 0, from: 'defender', unlimited: false, reach: touchFeet },
    description: item.system?.notes || htmlSnippet(item.system?.description),
    canUse,
    reasonCannotUse
  };
}

/**
 * Discover and evaluate all available Interrupts for this actor.
 * Includes built-in core interrupts (src/data/core-interrupts.mjs),
 * owned spells tagged or typed as Interrupts,
 * owned skills with Interrupt checkType, tags, or techniques,
 * and rank milestone free-interrupt perks.
 * 
 * @param {object} [options={}]
 * @param {number|null} [options.actionsSpent=null]
 * @param {number|null} [options.actionsMax=null]
 * @param {boolean} [options.evadeCovered] the round's Evade Action is already spent, so Evade is free (core pp. 81, 90);
 *   left out, it is read from the active combat
 * @returns {Array<object>}
 */
export function getAvailableInterrupts(actor, options = {}) {
  const list = [];
  const touchFeet = bodyReachFeet(actor);
  const currentMana = Number(actor.system?.attributes?.mana?.value ?? actor.system?.attributes?.mp?.value ?? 0);

  // Evaluate action budget if passed or fallback
  let actionsSpent = Number(options.actionsSpent);
  let actionsMax = Number(options.actionsMax);
  let evadeCovered = options.evadeCovered === true;
  const deriveEvade = options.evadeCovered === undefined;
  if (isNaN(actionsSpent) || isNaN(actionsMax) || deriveEvade) {
    // Check active combat
    const combat = globalThis.game?.combat;
    if (combat && typeof combat.getCombatantActions === 'function') {
      const c = combatantOfActor(combat, actor);
      if (c) {
        if (isNaN(actionsSpent) || isNaN(actionsMax)) {
          const ca = combat.getCombatantActions(c);
          actionsSpent = ca.spent ?? 0;
          actionsMax = ca.max ?? 2;
        }
        if (deriveEvade) evadeCovered = combat.hasEvadeAction?.(c) === true;
      }
    }
  }
  const hasBudgetRemaining = isNaN(actionsSpent) || isNaN(actionsMax) ? true : (actionsSpent < actionsMax);

  const owned = [];

  // 1. Owned Items (Skills, Spells, Gear)
  const allItems = Array.from(actor.items ?? []);
  // The uses a `skill_use` grant row gives (the Night Elf's shadow Taunt): taken when their bearer is attacked
  const gear = workingGear(actor, allItems.filter((i) => i?.type === 'gear'), 'grantedAbilities');
  const grantedUses = skillUseStandIns(actor, gear.filter((g) => g.system?.equipped));

  for (const item of [...allItems, ...grantedUses]) {
    if (!item || !item.system) continue;
    const sys = item.system;
    const type = item.type;
    if (!INTERRUPT_ITEM_TYPES.includes(type) || !isInterruptItem(item)) continue;

    const isFree = isFreeInterruptItem(item);
    const freeBreak = isFree ? getFreeInterruptRankBreak(item) : null;
    const freeNote = freeBreak ? (freeBreak.data.notes || 'Free Interrupt perk') : '';

    // Action and resource costs
    const actionCost = isFree ? 0 : 1;
    const manaCost = type === 'spell'
      ? computeManaCost(actor, Number(sys.manaCost) || 0, buildRollContext({ actor, phase: 'manaCost', item, other: null })).cost
      : 0;
    let costDesc = isFree ? 'Free (0 Actions)' : '1 Action';
    if (manaCost > 0) costDesc += ` + ${manaCost} MP`;

    const itemTags = getTagsOf(item);
    const interruptInfo = describeInterrupt(itemTags, getInterruptRange(item, { touchFeet }), getInterruptEffects(item));

    // Affordability
    let canUse = true;
    let reasonCannotUse = null;

    if (!isFree && !hasBudgetRemaining) {
      canUse = false;
      reasonCannotUse = 'Action budget depleted';
    } else if (manaCost > 0 && currentMana < manaCost) {
      canUse = false;
      reasonCannotUse = `Insufficient Mana (${currentMana}/${manaCost} MP)`;
    }

    const icon = item.img || (type === 'spell' ? 'fa-solid fa-wand-magic-sparkles' : 'fa-solid fa-bolt');

    // A use is the bearer's own: offered when the bearer is attacked (`any`), whatever trigger the Skill itself names
    const asUse = item.isSkillUse === true ? { triggers: ['any'], trigger: 'any', triggerLabel: 'Anytime' } : {};
    owned.push({
      id: `item:${item.id || item._id}`,
      itemId: item.id || item._id,
      name: item.name,
      item,
      type,
      category: type === 'spell' ? 'tactical' : (sys.isAttack ? 'damage' : 'defensive'),
      icon,
      isFree,
      actionCost,
      costDesc,
      manaCost,
      ...interruptInfo,
      ...asUse,
      description: freeNote || sys.notes || htmlSnippet(sys.description),
      canUse,
      reasonCannotUse
    });
  }

  // 1b. A healing potion is an Interrupt (9.8 D5): taken by its holder when they are attacked, or poured into an attacked ally in touch reach.
  for (const item of allItems) {
    if (item?.type !== 'loot' || !isPotion(item) || !isHealingItem(item)) continue;
    owned.push(potionInterrupt(actor, item, { hasBudgetRemaining, touchFeet }));
  }

  // 2. Built-in core interrupts (data in core-interrupts.mjs)
  const budgetReason = hasBudgetRemaining ? null : 'Action budget depleted';
  for (const core of CORE_INTERRUPTS) {
    // Evade is free once the round's Evade Action is spent (core pp. 81, 90); every other entry costs an Action
    const free = core.id === 'evade' && evadeCovered;
    list.push({
      id: core.id,
      name: core.name,
      type: 'action',
      category: core.category,
      icon: core.icon,
      isFree: free,
      actionCost: free ? 0 : 1,
      costDesc: free ? 'Free (0 Actions)' : '1 Action',
      ...describeInterrupt(new Set(core.tags), getRangeOf(core.interrupt, touchFeet)),
      description: core.description,
      canUse: free || hasBudgetRemaining,
      reasonCannotUse: free ? null : budgetReason
    });
  }

  return [...list, ...owned];
}

/**
 * Execute an Interrupt action directly on this actor.
 * If in active combat, routes through combat.triggerInterrupt to manage round budget.
 * Otherwise executes standalone, updating stances and generating a chat card.
 * @param {string|object} interruptOrId
 * @param {object} [options={}]
 * @returns {Promise<object>}
 */
export async function triggerInterrupt(actor, interruptOrId, options = {}) {
  // If active combat exists, check if this actor is a combatant
  const combat = globalThis.game?.combat;
  if (combat && typeof combat.triggerInterrupt === 'function') {
    const c = combatantOfActor(combat, actor);
    if (c) {
      return await combat.triggerInterrupt(c.id, interruptOrId, options);
    }
  }

  // Standalone execution outside combat
  let interrupt;
  if (typeof interruptOrId === 'object' && interruptOrId !== null) {
    interrupt = interruptOrId;
  } else {
    const intId = String(interruptOrId).trim();
    const available = getAvailableInterrupts(actor);
    interrupt = available.find(i => i.id === intId || i.itemId === intId || (i.item && (i.item.id === intId || i.item._id === intId))) || null;

    if (!interrupt) {
      interrupt = {
        id: intId,
        name: intId.charAt(0).toUpperCase() + intId.slice(1),
        type: 'action',
        category: 'defensive',
        icon: 'fa-solid fa-bolt',
        isFree: false,
        actionCost: 1,
        costDesc: '1 Action',
        trigger: 'any',
        triggerLabel: 'Anytime',
        description: ''
      };
    }
  }

  const isFree = Boolean(interrupt.isFree || interrupt.actionCost === 0);
  // The cooldown of a use a grant row gives: a spent one asks a Rule Break (declined: nothing is spent)
  const useGate = await gateUseInterrupt(actor, interrupt, options);
  if (!useGate.proceed) return { success: false, declined: true, reason: 'cooldown' };
  // A Skill used as an interrupt is a use of it, in combat or not (combat.triggerInterrupt marks it there).
  if (interrupt.item?.type === 'skill') await actor.markSkillUsed?.(interrupt.item, { reason: 'interrupt' });
  // A healing potion is taken now, so its healing lands before the attack's damage is applied (9.8).
  await interrupt.item?.useAsInterrupt?.(resolveActorByUuid(options.attackContext?.defenderUuid));

  // What the interrupt does to the attack that triggered it (redirect / intercept)
  const interception = resolveInterception({ interrupter: actor, interrupt, attackContext: options.attackContext });
  const interceptionHtml = renderInterceptionHtml(interception, {
    interrupterUuid: actor.uuid,
    interrupterTokenId: findActorToken(actor)?.id ?? ''
  });
  // Post Interrupt Chat Message
  let message = null;
  if (globalThis.ChatMessage?.create) {
    const content = interruptCardHtml(interrupt, actor.name, options.targetName, isFree, 'SPENT 1 ACTION', interceptionHtml);

    message = await globalThis.ChatMessage.create(withFlags({
      speaker: globalThis.ChatMessage.getSpeaker?.({ actor }) || { alias: actor.name },
      content
    }, {
      isInterrupt: true,
      interruptId: interrupt.id,
      isFree,
      actorId: actor.id,
      ...(options.ruleBreak === true ? { ruleBreak: true } : {}),
      ...(interception ? { interception } : {})
    }));
  }

  // A Taunt or Catcher on a declared mob attack moves the attack to the interrupter (3.18), once its card exists: a relayed
  // move is checked against that card.
  await recordInterceptionOnDeclaration(interception, options.attackContext);

  return {
    success: true,
    interrupt,
    isFree,
    message,
    interception
  };
}
