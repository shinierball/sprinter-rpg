/**
 * The GM's last call before Step 3. Every declared hit that is still catchable is
 * listed with the Catchers its attack card offered; the GM picks one per hit, or nobody (the default). A Catcher with no Action left
 * or who cannot act is listed as a Rule Break; picking it is the confirm. "Not yet" keeps the combat at Step 2.
 */
import { offerAttackContext } from '../../chat/actions/interrupts.mjs';
import { parseMessageContent } from '../../chat/chat-relay.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { dialogAnswer } from '../../utils/ui/dialog-answer.mjs';
import { CATCH_GATE, catchGate } from '../../utils/combat/catcher.mjs';
import { mobAttackText, TARGET_VIA } from '../../utils/combat/declared-attacks.mjs';
import { actionBlockLines } from '../actor/action-block.mjs';
import { messageById, openDeclarationsOf, verifyMobAttackMessage } from '../combat-declarations.mjs';

/** The Action type of a Catcher's interrupt in the action-block table (`COG_ACTION_TYPES`). */
const CATCHER_ACTION_TYPE = 'catcher';

const STANDING_KEY = Object.freeze({
  failed: 'COG.MobAttack.LastCallFailed',
  'took-hit': 'COG.MobAttack.LastCallTookHit',
  'no-evade': 'COG.MobAttack.LastCallNoEvade'
});

/** The ally's standing against a hit that is catchable: how it got through. */
function standingOf(entry) {
  if (entry.evade) return 'failed';
  return entry.tookHit === true ? 'took-hit' : 'no-evade';
}

/** Why this Catcher cannot take the hit by the book now, or null: no Action left (the interrupt's own reason), or cannot take Actions. */
function ruleBreakReasonOf(combat, combatant, actor, interruptId) {
  const actions = combat.getCombatantActions(combatant);
  const interrupts = typeof actor.getAvailableInterrupts === 'function'
    ? actor.getAvailableInterrupts({ actionsSpent: actions.spent, actionsMax: actions.max })
    : [];
  const interrupt = interrupts.find(i => i?.id === interruptId || i?.itemId === interruptId);
  const reasons = [];
  if (interrupt?.canUse === false && interrupt.reasonCannotUse) reasons.push(interrupt.reasonCannotUse);
  reasons.push(...actionBlockLines(actor, CATCHER_ACTION_TYPE));
  return reasons.length ? reasons.join('; ') : null;
}

/** The Catchers one attack card offered for one ally: the offer buttons that name the ally and an intercept-mode interrupt. */
function catchersFor(combat, message, entry) {
  const doc = parseMessageContent(message.content ?? '');
  const catchers = [];
  const seen = new Set();
  for (const btn of doc.querySelectorAll('[data-action="crawlerTriggerInterrupt"]')) {
    const d = btn.dataset;
    if (d.interceptMode !== TARGET_VIA.INTERCEPT) continue;
    if (d.defenderUuid ? d.defenderUuid !== entry.uuid : d.defenderId !== entry.actorId) continue;
    const key = `${d.combatantId}|${d.interruptId}`;
    const combatant = Array.from(combat.combatants ?? []).find(c => c?.id === d.combatantId);
    const actor = combatant?.actor;
    if (seen.has(key) || !combatant || !actor || combatant.defeated || actor.uuid === entry.uuid) continue;
    seen.add(key);
    catchers.push({
      combatantId: combatant.id,
      actorUuid: actor.uuid,
      interruptId: d.interruptId,
      name: String(combatant.name ?? actor.name ?? ''),
      ruleBreakReason: ruleBreakReasonOf(combat, combatant, actor, d.interruptId),
      offer: { ...d }
    });
  }
  return catchers;
}

/**
 * The hits the last call lists. Single-target declarations of a real mob attack card, one row per ally whose gate is `open`
 * (the Evade failed, or the ally took the hit) or `early` (no Evade and no "Take the hit": the hit got through by inaction)
 * and for whom the card offered at least one Catcher still in the fight.
 * @param {object} combat
 * @param {object[]} declarations the open declarations the resolve would take
 * @returns {Array<{ declarationId: string, targetKey: string, allyUuid: string, allyName: string, attackerName: string, itemName: string, standing: string, catchers: object[] }>}
 */
function lastCallRows(combat, declarations) {
  const rows = [];
  for (const decl of declarations) {
    if (decl.isArea === true) continue;
    const message = messageById(decl.messageId);
    if (!verifyMobAttackMessage(message).ok) continue;
    for (const entry of decl.targets) {
      const gate = catchGate(decl, { uuid: entry.uuid, actorId: entry.actorId, tokenId: entry.tokenId });
      if (gate !== CATCH_GATE.OPEN && gate !== CATCH_GATE.EARLY) continue;
      const catchers = catchersFor(combat, message, entry);
      if (!catchers.length) continue;
      rows.push({
        declarationId: decl.messageId,
        targetKey: entry.key,
        allyUuid: entry.uuid,
        allyName: entry.name,
        attackerName: decl.attackerName,
        itemName: decl.itemName,
        standing: standingOf(entry),
        catchers
      });
    }
  }
  return rows;
}

