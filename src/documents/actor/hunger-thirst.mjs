/**
 * Hunger and thirst (core p. 76; Survival p. 28): the hunger check, and what a missed meal or drink costs: 3 Health Bar slots
 * and one Fatigued that lasts until the crawler eats or drinks. The GM's day card and the Harsh Conditions dialog call these.
 *
 * Imports the damage pipeline, `actor-conditions.mjs`, `condition-data.mjs`, the undo index and the rules file only.
 */
import { COGDamage } from './damage-pipeline.mjs';
import { applyCondition } from './actor-conditions.mjs';
import { conditionItemData } from './condition-data.mjs';
import { setDamageUndoInflictedItems } from '../../utils/damage/damage-undo.mjs';
import { indexDamageApplication } from '../../chat/damage-applications.mjs';
import { markRuleBreak } from '../../utils/rule-break.mjs';
import { isSuccessOutcome } from '../../utils/roll/check-assists.mjs';
import { degreeRank } from '../session/roll-outcomes.mjs';
import { HUNGER_THIRST_SITUATION } from '../../data/tag-vocabulary.mjs';
import { HUNGER_CHECK_RULE_SKILL, HUNGER_CHECK_DIFFICULTY, PRIVATION_SLOT_LOSS, PRIVATIONS, privationFatigueData } from '../../data/rules/hunger-thirst.mjs';
import { endDebuffsWithUnit } from './state-durations.mjs';
import { durationSpec } from '../../utils/time/durations.mjs';
import { debuffInForce } from '../../utils/effects/debuff-force.mjs';
import { getRuleSkillIdentifier } from '../../utils/skill/rule-skills.mjs';
import { skillStandIn } from '../../utils/skill/skill-stand-in.mjs';
import { langText } from '../../utils/lang-text.mjs';

const text = langText({
  'COG.HarshConditions.Ended': '{name}: {count} ended.',
  'COG.HarshConditions.NoneEnded': '{name}: nothing to end.',
  'COG.HungerThirst.Hunger': 'Hunger',
  'COG.HungerThirst.Thirst': 'Thirst'
});

/**
 * The hunger check: a Survival Skill Check, Unopposed (10 + 2 x Floor), the GM called for (it spends no Action). The skill is
 * the one the `hungerCheck` rule skill names, so a module can remap it; a crawler who owns none rolls it untrained. The roll
 * carries `check.resist` and `situation.hunger_thirst` so a Rat-kin's Advantage applies. A player's armed camera choice does not.
 * @param {Actor} actor
 * @returns {Promise<ChatMessage|null>} the check card; null when `rollSkill` rolled nothing (a declined gate)
 */
export async function rollHungerCheck(actor) {
  const skill = skillStandIn(actor, getRuleSkillIdentifier(HUNGER_CHECK_RULE_SKILL));
  if (!skill) return null;
  const message = await actor.rollSkill(skill, {
    difficulty: { ...HUNGER_CHECK_DIFFICULTY },
    gmRequired: true,
    situations: [HUNGER_THIRST_SITUATION],
    resist: true,
    cameras: ''
  });
  return message ?? null;
}

/** Whether a check degree is a fail: Near Miss, Failure, Major or Critical Failure (core p. 61); not pending, not a success. */
export function privationCheckFailed(outcome) {
  return degreeRank(outcome) >= 0 && !isSuccessOutcome(outcome);
}

/**
 * The cost of a missed meal or drink: 3 Health Bar slots (no DR applies to a slot count), then one Fatigued that lasts until
 * the crawler eats or drinks. The slot loss is indexed on `message` so its Undo row gives the slots back and removes the Fatigued.
 * @param {Actor} actor
 * @param {'hunger'|'thirst'} kind
 * @param {{ message?: ChatMessage|null, ruleBreak?: boolean, reason?: string }} [options] `ruleBreak` stamps the Fatigued
 * @returns {Promise<{ applicationId: string, debuff: Item|null }|null>} null when the slots could not be taken
 */
export async function applyPrivation(actor, kind, { message = null, ruleBreak = false, reason = '' } = {}) {
  const data = privationFatigueData(conditionItemData('fatigued'), kind);
  if (!actor || !data) return null;
  const name = text(kind === 'hunger' ? 'COG.HungerThirst.Hunger' : 'COG.HungerThirst.Thirst');
  const res = await COGDamage.applyDamageToTarget({
    targetActor: actor, slotLoss: PRIVATION_SLOT_LOSS, attackName: name, attackType: 'Hazard', noTriggers: true, messageId: message?.id ?? null
  });
  if (res?.error) return null;
  const debuff = await applyCondition(actor, data, { source: name });
  if (ruleBreak && debuff) await markRuleBreak(debuff, reason);
  const applicationId = res?.applicationId ?? '';
  if (applicationId && debuff?.id) await setDamageUndoInflictedItems(actor, applicationId, [debuff.id]);
  if (applicationId && message) {
    await indexDamageApplication(message, {
      applicationId, targetUuid: actor.uuid, targetName: actor.name, actualDamage: res.actualDamage, lines: res.perTarget?.lines
    });
  }
  return { applicationId, debuff: debuff ?? null };
}

/**
 * "Ate" / "Drank": the crawler's Fatigued that lasts until they eat or drink ends (every instance in force); other debuffs stay.
 * @param {Actor} actor
 * @param {'hunger'|'thirst'} kind
 * @returns {Promise<Item[]>} the debuffs ended (none for an unknown kind)
 */
export async function endPrivation(actor, kind) {
  const privation = PRIVATIONS[kind];
  return privation ? endDebuffsWithUnit(actor, privation.unit) : [];
}

/**
 * Which privation Fatigued the actor carries in force.
 * @param {Actor|null} actor
 * @returns {{ hunger: boolean, thirst: boolean }} what the card's Ate and Drank buttons show on
 */
export function privationsCarried(actor) {
  const units = new Set();
  for (const item of Array.from(actor?.items ?? [])) {
    if (item.type === 'debuff' && debuffInForce(item)) units.add(durationSpec(item.system?.durationConfig).unit);
  }
  return { hunger: units.has(PRIVATIONS.hunger.unit), thirst: units.has(PRIVATIONS.thirst.unit) };
}

/**
 * Tell the GM how many Fatigued ended, or that there was none to end (one notification for a press or a dialog).
 * @param {string} name the crawler, or the crawlers' names
 * @param {number} count
 */
export function notifyPrivationEnded(name, count) {
  const note = count > 0 ? text('COG.HarshConditions.Ended', { name, count }) : text('COG.HarshConditions.NoneEnded', { name });
  globalThis.ui?.notifications?.info?.(`Sprinter RPG | ${note}`);
}
