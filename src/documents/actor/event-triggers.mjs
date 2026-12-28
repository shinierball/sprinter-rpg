/**
 * Event triggers: rows of `eventTriggers` on an actor's race, class, equipped gear, buffs and skills that do something when an
 * event happens. The events are a `kill` (lethal damage the actor applied) and a `use` (a posted use card of a skill, attack or
 * spell, `fireUseTriggers`) and a `levelUp` (each Level a crawler gains, `fireLevelUpTriggers`) and an `activate` (the Use of the activated buff the row is on,
 * `useBuffActivation`, fired for that buff's own rows only), and (10.99m) a `hit` and a `bars`
 * crossing of the one hit (`damage-triggers.mjs`); the events are a registry (`row-kinds/trigger-events.mjs`). The row's kind
 * (`heal`, `gold`, `debuff`, `buff`, `check`, `aiFavor`, `healFull`, `manaFull`, `use`, `die`) says what. A `use` or `die` effect
 * is deferred: it runs after every queue the firing held has let go (`runDeferredEffects`).
 * `matchEventTriggers` judges the rows (`evaluateRows`, then each kind's `fire` stage, which only describes the effect) and
 * splits them by the row's limit; `fireEventTriggers` asks a Rule Break for a spent limit, applies the effects, counts the uses
 * (`utils/floor/trigger-usage.mjs`) and posts one chat card.
 *
 * Who writes is the rule kill Popularity follows (`actor-popularity.mjs`): the actor's owner or the GM applies directly; any
 * other client (a player applying damage for a crawler they do not own) asks the GM through the relay. That request names the
 * victim and the damage application, never an amount or a tag: the GM rebuilds the context from the victim's undo record
 * (`killContextOf`, or `damageTriggerContextOf` for a `hit` or `bars`) and refuses a record that is undone, not lethal or
 * already marked (`APPLICATION_MARKS`: the kill's `triggersFired`, the damage events' `damageTriggersFired`).
 * Popularity's Floor 2 rule does not apply: these are not Popularity. Undoing the killing damage does not take back what was given.
 */
import { evaluateRows } from '../../utils/roll/damage-modifiers.mjs';
import { applyRowKind, getRowKind, kindOf } from '../../utils/row-kinds.mjs';
import { isTriggerEvent, triggerEventOf } from '../../utils/row-kinds/trigger-events.mjs';
import { extendContext, buildRollContext, actionTagsOf, parseRollContext } from '../../utils/roll/roll-context.mjs';
import { COG_ROLL_OUTCOMES, extractD20Result, isCriticalFailFace, isCriticalHitFace } from '../session/roll-outcomes.mjs';
import { OUTCOME_TAGS } from '../../data/tag-vocabulary.mjs';
import { applyCondition, applyHealingFull } from './actor-conditions.mjs';
import { die as dieOf } from './dying.mjs';
import { landBuff, gatherBuffRecipients, buffStackState, stackCapText } from './item-buffs.mjs';
import { canWriteActor } from './aura-relay.mjs';
import { pickHealRecipient } from './kill-heal-pick.mjs';
import { findConditionEntry } from '../../content/catalog-lookup.mjs';
import { buffCopyData, buildAppliedBuff } from '../../utils/effects/applied-buff.mjs';
import { buffCardText } from '../../utils/card/buff-card-text.mjs';
import { actingRank } from '../../utils/skill/rank-source.mjs';
import { addAiFavor } from '../../chat/actions/ai-favor-tally.mjs';
import { TRIGGER_USAGE_FLAG, usesSoFar, withUses } from '../../utils/floor/trigger-usage.mjs';
import { readFlag, flagPath, withFlags, writeFlag } from '../../utils/flags.mjs';
import { registerRelayAction, requestRelay } from '../../utils/gm-relay.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { confirmRuleBreak, markRuleBreak } from '../../utils/rule-break.mjs';
import { ruleBreakBadgeHtml, ruleBreakMessageData } from '../../utils/rule-break-visibility.mjs';
import { ownerAndGmIds } from '../../utils/owner-recipients.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { langText } from '../../utils/lang-text.mjs';
import { runKeyed } from '../../utils/keyed-queue.mjs';
import { foundryRng, parseDiceSum, rollDiceSum } from '../../utils/rng.mjs';
import { findDamageUndoRecord, markDamageUndoTriggersFired, markDamageTriggerFired } from '../../utils/damage/damage-undo.mjs';
import { topSlotAddOf } from '../../utils/damage/slot-math.mjs';
import { getHpPerBar } from '../combat-metrics.mjs';
import { contingencyItemOf, contingencyNeedsSetUp, setUpEntryOf } from '../../utils/contingency/contingency-item.mjs';
import { useTriggeredItem, wasUsed } from './triggered-use.mjs';
import { currentTokens, killApplicationPayable, killContextOf, readApplication } from './actor-popularity.mjs';
import { skillStandIn } from '../../utils/skill/skill-stand-in.mjs';
import { AFTER_KILL_CHECK_FLAG } from '../../chat/actions/after-kill-check.mjs';
import { rowSourceLabel, sourceLabel } from '../../utils/effects/row-source-label.mjs';

const FIRE_EVENT_TRIGGERS = 'fireEventTriggers';

/** The event of a Level gained, fired once per Level by `fireLevelUpTriggers`. */
const LEVEL_UP_EVENT = 'levelUp';

/** The event of a check card's outcome, offered on the card (`outcomeEffectOffers`), never fired by itself. */
const CHECK_OUTCOME_EVENT = 'checkOutcome';
/** The effect type of a `use` row (a Contingency): its item is used by itself, after the queue (D7.5). */
const USE_EFFECT = 'use';

/** The check-card flag that records which `checkOutcome` rows landed: `{ '<row key>': { outcome, debuff } }`. */
const OUTCOME_EFFECTS_FLAG = 'outcomeEffects';

/** The flag a chat card of a firing carries. */
const CARD_FLAG = 'eventTriggerCard';

