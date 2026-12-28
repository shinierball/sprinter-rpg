/**
 * Setting up a Contingency: the moment its Mana is paid in advance, so the firing later casts free. Only a `use` row naming a spell
 * whose cast costs Mana needs it (`contingencyNeedsSetUp`); every other row is armed as soon as it is in force.
 *
 * In a started combat the holder is in, set-up is an Other Action: the Action ledger's own question (`askActionLimits`) is asked
 * first, then the Mana question, and nothing is written until both are answered (a decline of either leaves no trace). One
 * set-up at a time per actor (`runKeyed`), so a double click pays once; the state is read again before the writes, because the
 * two questions may have waited. Every gate is a Rule Break confirm, never a block (Directive 2). The firing itself spends no
 * Action.
 */
import { contingencyItemOf, contingencyNeedsSetUp, recordSetUp, setUpEntryOf } from '../../utils/contingency/contingency-item.mjs';
import { confirmRuleBreak, RULE_BREAK_REFUSALS } from '../../utils/rule-break.mjs';
import { ruleBreakBadgeHtml, ruleBreakMessageData } from '../../utils/rule-break-visibility.mjs';
import { ownerAndGmIds } from '../../utils/owner-recipients.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { withFlags } from '../../utils/flags.mjs';
import { langText } from '../../utils/lang-text.mjs';
import { runKeyed } from '../../utils/keyed-queue.mjs';
import { spellCostPlan } from './spell-cast.mjs';
import { activeCombatFor, combatantOfActor } from '../combat/combatants.mjs';
import { askActionLimits, COG_ACTION_TYPES } from '../combat/action-ledger.mjs';

const TEXT = Object.freeze({
  'COG.Contingency.SetUpNotUse': 'That row does not use an item: nothing to set up.',
  'COG.Contingency.SetUpNotCarried': '{item} is not carried: nothing set up.',
  'COG.Contingency.SetUpNoMana': '{item} costs no Mana: nothing to set up.',
  'COG.Contingency.SetUpAlready': '{source} is already set up.',
  'COG.Contingency.SetUpChanged': '{source} changed: nothing set up.',
  'COG.Contingency.ManaTitle': 'Insufficient Mana',
  'COG.Contingency.ManaMessage': 'Insufficient Mana ({current}/{cost}). Set up {source} with {item} anyway as a Rule Break?',
  'COG.Contingency.ManaReason': 'Insufficient Mana ({current}/{cost})',
  'COG.Contingency.ActionLabel': 'Set up {source}',
  'COG.Contingency.ActionNote': '{item}, {mana} Mana',
  'COG.Contingency.Card': '{actor} sets up {source}: {item}, {mana} Mana paid.',
  'COG.Contingency.CardAction': 'An Action (round {round}).',
  'COG.Contingency.CardRuleBreak': 'Rule Break: {reason}'
});
const t = langText(TEXT);

/** How the ledger opens a recorded Rule Break's reason. */
const LEDGER_PREFIX = 'Rule Violation: ';

/** The flag on the set-up card. */
const SET_UP_CARD_FLAG = 'contingencySetUpCard';

const notify = (text) => { globalThis.ui?.notifications?.info?.(text); };
const warnRefusal = (refusal, reason) => {
  if (refusal && refusal !== RULE_BREAK_REFUSALS.CANCELLED) globalThis.ui?.notifications?.warn?.(reason);
};

/** The row at `index` on `source` and what it names, or null when it is not a `use` row. */
function rowOf(source, index) {
  const row = source?.system?.eventTriggers?.[index];
  return row?.kind === 'use' ? row : null;
}

/** Whether the row still names what it named when set-up began (its signature: item, event, threshold). */
const sameRow = (a, b) => Boolean(a && b) && String(a.identifier ?? '').trim() === String(b.identifier ?? '').trim()
  && a.event === b.event && (Number(a.atBars) || 0) === (Number(b.atBars) || 0);

/** Post the whispered set-up card. */
async function postCard(actor, { source, item, mana, action, actionReason, manaRuleBreak, manaReason }) {
  const ruleBreak = manaRuleBreak || action?.ruleBreak === true;
  const lines = [t('COG.Contingency.Card', { actor: actor.name ?? '', source: source.name ?? '', item: item.name ?? '', mana })];
  if (action) lines.push(t('COG.Contingency.CardAction', { round: action.round }));
  if (action?.ruleBreak) lines.push(t('COG.Contingency.CardRuleBreak', { reason: actionReason }));
  if (manaRuleBreak) lines.push(t('COG.Contingency.CardRuleBreak', { reason: manaReason }));
  const badge = ruleBreak ? ` ${ruleBreakBadgeHtml()}` : '';
  const card = withFlags({
    speaker: globalThis.ChatMessage?.getSpeaker?.({ actor }),
    whisper: ownerAndGmIds(actor),
    content: `<div class="cog-chat-card"><p><i class="fa-solid fa-hourglass-half"></i> ${lines.map(escapeAttr).join('<br>')}${badge}</p></div>`
  }, { [SET_UP_CARD_FLAG]: true, ruleBreak, actionRuleBreak: action?.ruleBreak === true, manaRuleBreak });
  await globalThis.ChatMessage?.create?.(ruleBreak ? ruleBreakMessageData(card) : card);
}

