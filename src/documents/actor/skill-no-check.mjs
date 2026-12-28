/**
 * src/documents/actor/skill-no-check.mjs
 * A skill that declares `checkType: 'none'` makes no check when used: its card has no d20, no check record and no
 * Difficulty chooser, and its damage button reads "Roll Damage". Everything that waits on a Success (a check-gated heal,
 * a `checkOutcome` row, the failed-check Rule Break on the damage) finds no record on the card and so does not wait.
 */
import { sanitizeCheckType } from '../../data/rules/check-types.mjs';
import { isAttackSkill } from '../../utils/tag/tag-mechanics.mjs';
import { buildRollContext } from '../../utils/roll/roll-context.mjs';
import { resolveReachedRankBreaks } from '../../utils/skill/rank-breaks.mjs';
import { withFlags } from '../../utils/flags.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { cardItemNameHtml } from '../../utils/card/item-name.mjs';
import { cardMessageOptions } from '../../utils/card/chat-mode.mjs';
import { COGSessionEngine } from '../session/session-engine.mjs';
import { skillUseParts, skillCardTailHtml } from './skill-roll.mjs';
import { skillUseNoteHtml } from './skill-roll-card.mjs';
import { fireUseTriggers } from './event-triggers.mjs';

/**
 * Whether using this skill makes no check: it declares `checkType: 'none'` and is not an attack (an attack skill still rolls its to-hit).
 * @param {Item} skill
 * @returns {boolean}
 */
export function declaresNoCheck(skill) {
  const sys = skill?.system ?? {};
  return sanitizeCheckType(sys.checkType) === 'none' && !(sys.isAttack === true || sys.actionType === 'attack' || isAttackSkill(skill));
}

/**
 * Post the card of a use that makes no check, after the gates (`gateSkillUse`) and the early kinds (aura, passive, assist).
 * The use is still recorded in the session ledger (no roll, so no outcome) and still spends its Action; the cooldown and
 * activation uses were spent by the gates. Popularity is awarded per roll, so none is awarded here.
 * @param {Actor} actor
 * @param {Item} skill
 * @param {object} options
 * @param {{ rank: object, gates: object, auraData: object|null }} state `rank` is `skillRankParts`, `gates` is `gateSkillUse`
 * @returns {Promise<ChatMessage>}
 */
export async function postNoCheckSkillUse(actor, skill, options, { rank, gates, auraData }) {
  const rollContext = buildRollContext({ actor, phase: 'check', item: skill, check: 'skill', stat: rank.statKey });
  const check = { isAttackSkill: false, rollContext, resolvedBreaks: resolveReachedRankBreaks(skill, rank.modifiedRank || 1), noCheck: true };
  COGSessionEngine.recordRoll({
    actor, roll: null, type: 'skill', name: skill.name, skillIdentifier: skill.system?.identifier, isUntrained: false,
    spendsAction: options.gmRequired !== true
  }).catch(() => {});
  const parts = await skillUseParts(actor, skill, options, { check, rank, auraData, roll: null });
  const tailHtml = skillCardTailHtml(parts.rangeHtml, gates.rangeGate.outOfRange, parts.dmgBtnHtml, parts.aoeBtnHtml, parts.auraHtml, parts.healHtml, parts.tempBarsHtml, parts.buffHtml, skillUseNoteHtml(skill));
  const { unusableGate, rangeFlags, cooldownGate } = gates;
  const message = await ChatMessage.create(withFlags({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: `<strong>${escapeAttr(actor.name)}</strong>: ${cardItemNameHtml(skill)}`,
    content: tailHtml.trim() ? tailHtml : undefined
  }, {
    isSkillRoll: true,
    skillName: skill.name,
    ...(unusableGate.ruleBreak ? { ruleBreak: true } : {}),
    ...rangeFlags,
    ...cooldownGate.flags,
    ...gates.zeroZoneGate.flags,
    ...gates.actionBlockGate.flags,
    ...gates.retryGate.flags,
    ...gates.travelGate.flags,
    ...parts.buffFlags
  }), cardMessageOptions(actor));
  await fireUseTriggers(actor, skill, { context: rollContext, options });
  return message;
}