const TEMPLATES = {
  'COG.EventTrigger.Healed': '{label}: healed {slots} {slotWord}',
  'COG.EventTrigger.HealedOthers': '{label}: {names} healed {slots} {slotWord}',
  'COG.EventTrigger.HealBlocked': '{label}: no healing',
  'COG.EventTrigger.HealedFull': '{label}: Health restored to full',
  'COG.EventTrigger.ManaFull': '{label}: Mana restored to full',
  'COG.EventTrigger.Gold': '{label}: +{amount} gold',
  'COG.EventTrigger.AiFavor': '{label}: +{amount} AI Favor',
  'COG.EventTrigger.Debuff': '{label}: you gain {debuff}',
  'COG.EventTrigger.DebuffBlocked': '{label}: {debuff} did not land',
  'COG.EventTrigger.Buff': '{label}: {buff} on {names}',
  'COG.EventTrigger.BuffSkipped': 'skipped {names}',
  'COG.EventTrigger.BuffBlocked': '{label}: {buff} did not land',
  'COG.EventTrigger.BuffAtCap': 'at its cap on {names}',
  'COG.EventTrigger.NotYours': 'not yours to change',
  'COG.EventTrigger.CheckOffer': '{label}: roll {skill}',
  'COG.EventTrigger.CheckButton': 'Roll {skill}',
  'COG.EventTrigger.RuleBreakTitle': 'Trigger Limit',
  'COG.EventTrigger.RuleBreakMessage': '{label} already fired {used} of {limit} times this {scope}. Fire it again as a Rule Break?',
  'COG.EventTrigger.Use': '{label}: uses {item}',
  'COG.EventTrigger.UseNotCarried': '{label}: {item} is not carried',
  'COG.EventTrigger.UseNotSetUp': '{label}: {item} is not set up (its Mana is paid when it is set up)',
  'COG.EventTrigger.UseSpent': '{label}: already fired {used} of {limit} times this {scope}; not used (a Rule Break needs the holder\'s owner or the GM)',
  'COG.EventTrigger.UseRefused': '{label}: {item} was not used ({reason})',
  'COG.EventTrigger.UseDeclined': 'a Rule Break was declined',
  'COG.EventTrigger.Die': '{label}: {actor} dies',
  'COG.EventTrigger.Slot': 'slot',
  'COG.EventTrigger.Slots': 'slots'
};

const t = langText(TEMPLATES);

/**
 * True when the use that fires `event` was itself started by a row (`useTriggeredItem` stamps `options.triggeredBy`): such a
 * use fires no `use` row, so a row naming an item never chains (one press gives the use and at most one triggered use per row,
 * H7-3). Every other kind of row on the event still fires.
 */
const startedByRow = (event, options) => event === 'use' && Boolean(options?.triggeredBy);

/**
 * The rows of `event` on the actor that match `context`, split by their limit. A row with no `oncePer` always fires; one with
 * a limit fires while its count in the current combat or floor is below `limit`, and is `spent` after. Pure given the record.
 * @param {Actor} actor
 * @param {string} event a registered trigger event (`row-kinds/trigger-events.mjs`)
 * @param {{ tags: Iterable<string> }} context the event's RollContext (a kill: the per-target context, the victim as `subject.*`)
 * @param {{ combat: string, floor: string }} tokens the current scope tokens (`currentTokens`)
 * @param {object|null} [record] the actor's stored usage (`triggerUsage`); read from the actor when omitted
 * @param {string} [sourceId] when given, only the rows carried by the source with this id (the buff whose Use fired `activate`)
 * @param {{ skipUse?: boolean }} [opts] `skipUse`: leave the `use` rows out (the use being judged was started by a row)
 * @returns {{ fire: Array<object>, spent: Array<object> }} effect descriptions (`{ type, key, label, oncePer, limit, ... }`); a spent one also carries `used`
 */
function matchEventTriggers(actor, event, context, tokens, record = readFlag(actor, TRIGGER_USAGE_FLAG), sourceId = '', { skipUse = false } = {}) {
  const out = { fire: [], spent: [] };
  if (!actor || !isTriggerEvent(event) || !context?.tags) return out;
  const def = triggerEventOf(event);
  for (const { source, row, key, index } of evaluateRows(actor, 'eventTriggers', context)) {
    if (row.event !== event) continue;
    // an event's own per-row test (a `bars` row fires only when the application crossed its `atBars`)
    if (def.rowMatches && !def.rowMatches(row, context)) continue;
    if (sourceId && source?.id !== sourceId) continue;
    const kind = getRowKind('eventTriggers', kindOf('eventTriggers', row));
    const effects = [];
    applyRowKind('eventTriggers', kind, 'fire', effects, row, { actor, source, context, key, index, label: rowSourceLabel(row, source) || 'Trigger' });
    for (const effect of effects) {
      if (skipUse && effect.type === USE_EFFECT) continue;
      // an event registered `limitable: false` has no limit of its own (a Level gained, a check's outcome, a buff's Use): the row's `oncePer` is ignored for it
      if (!def.limitable) effect.oncePer = '';
      const used = effect.oncePer ? usesSoFar(record, tokens, effect.oncePer, effect.key) : 0;
      if (effect.oncePer && used >= effect.limit) out.spent.push({ ...effect, used });
      else out.fire.push(effect);
    }
  }
  return out;
}

/** The item a buff effect came from: resolved from its uuid, else the user's own item with that uuid. */
function sourceOf(actor, effect) {
  if (!effect.sourceUuid) return null;
  return globalThis.fromUuidSync?.(effect.sourceUuid) ?? Array.from(actor.items ?? []).find((i) => i.uuid === effect.sourceUuid) ?? null;
}

/** A skill or spell row's copy takes its duration from the item, as a use card's copy does; null when the copy keeps the buff's own. */
function copyWithItemDuration(actor, source, effect, rank) {
  if (!['skill', 'spell'].includes(source?.type)) return null;
  return buildAppliedBuff(actor, source, { index: -1, row: { buff: effect.ref } }, { rank, messageId: '' });
}

/** The copy a `buff` effect lands, the item the row is on and the recipients it reaches; null when the catalog has no such buff. */
function buffEffectPlan(actor, effect) {
  const entry = findConditionEntry('buffs', effect.ref);
  if (!entry) return null;
  const source = sourceOf(actor, effect);
  const data = buffCopyData(effect.ref);
  const rank = ['skill', 'spell'].includes(source?.type) ? actingRank(source) : 0;
  if (rank > 0) data.system = { ...data.system, rank };
  let copy = withFlags(data, { appliedBy: { messageId: '', sourceUuid: effect.sourceUuid, sourceName: sourceLabel(source, effect.label), casterUuid: actor.uuid ?? '' } });
  copy = copyWithItemDuration(actor, source, effect, rank) ?? copy;
  return { entry, copy, recipients: effectRecipients(actor, source, effect, { rank: rank || 1, buffData: copy }) };
}