/** The flow inside the actor's queue. Steps 1-4 only read; nothing is written until both questions are answered. */
async function runSetUp(actor, sourceId, index, options) {
  // 1. The row, on an item the actor owns
  const source = actor.items.get(sourceId);
  const row = rowOf(source, index);
  if (!row) { notify(t('COG.Contingency.SetUpNotUse')); return { status: 'not-use' }; }
  // 2. The item it names
  const item = contingencyItemOf(actor, row.identifier);
  if (!item) { notify(t('COG.Contingency.SetUpNotCarried', { item: String(row.identifier ?? '') })); return { status: 'not-carried' }; }
  // 3. Nothing to set up, or set up already (neither asks for an Action)
  if (!contingencyNeedsSetUp(item)) { notify(t('COG.Contingency.SetUpNoMana', { item: item.name })); return { status: 'no-mana' }; }
  if (setUpEntryOf(actor, source, index)) { notify(t('COG.Contingency.SetUpAlready', { source: source.name })); return { status: 'already' }; }
  // 4. The cost of a standard cast
  const cost = spellCostPlan(actor, item, {}, { isGrantedSpell: false });
  const manaCost = Math.max(0, Number(cost.manaCost) || 0);
  const actionData = {
    type: COG_ACTION_TYPES.other.id,
    label: t('COG.Contingency.ActionLabel', { source: source.name }),
    note: t('COG.Contingency.ActionNote', { item: item.name, mana: manaCost })
  };

  // 5. The Action, in a started combat the holder is in: the ledger's own question
  let action = null;
  let actionReason = '';
  let fight = null;
  const running = activeCombatFor(actor);
  if (running) {
    const combat = globalThis.game?.combat;
    fight = { combat, combatant: combatantOfActor(combat, actor) };
    const asked = await askActionLimits(fight.combat, fight.combatant, actionData, options);
    if (!asked.proceed) return { status: 'declined', gate: 'action' };
    action = { combatId: running.id, round: running.round, ruleBreak: asked.ruleBreak === true };
    actionReason = asked.reason ?? '';
  }

  // 6. The Mana: short asks, with the caller's own options (never the Action's answer)
  let manaRuleBreak = false;
  const manaReason = t('COG.Contingency.ManaReason', { current: cost.currentMana, cost: manaCost });
  if (cost.currentMana < manaCost) {
    const verdict = await confirmRuleBreak({
      title: t('COG.Contingency.ManaTitle'),
      message: t('COG.Contingency.ManaMessage', { current: cost.currentMana, cost: manaCost, source: source.name, item: item.name }),
      reason: manaReason,
      options
    });
    if (!verdict.confirmed) { warnRefusal(verdict.refusal, manaReason); return { status: 'declined', gate: 'mana' }; }
    manaRuleBreak = true;
  }

  // 7a. Read again: another client may have set it up, the row may have changed
  if (setUpEntryOf(actor, source, index)) { notify(t('COG.Contingency.SetUpAlready', { source: source.name })); return { status: 'already' }; }
  const now = actor.items.get(sourceId);
  if (!sameRow(rowOf(now, index), row) || contingencyItemOf(actor, row.identifier) !== item) {
    notify(t('COG.Contingency.SetUpChanged', { source: source.name }));
    return { status: 'changed' };
  }
  const manaNow = Number(actor.system?.attributes?.mana?.value) || 0;

  // 7. The Action's slot: a confirmed question is passed on, so the ledger records the Rule Break without asking again
  if (fight) {
    const recorded = await fight.combat.recordCombatantAction(fight.combatant, actionData, { ...options, ruleBreak: action.ruleBreak });
    if (!recorded?.success) return { status: 'declined', gate: 'action' };
    if (recorded.ruleBreak && !action.ruleBreak) {
      action.ruleBreak = true;
      const said = String(recorded.ruleBreakReason ?? '');
      actionReason = said.startsWith(LEDGER_PREFIX) ? said.slice(LEDGER_PREFIX.length) : said;
    }
  }

  // 8. Pay (never below 0), 9. record, 10. the card
  if (manaCost > 0) await actor.update({ 'system.attributes.mana.value': Math.max(0, manaNow - manaCost) });
  const ruleBreak = manaRuleBreak || action?.ruleBreak === true;
  const entry = {
    sourceId: source.id, identifier: String(row.identifier ?? '').trim(), event: row.event, atBars: Number(row.atBars) || 0, index,
    mana: manaCost, at: Number(globalThis.game?.time?.worldTime) || 0, manaRuleBreak, action, ruleBreak
  };
  await recordSetUp(actor, entry);
  await postCard(actor, { source, item, mana: manaCost, action, actionReason, manaRuleBreak, manaReason });
  return { status: 'set-up', entry };
}

/**
 * Set up the Contingency `use` row at `index` on the actor's own item `sourceId`: pay its spell's Mana now (and, in combat, an
 * Action), so the row can fire. Runs on the clicking client (an owner or the GM), one set-up at a time per actor.
 * @param {Actor} actor the holder
 * @param {{ sourceId: string, index: number, options?: object }} params `options`: `interactive`, `ruleBreak` as for any gate
 * @returns {Promise<{ status: string, entry?: object, gate?: string }|null>}
 */
export async function setUpContingency(actor, { sourceId, index, options = {} } = {}) {
  if (!actor) return null;
  return runKeyed(`contingency-setup:${actor.uuid}`, () => runSetUp(actor, String(sourceId ?? ''), Number(index) || 0, options));
}