const radioName = (row) => `catch-${row.declarationId}-${row.targetKey}`;

function dialogContent(rows) {
  const fieldsets = rows.map(row => {
    const name = escapeAttr(radioName(row));
    const legend = mobAttackText('COG.MobAttack.LastCallRow', {
      attacker: row.attackerName, item: row.itemName, ally: row.allyName, standing: mobAttackText(STANDING_KEY[row.standing])
    });
    const option = (value, label, checked) => `<label class="cog-situation-toggle"><input type="radio" name="${name}" value="${escapeAttr(value)}"${checked ? ' checked' : ''}> ${escapeAttr(label)}</label>`;
    const options = row.catchers.map((c, i) => option(
      String(i),
      c.ruleBreakReason ? mobAttackText('COG.MobAttack.LastCallRuleBreak', { name: c.name, reason: c.ruleBreakReason }) : c.name,
      false
    ));
    return `<fieldset><legend>${escapeAttr(legend)}</legend>${option('', mobAttackText('COG.MobAttack.LastCallNobody'), true)}${options.join('')}</fieldset>`;
  });
  return `<p>${escapeAttr(mobAttackText('COG.MobAttack.LastCallIntro'))}</p>${fieldsets.join('')}`;
}

/** Ask the GM. Resolves to `{ picks }` (row name to the picked catcher's index, '' for nobody), or null for "Not yet" and a closed window. */
async function askLastCall(rows) {
  const answer = await foundry.applications.api.DialogV2.wait({
    window: { title: mobAttackText('COG.MobAttack.LastCallTitle') },
    content: dialogContent(rows),
    buttons: [
      {
        action: 'resolve',
        label: mobAttackText('COG.MobAttack.LastCallResolve'),
        default: true,
        callback: (_event, button) => {
          const picks = {};
          for (const row of rows) {
            const radios = [...(button?.form?.querySelectorAll?.(`input[name="${radioName(row)}"]`) ?? [])];
            const on = radios.find(el => el.checked) ?? radios.find(el => el.hasAttribute?.('checked'));
            picks[radioName(row)] = on?.getAttribute('value') ?? '';
          }
          return { picks };
        }
      },
      { action: 'notYet', label: mobAttackText('COG.MobAttack.LastCallNotYet'), callback: () => null }
    ],
    rejectClose: false,
    modal: true
  });
  return dialogAnswer(answer);
}

/**
 * Whether a resolve of the same options would show the last call: at least one hit still catchable. Synchronous, so a
 * resolve with nothing to ask takes its turn on the declared-attack queue at once, ahead of a Clean Up asked after it.
 * @param {object} combat
 * @param {{ ids?: string[]|null, round?: number|null }} [opts]
 * @returns {boolean}
 */
export function catcherLastCallNeeded(combat, opts = {}) {
  return lastCallRows(combat, openDeclarationsOf(combat, opts)).length > 0;
}

/**
 * The last call: list, ask, and make the picked catches in row order.
 * @param {object} combat
 * @param {{ ids?: string[]|null, round?: number|null }} [opts] the declarations a resolve of the same options would take
 * @returns {Promise<{ answered: boolean, catches: object[] }>} `answered: false` is "Not yet" or a closed window
 */
export async function catcherLastCall(combat, opts = {}) {
  const rows = lastCallRows(combat, openDeclarationsOf(combat, opts));
  if (!rows.length) return { answered: true, catches: [] };
  const answer = await askLastCall(rows);
  if (!answer) return { answered: false, catches: [] };
  const catches = [];
  for (const row of rows) {
    const pick = answer.picks[radioName(row)];
    const catcher = pick === '' || pick === undefined ? null : row.catchers[Number(pick)];
    if (!catcher) continue;
    const message = messageById(row.declarationId);
    const attackContext = offerAttackContext(catcher.offer, message);
    const res = await combat.triggerInterrupt(catcher.combatantId, catcher.interruptId, {
      targetName: row.allyName,
      attackContext,
      catchRecord: true,
      ...(catcher.ruleBreakReason ? { ruleBreak: true } : {})
    });
    // A catch the Action ledger's own ask declined is not made: the hit lands on the ally.
    if (res?.success) catches.push({ declarationId: row.declarationId, allyUuid: row.allyUuid, catcher: catcher.actorUuid });
  }
  return { answered: true, catches };
}