/** The people a `buff` or `heal` effect reaches (`target`, `range`), each with the reasons to doubt them: `gatherBuffRecipients`' recipient half. */
function effectRecipients(actor, source, effect, { rank = 1, buffData } = {}) {
  return gatherBuffRecipients(actor, source, { row: { target: effect.target, range: effect.range } }, { rank, buffData }).recipients;
}

/** The recipients of a plan a row may land on: no reason to doubt them, and this client can write them. */
function landableRecipients(plan) {
  return plan.recipients.filter(({ actor, reasons }) => reasons.length === 0 && canWriteActor(actor)).map(({ actor }) => actor);
}

/**
 * The recipients of a `buff` effect whose stack is at its cap, each with the words of the Rule Break that lands one more.
 */
function buffsAtCap(actor, effect) {
  const plan = buffEffectPlan(actor, effect);
  if (!plan) return [];
  return landableRecipients(plan).flatMap((recipient) => {
    const state = buffStackState(recipient, plan.copy);
    return state?.full ? [stackCapText(recipient, plan.copy, state)] : [];
  });
}

/**
 * A `buff` effect: land the catalog buff on who the row reaches, here. A recipient with a reason to doubt (out of reach, wrong kind or side, immune) or one
 * this client cannot write is skipped and named; a second copy of one the recipient owns is declined, never asked about. A
 * stack at its cap lands one more only when the cap was asked about first (`effect.capConfirmed`, `fireEventTriggers`); else
 * it is declined and named.
 */
async function applyBuffEffect(actor, effect, options) {
  const plan = buffEffectPlan(actor, effect);
  const base = { ...effect, buff: plan?.entry.name ?? findConditionEntry('buffs', effect.ref)?.name ?? effect.ref, landed: [], skipped: [], capped: [] };
  if (!plan) return { ...base, blocked: true };
  for (const { actor: recipient, reasons } of plan.recipients) {
    const doubt = reasons.map((r) => buffCardText(`COG.BuffCard.Reason.${r}`));
    if (!canWriteActor(recipient)) doubt.push(t('COG.EventTrigger.NotYours'));
    if (doubt.length) { base.skipped.push(`${recipient.name} (${doubt.join(', ')})`); continue; }
    const res = await landBuff(recipient, plan.copy, { options: { ...options, interactive: false, capConfirmed: effect.capConfirmed === true } });
    if (res.reason === 'cap') base.capped.push(recipient.name);
    else if (res.action === 'declined') base.skipped.push(recipient.name);
    else base.landed.push(recipient.name);
  }
  return base.landed.length ? base : { ...base, blocked: true };
}
/**
 * A `heal` effect that reaches others (`target` not Self Only): the slots go to each recipient with no reason to doubt them
 * whom this client can write; the rest are named. Nothing is asked of the holder about someone else's no-healing gate.
 */
async function healRecipients(actor, effect, options) {
  const source = sourceOf(actor, effect);
  const healed = [];
  const skipped = [];
  const gathered = gatherBuffRecipients(actor, source, { row: { target: effect.target, range: effect.range } }, { rank: 1 });
  let recipients = gathered.recipients;
  // 12.44 (Questions 4942 b, 4978 a): a row that gathers the user's chosen targets (`target.one`) with no one it could reach (the targets are the killed Mob) asks the holder's owner for a party member
  if (gathered.spec.gather === 'chosen' && !recipients.some(({ reasons }) => reasons.length === 0)) {
    const pick = await pickHealRecipient(actor, effect, { slotWord: t(effect.slots === 1 ? 'COG.EventTrigger.Slot' : 'COG.EventTrigger.Slots'), interactive: options?.interactive });
    if (pick.actor) recipients = [{ actor: pick.actor, reasons: [] }];
    else if (pick.notice) globalThis.ui?.notifications?.warn?.(`Sprinter RPG | ${pick.notice}`);
  }
  for (const { actor: recipient, reasons } of recipients) {
    if (reasons.length || !canWriteActor(recipient)) { skipped.push(recipient.name); continue; }
    const res = await recipient.applyHealingBars?.(effect.slots, { ...options, interactive: false });
    if (res?.blocked) skipped.push(recipient.name);
    else healed.push(recipient.name);
  }
  return healed.length ? { ...effect, healed, skipped } : { ...effect, healed, skipped, blocked: true };
}

/** The slots a `heal` row's dice roll (at least 1), through the injected rng (tests) or Foundry's. */
function rollHealDice(formula, rng = foundryRng()) {
  return Math.max(1, rollDiceSum(rng, parseDiceSum(formula)));
}

/** Writers of the effect types that carry their own (a type with none is handled in `applyEffect`). */
const EFFECT_WRITERS = Object.freeze({
  // a gain while the day's bar is up asks a Rule Break; refused, nothing is written and no line is posted
  async aiFavor(actor, effect, options) {
    return (await addAiFavor(actor, effect.amount, effect.label, options)) ? effect : null;
  },
  // Health to full: a crawler who cannot be healed is asked first; refused, the line says no healing
  async healFull(actor, effect, options) {
    const res = await applyHealingFull(actor, options);
    return res?.blocked ? { ...effect, blocked: true } : effect;
  },
  // Mana to its maximum (never lowered when it stands above it); a holder with no Mana is skipped
  async manaFull(actor, effect) {
    const mana = actor.system?.attributes?.mana;
    if (!mana) return null;
    await actor.update({ 'system.attributes.mana.value': Math.max(Number(mana.value) || 0, Number(mana.max) || 0) });
    return effect;
  },
  // 10.99m (D7.5, B1): a Contingency's use. Inside the queue the item is only found and its set-up checked; the use itself runs
  // after the queue lets go (`runDeferredEffects`), since it fires `use` triggers of its own on this actor's queue. Blocked: not
  // counted, nothing deferred, a card line says why.
  async use(actor, effect) {
    const item = contingencyItemOf(actor, effect.ref);
    if (!item) return { ...effect, item: effect.ref, blocked: true, reason: 'not-carried' };
    const source = actor.items.get(effect.sourceId);
    if (contingencyNeedsSetUp(item) && !(source && setUpEntryOf(actor, source, effect.index))) return { ...effect, item: item.name, blocked: true, reason: 'not-set-up' };
    return { ...effect, item: item.name, itemId: item.id, deferred: true };
  },
  // 10.99m (D7.5, D7.8): the user dies, deferred as a use is (its runner is 10.99f's)
  async die(actor, effect) {
    return { ...effect, actorName: actor.name ?? '', deferred: true };
  }
});

