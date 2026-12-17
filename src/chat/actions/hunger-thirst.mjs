/**
 * The buttons of the hunger and thirst card (`crawlerHungerCheck`, `crawlerHungerApply`, `crawlerThirstApply`, `crawlerAte`, `crawlerDrank`). GM only, and only
 * on a GM-authored card. Check rolls the hunger check; Hungry reads the check's degree as it stands at the click (a reroll or a
 * degree shift made on the check card counts) and applies the cost; Thirsty applies it with no check. Past what the card allows
 * (a use per ended day, a failed check to answer) each one asks a Rule Break first (Directive 2) and the Fatigued carries the stamp.
 */
import { warnCardMissing } from './card-missing.mjs';
import { isGmAuthored } from '../chat-relay.mjs';
import { readHungerThirst, liveEntries, writeHungerThirst } from '../hunger-thirst-card.mjs';
import { rollHungerCheck, applyPrivation, privationCheckFailed, endPrivations } from '../../documents/actor/hunger-thirst.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { confirmRuleBreak } from '../../utils/rule-break.mjs';
import { effectiveCheck, readCheckRecord } from '../../utils/roll/check-assists.mjs';
import { COG_ROLL_OUTCOMES, COG_OUTCOME_CONFIG } from '../../documents/session/roll-outcomes.mjs';
import { langText } from '../../utils/lang-text.mjs';
import { runKeyed } from '../../utils/keyed-queue.mjs';

const text = langText({
  'COG.HungerThirst.GmOnly': 'Only the GM can use the hunger and thirst card.',
  'COG.HungerThirst.RuleBreakTitle': 'Hunger and Thirst',
  'COG.HungerThirst.ExtraCheck': '{name} has rolled the {days} check(s) this card allows. Roll again as a Rule Break?',
  'COG.HungerThirst.AllApplied': 'This card has already applied this for each of its {days} day(s) for {name}. Apply again as a Rule Break?',
  'COG.HungerThirst.NoCheck': '{name} has no hunger check to answer. Apply hunger as a Rule Break?',
  'COG.HungerThirst.Pending': '{name}\'s hunger check has no result yet. Apply hunger as a Rule Break?',
  'COG.HungerThirst.Passed': '{name}\'s hunger check was a {degree}. Apply hunger as a Rule Break?'
});

const warn = (key) => globalThis.ui?.notifications?.warn?.(`Sprinter RPG | ${text(key)}`);

/** The degree of a check card at this moment, after rerolls, shifts and assists; `pending` when it has none. */
function outcomeOf(card) {
  return effectiveCheck(readCheckRecord(card))?.outcome ?? COG_ROLL_OUTCOMES.PENDING;
}

const liveOutcome = (messageId) => outcomeOf(globalThis.game?.messages?.get?.(messageId));

/** Ask a Rule Break; `{ ruleBreak, reason }` when it may go ahead (reason '' when none was needed), null when declined. */
async function askBreak(key, data) {
  if (!key) return { ruleBreak: false, reason: '' };
  const message = text(key, data);
  const res = await confirmRuleBreak({ title: text('COG.HungerThirst.RuleBreakTitle'), message, reason: message });
  return res.confirmed ? { ruleBreak: true, reason: message } : null;
}

/**
 * The GM-only gate, the card state, the row and its actor; runs `work` with them and rewrites the card from the state it returns.
 * One press at a time per card: the state is read inside the queue, so a second row's press starts from the first one's record.
 */
function onRow(button, message, work) {
  if (!globalThis.game?.user?.isGM) { warn('COG.HungerThirst.GmOnly'); return Promise.resolve(); }
  if (!isGmAuthored(message)) return Promise.resolve();
  return runKeyed(`hunger-thirst:${message?.id ?? ''}`, async () => {
    const state = readHungerThirst(message);
    const row = state?.rows.find((r) => r.actorUuid === button?.dataset?.actorUuid);
    const actor = row ? resolveActorByUuid(row.actorUuid) : null;
    if (!actor) {
      warnCardMissing();
      return;
    }
    if (button) button.disabled = true;
    try {
      if (await work({ state, row, actor, name: actor.name ?? row.name }) !== false) await writeHungerThirst(message, state);
    } finally {
      if (button) button.disabled = false;
    }
  });
}

