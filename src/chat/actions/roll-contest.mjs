/**
 * "Roll Opposed Contest" chat button.
 */
import { resolveActorByUuid, isSameActor } from '../../utils/actor-uuid.mjs';
import { recordAttackTotal } from '../../utils/roll/check-assists.mjs';
import { isOutOfRangeOnMessage } from '../../utils/attack/attack-range.mjs';

/**
 * @param {Event} event
 * @param {HTMLElement} button
 * @param {ChatMessage} message
 */
export async function handleRollContest(event, button, message) {
  const initiatorActor = resolveActorByUuid(button.dataset?.initiatorUuid);
  const initiatorId = initiatorActor?.id ?? '';
  const initiatorName = button.dataset?.initiatorName || 'Initiator';
  const itemName = button.dataset?.itemName || 'Ability';
  const itemId = button.dataset?.itemId || '';
  const contestType = button.dataset?.contestType || 'dc';
  const targetStat = button.dataset?.targetStat || 'dex';
  const targetSkill = button.dataset?.targetSkill || '';
  const dc = Number(button.dataset?.dc) || 10;
  let initiatorTotal = Number(button.dataset?.initiatorTotal) || 10;
  // The attack card's record holds the current total (a reroll or an assist moved it after the button was written).
  initiatorTotal = recordAttackTotal(message) ?? initiatorTotal;
  const onFailDebuff = button.dataset?.onFailDebuff || '';
  // The initiator's contest rank and the fail debuff's rank-break rounds, resolved on the initiator's client (3.10)
  const sourceRank = Number(button.dataset?.sourceRank) || 0;
  const durationRounds = Math.max(0, Math.floor(Number(button.dataset?.durationRounds) || 0));
  const onFailNotes = button.dataset?.onFailNotes || '';
  const onSuccessNotes = button.dataset?.onSuccessNotes || '';

  let targetTokens = Array.from(game.user?.targets || []);
  if (!targetTokens.length && canvas?.tokens?.controlled) {
    targetTokens = canvas.tokens.controlled.filter(t => t.actor && !isSameActor(t.actor, initiatorActor));
  }
  let targetActors = targetTokens.map(t => t.actor).filter(Boolean);
  // A mob never rolls a contest's save, on any contest card (an older unmarked one included).
  const hadMob = targetActors.some(a => a.type === 'mob');
  targetActors = targetActors.filter(a => a.type !== 'mob');
  // A target the attack could not reach (3.48-8) makes no save.
  targetActors = targetActors.filter(a => !isOutOfRangeOnMessage(message, a, a.token?.id ?? null));

  if (!targetActors.length && hadMob) {
    const threshold = contestType === 'opposed' ? `opposed vs ${initiatorTotal}` : `DC ${dc}`;
    ui.notifications?.info(`Sprinter RPG | Mobs do not roll: the GM adjudicates the save (${threshold}).`);
    return;
  }
  if (!targetActors.length) {
    ui.notifications?.warn('Sprinter RPG | Please target or select the defender token to roll the contest.');
    return;
  }

  for (const defender of targetActors) {
    if (typeof defender.rollContestResponse === 'function') {
      await defender.rollContestResponse({
        initiatorId,
        initiator: initiatorActor,
        initiatorName,
        itemName,
        itemId,
        contestType,
        targetStat,
        targetSkill,
        dc,
        initiatorTotal,
        onFailDebuff,
        sourceRank,
        durationRounds,
        onFailNotes,
        onSuccessNotes
      });
    }
  }
}