/** The card line of a `use` effect: done, or why not. */
function useLine(effect) {
  const data = { label: effect.label, item: effect.item ?? effect.ref };
  if (effect.reason === 'not-carried') return t('COG.EventTrigger.UseNotCarried', data);
  if (effect.reason === 'not-set-up') return t('COG.EventTrigger.UseNotSetUp', data);
  if (effect.reason === 'spent') return t('COG.EventTrigger.UseSpent', { label: effect.label, used: effect.used, limit: effect.limit, scope: effect.oncePer });
  return t('COG.EventTrigger.Use', data);
}

/** The card line of the effect types that carry their own text. */
const EFFECT_LINES = Object.freeze({
  aiFavor: (effect) => t('COG.EventTrigger.AiFavor', { label: effect.label, amount: effect.amount }),
  healFull: (effect) => t(effect.blocked ? 'COG.EventTrigger.HealBlocked' : 'COG.EventTrigger.HealedFull', { label: effect.label }),
  manaFull: (effect) => t('COG.EventTrigger.ManaFull', { label: effect.label }),
  use: useLine,
  die: (effect) => t('COG.EventTrigger.Die', { label: effect.label, actor: effect.actorName })
});

/** One effect written to the actor. Returns the card line's data, or null when nothing was done (healing refused). */
async function applyEffect(actor, effect, options) {
  if (effect.type === 'heal') {
    // Book item gaps (12.43f): a `dice` row rolls its slots; a row that reaches others heals each who can be, never asking
    const slots = effect.dice ? rollHealDice(effect.dice, options?.rng) : effect.slots;
    if (effect.target) return healRecipients(actor, { ...effect, slots }, options);
    const res = await actor.applyHealingBars?.(slots, options);
    return res?.blocked ? { ...effect, slots, blocked: true } : { ...effect, slots };
  }
  if (effect.type === 'gold') {
    await runKeyed(`gold:${actor.uuid ?? ''}`, async () => {
      await actor.update({ 'system.currency.gold': (Number(actor.system?.currency?.gold) || 0) + effect.amount });
    });
    return effect;
  }
  const write = EFFECT_WRITERS[effect.type];
  if (write) return write(actor, effect, options);
  if (effect.type === 'debuff') {
    // Immunity, the repeat rule and a held secret debuff are applyCondition's: a null means nothing landed on the user
    const landed = await applyCondition(actor, effect.ref, { ...options, source: effect.label });
    return landed ? effect : { ...effect, blocked: true };
  }
  if (effect.type === 'buff') return applyBuffEffect(actor, effect, options);
  // an effect marked `offer` posts a card for the holder to act on instead of writing the actor
  if (effect.offer === true) return offerCheck(actor, effect);
  return null;
}

/**
 * Post the offer of a `check` effect: one card whispered to the holder's owners and the GM with a button that rolls the skill
 * (`crawlerAfterKillCheck`, chat/actions/after-kill-check.mjs). The effect comes back marked `offered`, so the firing's own card carries no line for it.
 */
async function offerCheck(actor, effect) {
  const skillName = skillStandIn(actor, effect.skill)?.name || effect.skill;
  const speaker = globalThis.ChatMessage?.getSpeaker?.({ actor });
  const button = `<button type="button" class="cog-check-offer-btn" data-action="crawlerAfterKillCheck"><i class="fa-solid fa-dice-d20"></i> ${escapeAttr(t('COG.EventTrigger.CheckButton', { skill: skillName }))}</button>`;
  await globalThis.ChatMessage?.create?.(withFlags({
    speaker,
    whisper: ownerAndGmIds(actor),
    content: `<div class="cog-chat-card"><p><i class="fa-solid fa-dice-d20"></i> ${escapeAttr(t('COG.EventTrigger.CheckOffer', { label: effect.label, skill: skillName }))}</p>${button}</div>`
  }, { [AFTER_KILL_CHECK_FLAG]: { actorUuid: actor.uuid ?? '', skill: effect.skill, used: false } }));
  return { ...effect, offered: true };
}

/** The card line text of one effect. */
function textOf(effect) {
  if (effect.type === 'buff') {
    const notes = [
      effect.skipped?.length ? t('COG.EventTrigger.BuffSkipped', { names: effect.skipped.join(', ') }) : '',
      effect.capped?.length ? t('COG.EventTrigger.BuffAtCap', { names: effect.capped.join(', ') }) : ''
    ].filter(Boolean);
    const head = effect.landed?.length
      ? t('COG.EventTrigger.Buff', { label: effect.label, buff: effect.buff, names: effect.landed.join(', ') })
      : t('COG.EventTrigger.BuffBlocked', { label: effect.label, buff: effect.buff });
    return [head, ...notes].join('; ');
  }
  const own = EFFECT_LINES[effect.type];
  if (own) return own(effect);
  if (effect.type === 'debuff') return t(effect.blocked ? 'COG.EventTrigger.DebuffBlocked' : 'COG.EventTrigger.Debuff', { label: effect.label, debuff: findConditionEntry('debuffs', effect.ref)?.name ?? effect.ref });
  if (effect.type === 'heal') {
    if (effect.blocked) return t('COG.EventTrigger.HealBlocked', { label: effect.label });
    const slotWord = t(effect.slots === 1 ? 'COG.EventTrigger.Slot' : 'COG.EventTrigger.Slots');
    if (!effect.healed) return t('COG.EventTrigger.Healed', { label: effect.label, slots: effect.slots, slotWord });
    const head = t('COG.EventTrigger.HealedOthers', { label: effect.label, names: effect.healed.join(', '), slots: effect.slots, slotWord });
    return effect.skipped?.length ? `${head}; ${t('COG.EventTrigger.BuffSkipped', { names: effect.skipped.join(', ') })}` : head;
  }
  return t('COG.EventTrigger.Gold', { label: effect.label, amount: effect.amount });
}