/** `crawlerHungerCheck`: roll the hunger check for the crawler. */
export function handleHungerCheck(event, button, message) {
  return onRow(button, message, async ({ state, row, actor, name }) => {
    if (row.checks.length >= state.days && !await askBreak('COG.HungerThirst.ExtraCheck', { name, days: state.days })) return false;
    const card = await rollHungerCheck(actor);
    if (!card) return false;
    const rolled = effectiveCheck(readCheckRecord(card));
    row.checks.push({ messageId: card.id, outcome: rolled?.outcome ?? COG_ROLL_OUTCOMES.PENDING, total: rolled?.total ?? null });
    return true;
  });
}

/** The Rule Break question Hungry asks, first that applies: all days applied, no check on a sweep card, a pending or a passed check; '' for none. */
function hungerBreakKey({ allApplied, pick, sweep }) {
  if (allApplied) return 'COG.HungerThirst.AllApplied';
  if (!pick) return sweep ? 'COG.HungerThirst.NoCheck' : '';
  if (privationCheckFailed(pick.outcome)) return '';
  return pick.outcome === COG_ROLL_OUTCOMES.PENDING ? 'COG.HungerThirst.Pending' : 'COG.HungerThirst.Passed';
}

/** `crawlerHungerApply`: lose the slots and gain the Fatigued, pairing with the first unanswered failed check. */
export function handleHungerApply(event, button, message) {
  return onRow(button, message, async ({ state, row, actor, name }) => {
    const live = liveEntries(row.hungry, message);
    const answered = new Set(live.map((h) => h.checkMessageId));
    const open = row.checks.filter((c) => !answered.has(c.messageId)).map((c) => ({ ...c, outcome: liveOutcome(c.messageId) }));
    const pick = open.find((c) => privationCheckFailed(c.outcome)) ?? open[0] ?? null;
    const key = hungerBreakKey({ allApplied: live.length >= state.days, pick, sweep: state.endedDay !== null });
    const degree = COG_OUTCOME_CONFIG[pick?.outcome]?.label ?? '';
    const go = await askBreak(key, { name, days: state.days, degree });
    if (!go) return false;
    const res = await applyPrivation(actor, 'hunger', { message, ruleBreak: go.ruleBreak, reason: go.reason });
    if (!res) return false;
    for (const c of row.checks) c.outcome = liveOutcome(c.messageId);
    row.hungry.push({ checkMessageId: pick?.messageId ?? '', applicationId: res.applicationId, ruleBreak: go.ruleBreak });
    return true;
  });
}

/** `crawlerThirstApply`: lose the slots and gain the Fatigued, with no check. */
export function handleThirstApply(event, button, message) {
  return onRow(button, message, async ({ state, row, actor, name }) => {
    const key = liveEntries(row.thirsty, message).length >= state.days ? 'COG.HungerThirst.AllApplied' : '';
    const go = await askBreak(key, { name, days: state.days });
    if (!go) return false;
    const res = await applyPrivation(actor, 'thirst', { message, ruleBreak: go.ruleBreak, reason: go.reason });
    if (!res) return false;
    row.thirsty.push({ applicationId: res.applicationId, ruleBreak: go.ruleBreak });
    return true;
  });
}

/** End the crawler's Fatigued of one kind and say how many ended; no Rule Break (no rule is exceeded). The rewrite hides the button. */
function endOn(button, message, kind) {
  return onRow(button, message, async ({ actor }) => {
    await endPrivations([actor], kind);
    return true;
  });
}

/** `crawlerAte`: the crawler ate, so their until-they-eat Fatigued ends. */
export function handleAte(event, button, message) {
  return endOn(button, message, 'hunger');
}

/** `crawlerDrank`: the crawler drank, so their until-they-drink Fatigued ends. */
export function handleDrank(event, button, message) {
  return endOn(button, message, 'thirst');
}