/** The Font Awesome icon of a card line, by the effect's type. */
function iconOf(type) {
  if (type === 'heal' || type === 'healFull') return 'fa-heart';
  if (type === 'manaFull') return 'fa-droplet';
  if (type === 'buff') return 'fa-sparkles';
  if (type === 'aiFavor') return 'fa-hand-holding-heart';
  if (type === 'use') return 'fa-bolt-lightning';
  if (type === 'die') return 'fa-skull';
  return type === 'debuff' ? 'fa-bolt' : 'fa-coins';
}

/** The card's line for one applied effect, escaped. */
function lineOf(effect) {
  const text = textOf(effect);
  const icon = iconOf(effect.type);
  return `<p><i class="fa-solid ${icon}"></i> ${escapeAttr(text)}${effect.ruleBreak ? ` ${ruleBreakBadgeHtml({ cls: '' })}` : ''}</p>`;
}

/**
 * Apply what an event earns: the rows that fire plus the spent rows whose key is in `confirmedKeys` (those carry `ruleBreak`); a
 * buff row whose key is in `capConfirmedKeys` may add a copy past its stack's cap (it carries `ruleBreak` too).
 * One queue per actor, and the usage record is read inside it, so two firings both count. A heal the healing gate refused is
 * neither counted nor paid. Runs on a client that can write the actor (the owner, or the GM through the relay).
 * @returns {Promise<{ fired: Array<object> }>}
 */
function applyEventTriggers(actor, { event, context, confirmedKeys = [], capConfirmedKeys = [], combatId = '', triggeredBy = '', sourceId = '', options = {}, spentUseLines = false }) {
  return runKeyed(`event-triggers:${actor?.uuid ?? ''}`, async () => {
    const tokens = currentTokens(actor, combatId);
    const record = readFlag(actor, TRIGGER_USAGE_FLAG);
    const confirmed = new Set(confirmedKeys);
    const capConfirmed = new Set(capConfirmedKeys);
    const { fire, spent } = matchEventTriggers(actor, event, context, tokens, record, sourceId, { skipUse: startedByRow(event, options) });
    const earned = [...fire, ...spent.filter(e => confirmed.has(e.key)).map(e => ({ ...e, ruleBreak: true }))]
      .map(e => (capConfirmed.has(e.key) ? { ...e, capConfirmed: true, ruleBreak: true } : e));
    const fired = [];
    // a spent `use` row the GM's relay may not confirm (nobody here may ask) is named on the card, not silently dropped (D7.4)
    const refused = spentUseLines ? spent.filter(e => e.type === USE_EFFECT && !confirmed.has(e.key)).map(e => ({ ...e, blocked: true, reason: 'spent' })) : [];
    for (const effect of earned) {
      const done = await applyEffect(actor, effect, options);
      if (done?.blocked) refused.push(done);
      else if (done) fired.push(done);
    }
    const counted = fired.filter(e => e.oncePer).map(e => ({ scope: e.oncePer, key: e.key }));
    if (counted.length) await writeFlag(actor, TRIGGER_USAGE_FLAG, withUses(record, tokens, counted));
    const lines = [...fired.filter(e => !e.offered), ...refused];
    if (lines.length) {
      const anyRuleBreak = lines.some(e => e.ruleBreak);
      const card = withFlags({
        speaker: globalThis.ChatMessage?.getSpeaker?.({ actor }),
        whisper: ownerAndGmIds(actor),
        content: `<div class="cog-chat-card">${lines.map(lineOf).join('')}</div>`
      }, { [CARD_FLAG]: true, ruleBreak: anyRuleBreak, ...(triggeredBy ? { triggeredBy } : {}) });
      await globalThis.ChatMessage?.create?.(anyRuleBreak ? ruleBreakMessageData(card) : card);
    }
    return { fired, deferred: fired.filter(e => e.deferred === true) };
  });
}

/** What a deferred effect does once the event-trigger queue has let go (D7.5, B1). Returns a refusal `{ item, reason }`, or null. */
const DEFERRED_RUNNERS = Object.freeze({
  async use(actor, effect, run) {
    const item = contingencyItemOf(actor, effect.ref);
    if (!item) return { item: effect.item ?? effect.ref, reason: t('COG.EventTrigger.UseNotCarried', { label: effect.label, item: effect.ref }) };
    const result = await useTriggeredItem(actor, item, { trigger: effect, run });
    if (wasUsed(result)) return null;
    return { item: item.name, reason: (typeof result?.message === 'string' && result.message) || t('COG.EventTrigger.UseDeclined') };
  },
  // A self kill (Self Destruct, D7.8): Dead at once with nobody credited, then Health 0 by a plain write (no Dying for any actor
  // type; the option keeps the loss out of temporary bars). A body already Dead is left alone.
  async die(actor) {
    await dieOf(actor, { cause: 'selfDestruct', selfKill: true });
    if ((Number(actor.system?.attributes?.hp?.value) || 0) > 0) await actor.update({ 'system.attributes.hp.value': 0 }, { cogDamageHandled: true });
    return null;
  }
});

/** One whispered line: a deferred use that came back with nothing done (a gate refused it). */
async function postRefusal(actor, effect, refusal) {
  const text = t('COG.EventTrigger.UseRefused', { label: effect.label, item: refusal.item, reason: refusal.reason });
  await globalThis.ChatMessage?.create?.(withFlags({
    speaker: globalThis.ChatMessage?.getSpeaker?.({ actor }),
    whisper: ownerAndGmIds(actor),
    content: `<div class="cog-chat-card"><p><i class="fa-solid ${iconOf(effect.type)}"></i> ${escapeAttr(text)}</p></div>`
  }, { [CARD_FLAG]: true }));
}

/**
 * Run the deferred effects of one firing, one after another, outside every event-trigger and application queue (B1). Only the
 * client that ran `applyEventTriggers` runs them. `run` is `{ interactive, rng }` and nothing else of the event's options (S1).
 */
async function runDeferredEffects(actor, deferred, run = {}) {
  for (const effect of deferred) {
    const runner = DEFERRED_RUNNERS[effect.type];
    if (!runner) continue;
    try {
      const refusal = await runner(actor, effect, run);
      if (refusal) await postRefusal(actor, effect, refusal);
    } catch (err) {
      console.error(`Sprinter RPG | The triggered ${effect.type} of ${effect.label} failed:`, err);
    }
  }
}

/** The options a deferred effect may take from the event's: who answers, and a test's dice. */
const runOptionsOf = (options) => ({
  ...(options?.interactive !== undefined ? { interactive: options.interactive } : {}),
  ...(options?.rng ? { rng: options.rng } : {})
});

/**
 * The Rule Break for a stack at its cap, asked once per `buff` row before anything is written, on the client that may write
 * the holder (never inside the GM's relay, which cannot ask). One question per recipient at its cap; the row's key comes
 * back when every one was confirmed.
 * @returns {Promise<string[]>} the keys of the rows confirmed
 */
async function confirmStackCaps(actor, effects, options) {
  const keys = [];
  for (const effect of effects.filter(e => e.type === 'buff')) {
    const questions = buffsAtCap(actor, effect);
    if (questions.length === 0) continue;
    let all = true;
    for (const text of questions) {
      const res = await confirmRuleBreak({ title: text.title, message: text.message, reason: text.reason, options });
      all &&= res.confirmed;
    }
    if (all) keys.push(effect.key);
  }
  return keys;
}

/**
 * The stack-cap question for a buff row offered on a check card, asked of the clicking user before anything is written
 * (the GM's relay cannot ask). Reuses the use path's `confirmStackCaps`.
 * @param {Actor} roller the actor the buff would land on
 * @param {{ kind?: string, effect?: object }} offer one of `outcomeEffectOffers`
 * @param {object} [options] go to the Rule Break confirm
 * @returns {Promise<{ atCap: boolean, confirmed: boolean }>} `atCap` false: no question was needed
 */
export async function askOutcomeBuffCap(roller, offer, options = {}) {
  if (offer?.kind !== 'buff' || !offer.effect || buffsAtCap(roller, offer.effect).length === 0) return { atCap: false, confirmed: false };
  const keys = await confirmStackCaps(roller, [offer.effect], options);
  return { atCap: true, confirmed: keys.length > 0 };
}

/**
 * Fire an event on an actor: apply what matches, confirm what is past its limit, record uses, post one card.
 * @param {Actor} actor
 * @param {string} event a registered trigger event (`row-kinds/trigger-events.mjs`)
 * @param {object} [ctx]
 * @param {object} [ctx.context] the event's RollContext; a kill that names an application is judged on the context rebuilt from its undo record
 * @param {string} [ctx.combatId] the combat the event counts against
 * @param {{ victimUuid: string, applicationId: string }|null} [ctx.application] the damage application that killed (the once-per-kill mark and the relay's proof)
 * @param {string} [ctx.sourceId] fire only the rows of the source with this id (the buff whose Use fires `activate`)
 * @param {object} [ctx.options] `interactive: false` skips the Rule Break prompts
 * @returns {Promise<{ fired: Array<object>, skipped?: string }>}
 */
export async function fireEventTriggers(actor, event, { context = null, combatId = '', application = null, sourceId = '', options = {} } = {}) {
  if (!actor || !isTriggerEvent(event)) return { fired: [], skipped: 'event' };
  const app = readApplication(application);
  // an application is the proof of a kill, a hit or a Health Bar crossing; another event cannot name one
  const marks = app ? APPLICATION_MARKS[event] : null;
  if (app && !marks) return { fired: [], skipped: 'no-application' };
  const live = (event === 'kill' && app ? killContextOf(actor, app) : null) ?? context;
  if (!live?.tags) return { fired: [], skipped: 'no-context' };
  const tokens = currentTokens(actor, combatId);
  const { fire, spent } = matchEventTriggers(actor, event, live, tokens, undefined, sourceId, { skipUse: startedByRow(event, options) });
  if (fire.length === 0 && spent.length === 0) return { fired: [], skipped: 'no-match' };

  // A spent limit needs the Rule Break of the actor's owner or the GM; a non-owner is never asked
  const canWrite = Boolean(globalThis.game?.user?.isGM) || Boolean(actor.isOwner);
  const confirmedKeys = [];
  for (const effect of canWrite ? spent : []) {
    const res = await confirmRuleBreak({
      title: t('COG.EventTrigger.RuleBreakTitle'),
      message: t('COG.EventTrigger.RuleBreakMessage', { label: effect.label, used: effect.used, limit: effect.limit, scope: effect.oncePer }),
      options
    });
    if (res.confirmed) confirmedKeys.push(effect.key);
  }
  // a non-owner's spent `use` row still goes to the GM, whose card says it was not used (D7.4)
  const relaySpentUse = !canWrite && Boolean(app) && spent.some(e => e.type === USE_EFFECT);
  if (fire.length === 0 && confirmedKeys.length === 0 && !relaySpentUse) return { fired: [], skipped: 'limit' };
  const capConfirmedKeys = canWrite ? await confirmStackCaps(actor, [...fire, ...spent.filter(e => confirmedKeys.includes(e.key))], options) : [];

  const payload = { event, confirmedKeys, capConfirmedKeys, combatId, sourceId, options };
  if (canWrite) {
    const direct = () => applyEventTriggers(actor, { ...payload, context: live, triggeredBy: globalThis.game?.user?.id ?? '' });
    const result = !app ? await direct() : await runKeyed(`kill-trigger:${app.victimUuid}:${app.applicationId}`, async () => {
      // a record that is gone is not an error (the owner's own context stands); one that is undone or already fired is not paid
      const record = findDamageUndoRecord(resolveActorByUuid(app.victimUuid), app.applicationId);
      if (record && (record.undoneAt || marks.fired(record))) return { fired: [], skipped: 'no-application' };
      const fired = await direct();
      await marks.mark(app);
      return fired;
    });
    // B1: a use runs once every queue this firing held has let go
    const { deferred = [], ...rest } = result;
    if (deferred.length) await runDeferredEffects(actor, deferred, runOptionsOf(options));
    return rest;
  }
  // a non-owner may only ask for a kill, a hit or a crossing, naming the application, and never for a Rule Break; the GM checks it
  if (!app) return { fired: [], skipped: 'not-owner' };
  const res = await requestRelay(FIRE_EVENT_TRIGGERS, { actorUuid: actor.uuid, event, application: app, combatId });
  return res.ok ? (res.result ?? { fired: [] }) : { fired: [], skipped: res.reason ?? 'relay' };
}

/**
 * The context of a use: the use's own roll context (or one built from the item when nothing was rolled), plus the outcome
 * tags a kept d20 decides alone (a 1: `outcome.critical_failure`; a 20: `outcome.critical_success`). Anything that needs a
 * Difficulty is not known at the use. Pure.
 * @param {{ actor: Actor, item: Item, context?: object|null, d20?: number|null, naturals?: object|null }} use
 * @returns {object} a RollContext
 */
function useEventContext({ actor, item, context = null, d20 = null, naturals = null }) {
  const base = context?.tags ? context : buildRollContext({ actor, phase: 'check', item });
  const outcome = isCriticalFailFace(d20, naturals) ? COG_ROLL_OUTCOMES.CRITICAL_FAILURE : (isCriticalHitFace(d20, naturals) ? COG_ROLL_OUTCOMES.CRITICAL_SUCCESS : null);
  return outcome ? extendContext(base, { tags: [OUTCOME_TAGS[outcome]] }) : base;
}

/**
 * Fire the `use` rows of the user for one posted use card (a skill's check or card, an attack's hit roll, a spell's cast).
 * @param {Actor} actor the user
 * @param {Item} item the skill, attack item or spell used
 * @param {{ context?: object|null, roll?: Roll|null, options?: object, naturals?: object|null }} [use] `roll` is the use's d20 roll, when it rolled one; `naturals` its Critical Fail / Hit range
 * @returns {Promise<{ fired: Array<object> }>}
 */
export async function fireUseTriggers(actor, item, { context = null, roll = null, options = {}, naturals = null } = {}) {
  if (!actor || !item) return { fired: [] };
  const live = useEventContext({ actor, item, context, d20: roll ? extractD20Result(roll) : null, naturals });
  return fireEventTriggers(actor, 'use', { context: live, options });
}

/** A row key as a flag key: the keys of a flag are paths, so a dot in a name-derived key cannot stay. */
const outcomeKey = (rowKey) => String(rowKey).replaceAll('.', '_');

/**
 * The `checkOutcome` rows a check card shows now. The roller's rows are matched against the card's context with its current
 * outcome tag (a `debuff` or `buff` row; its `oncePer` does not apply, the card is the limit). Each has its row key, its debuff or buff and the
 * name of it, whether the card records it as landed (`applied`) the outcome it landed on (`appliedAt`) and whether it landed as a Rule Break (`ruleBreak`). A row that landed
 * and no longer matches (a reroll or a shift moved the outcome) stays listed with `stale: true`.
 * @param {{ message: object, roller: object|null, outcome: string|null, context: object|null }} info `checkCardInfo`'s
 * @returns {Array<{ rowKey: string, label: string, debuff: string, debuffName: string, applied: boolean, appliedAt: string, ruleBreak: boolean, stale: boolean }>}
 */
export function outcomeEffectOffers(info) {
  if (!info?.roller || !info.context || !info.outcome) return [];
  const landed = readFlag(info.message, OUTCOME_EFFECTS_FLAG);
  const record = landed && typeof landed === 'object' ? landed : {};
  const { fire } = matchEventTriggers(info.roller, CHECK_OUTCOME_EVENT, info.context, null, {});
  const kinds = ['debuff', 'buff'];
  const offers = fire.filter((e) => kinds.includes(e.type)).map((e) => {
    const done = record[outcomeKey(e.key)];
    const base = { rowKey: e.key, label: e.label, kind: e.type, debuff: '', buff: '', applied: Boolean(done), appliedAt: done?.outcome ?? '', ruleBreak: done?.ruleBreak === true, stale: false };
    return e.type === 'buff' ? { ...base, buff: e.ref, effect: e } : { ...base, debuff: e.ref };
  });
  const shown = new Set(offers.map((o) => outcomeKey(o.rowKey)));
  for (const [key, done] of Object.entries(record)) {
    if (shown.has(key) || !done) continue;
    const base = { rowKey: key, label: '', applied: true, appliedAt: String(done.outcome ?? ''), ruleBreak: done.ruleBreak === true, stale: true };
    if (typeof done.debuff === 'string') offers.push({ ...base, kind: 'debuff', debuff: done.debuff, buff: '' });
    else if (typeof done.buff === 'string') offers.push({ ...base, kind: 'buff', debuff: '', buff: done.buff });
  }
  return offers.map((o) => ({ ...o, debuffName: o.kind === 'buff' ? '' : findConditionEntry('debuffs', o.debuff)?.name ?? o.debuff, buffName: o.kind === 'buff' ? findConditionEntry('buffs', o.buff)?.name ?? o.buff : '' }));
}

/**
 * Land one offered row on the roller and return the card update that records it. A debuff goes through
 * `applyCondition` (immunity and the repeat rule hold); a buff through the same landing a use card's `buff` row takes
 * (`applyBuffEffect`: reach, immunity and the stack cap hold). A null means nothing landed and nothing is recorded.
 * @param {{ message: object, roller: object, outcome: string|null }} info `checkCardInfo`'s
 * @param {{ rowKey: string, label: string, kind?: string, debuff: string, buff?: string, effect?: object }} offer one of `outcomeEffectOffers`
 * @param {object} [options] passed to `applyCondition`, except `capConfirmed: true` (a buff row's cap was confirmed) and `ruleBreak: true` (the row had already landed and the roller
 *   confirmed landing it again): the landed debuff and the card's record of the row are stamped as a Rule Break
 * @returns {Promise<object|null>} the update for the check card, or null when the effect did not land
 */
export async function landOutcomeEffect(info, offer, { ruleBreak = false, capConfirmed = false, ...options } = {}) {
  const at = `${flagPath(OUTCOME_EFFECTS_FLAG)}.${outcomeKey(offer.rowKey)}`;
  const stamp = ruleBreak ? { ruleBreak: true } : {};
  if (offer.kind === 'buff') {
    // a stack at its cap lands one more only when the clicking user confirmed the cap (`askOutcomeBuffCap`); it lands as a Rule Break
    const res = await applyBuffEffect(info.roller, { ...offer.effect, ...(capConfirmed ? { capConfirmed: true } : {}) }, { ...options, interactive: false });
    if (res.blocked) return null;
    return { [at]: { outcome: info.outcome ?? '', buff: offer.buff, ...(ruleBreak || capConfirmed ? { ruleBreak: true } : {}) } };
  }
  const landed = await applyCondition(info.roller, offer.debuff, { ...options, source: offer.label });
  if (!landed) return null;
  if (ruleBreak) await markRuleBreak(landed);
  return { [at]: { outcome: info.outcome ?? '', debuff: offer.debuff, ...stamp } };
}

/**
 * Fire the `levelUp` rows of a crawler for each Level it gained (a loop of `levels`, so a row worth 1 is 1 per Level).
 * @param {Actor} actor the crawler that gained the Levels
 * @param {number} levels how many Levels were gained
 * @param {object} [options] passed on (`interactive: false` skips the Rule Break prompts)
 * @returns {Promise<void>}
 */
export async function fireLevelUpTriggers(actor, levels, options = {}) {
  if (!actor) return;
  const count = Math.max(0, Math.trunc(Number(levels)) || 0);
  for (let i = 0; i < count; i++) {
    await fireEventTriggers(actor, LEVEL_UP_EVENT, { context: buildRollContext({ actor, phase: 'derived' }), options });
  }
}

/** Mark the named application's kill triggers fired; a missing victim or record is not an error. */
async function markKillFired(application) {
  const victim = resolveActorByUuid(application.victimUuid);
  if (victim) await markDamageUndoTriggersFired(victim, application.applicationId);
}

/** Mark the named application's `event` triggers (`hit`, `bars`) fired on its target; a missing victim or record is not an error. */
async function markDamageEventFired(application, event) {
  const victim = resolveActorByUuid(application.victimUuid);
  if (victim) await markDamageTriggerFired(victim, application.applicationId, event);
}

/**
 * The context of a `hit` or `bars` firing on `actor` (the one hit), rebuilt on the GM's client from the application's undo record
 * (D7.4): the attack's own tags and the attacker as `attacker.*`, plus `context.damage`. Null for a record that is gone, undone, already
 * marked for `event`, or whose `damageTriggerEvents` does not list it (the pipeline decided once; the relay never re-judges).
 */
function damageTriggerContextOf(actor, application, event) {
  if (!actor?.uuid || application.victimUuid !== actor.uuid) return null;
  const record = findDamageUndoRecord(actor, application.applicationId);
  if (!record || record.undoneAt) return null;
  if (!(Array.isArray(record.damageTriggerEvents) ? record.damageTriggerEvents : []).includes(event)) return null;
  if ((Array.isArray(record.damageTriggersFired) ? record.damageTriggersFired : []).includes(event)) return null;
  const attacker = record.attackerUuid ? resolveActorByUuid(record.attackerUuid) : null;
  const stored = parseRollContext(record.rollContext);
  const hp = actor.system?.attributes?.hp ?? {};
  const bar = { hpPerBar: getHpPerBar(actor), hpMax: Number(hp.max) || 0, topSlotAdd: topSlotAddOf(actor) };
  const context = buildRollContext({ actor, phase: 'defense', tags: [...actionTagsOf(stored?.tags ?? [])], other: attacker ?? null, otherRole: 'attacker' });
  const damage = { applicationId: application.applicationId, attackerUuid: attacker && attacker !== actor ? attacker.uuid : '', beforeHp: Number(record.before?.hp) || 0, afterHp: Number(record.after?.hp) || 0, bar };
  return { ...context, damage };
}

/**
 * How an application remembers that an event's triggers fired (D7.4): the kill's boolean, or the damage events' list on the
 * target's record. `payable` and `context` are the GM's checks of a relayed request.
 */
const APPLICATION_MARKS = Object.freeze({
  kill: {
    fired: (record) => record.triggersFired === true,
    mark: markKillFired,
    payable: (actor, app) => killApplicationPayable(actor, app, 'triggersFired'),
    context: killContextOf
  },
  hit: {
    fired: (record) => (record.damageTriggersFired ?? []).includes('hit'),
    mark: (app) => markDamageEventFired(app, 'hit'),
    payable: (actor, app) => Boolean(damageTriggerContextOf(actor, app, 'hit')),
    context: (actor, app) => damageTriggerContextOf(actor, app, 'hit')
  },
  bars: {
    fired: (record) => (record.damageTriggersFired ?? []).includes('bars'),
    mark: (app) => markDamageEventFired(app, 'bars'),
    payable: (actor, app) => Boolean(damageTriggerContextOf(actor, app, 'bars')),
    context: (actor, app) => damageTriggerContextOf(actor, app, 'bars')
  }
});

registerRelayAction(FIRE_EVENT_TRIGGERS, {
  authorize(p, user) {
    const actor = resolveActorByUuid(p?.actorUuid);
    if (!actor || !user || !isTriggerEvent(p?.event)) return false;
    if (p.combatId !== undefined && typeof p.combatId !== 'string') return false;
    const application = readApplication(p.application);
    if (p.application !== undefined && !application) return false;
    if (user.isGM || actor.testUserPermission?.(user, 'OWNER')) return true;
    // any other user may ask only for an event an application proves (a kill, a hit, a crossing), naming it; the request carries no Rule Break
    return Boolean(APPLICATION_MARKS[p.event]) && Boolean(application) && p.confirmedKeys === undefined && p.capConfirmedKeys === undefined;
  },
  async apply(p, user) {
    const actor = resolveActorByUuid(p.actorUuid);
    if (!actor) throw new Error(`Event trigger relay: actor ${p.actorUuid} not found.`);
    const application = readApplication(p.application);
    const marks = APPLICATION_MARKS[p.event];
    if (!application || !marks) return { fired: [], skipped: 'no-application' };
    const privileged = Boolean(user?.isGM) || Boolean(actor.testUserPermission?.(user, 'OWNER'));
    // check, apply and mark under one queue per application, so a repeated request cannot pay twice
    const result = await runKeyed(`kill-trigger:${application.victimUuid}:${application.applicationId}`, async () => {
      if (!marks.payable(actor, application)) return { fired: [], skipped: 'no-application' };
      const context = marks.context(actor, application);
      if (!context) return { fired: [], skipped: 'no-context' };
      const fired = await applyEventTriggers(actor, {
        event: p.event, context, confirmedKeys: privileged ? (p.confirmedKeys ?? []) : [], capConfirmedKeys: privileged ? (p.capConfirmedKeys ?? []) : [], combatId: p.combatId ?? '', triggeredBy: user?.id ?? '', spentUseLines: !privileged
      });
      await marks.mark(application);
      return fired;
    });
    // D7.4 (review S6 a, b): the deferred uses run here, on the GM's client, after this answer goes back; the requester runs none
    const { deferred = [], ...answer } = result;
    if (deferred.length) void runDeferredEffects(actor, deferred, {}).catch((err) => console.error('Sprinter RPG | A relayed triggered use failed:', err));
    return answer;
  }
});
