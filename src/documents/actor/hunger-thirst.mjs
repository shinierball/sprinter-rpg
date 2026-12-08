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
import { HUNGER_CHECK_RULE_SKILL, HUNGER_CHECK_DIFFICULTY, PRIVATION_SLOT_LOSS, PRIVATIONS, privationEndsLabel, privationFatigueData } from '../../data/rules/hunger-thirst.mjs';
import { durationSpec } from '../../utils/time/durations.mjs';
import { debuffInForce } from '../../utils/effects/debuff-force.mjs';
import { getRuleSkillIdentifier } from '../../utils/skill/rule-skills.mjs';
import { skillStandIn } from '../../utils/skill/skill-stand-in.mjs';
import { langText } from '../../utils/lang-text.mjs';

const text = langText({
  'COG.HarshConditions.Ended': '{name}: {count} ended.',
  'COG.HarshConditions.NoneEnded': '{name}: nothing to end.',
  'COG.HarshConditions.StillEats': 'Still Fatigued until {name} eats.',
  'COG.HarshConditions.StillDrinks': 'Still Fatigued until {name} drinks.',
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
  // The second landing folds into the first and replaces its unit, so what it waited on is read before it lands.
  const waiting = privationsAwaited(actor);
  // One Fatigued carries both ends, so a second privation refreshes it even where the catalog Fatigued stacks.
  data.system.repeat = { mode: 'refresh', into: '' };
  const debuff = await applyCondition(actor, data, { source: name });
  if (debuff) await recordAwaited(debuff, [...waiting, kind]);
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
 * Which privation Fatigued the actor carries in force.
 * @param {Actor|null} actor
 * @returns {{ hunger: boolean, thirst: boolean }} what the card's Ate and Drank buttons show on
 */
export function privationsCarried(actor) {
  return awaitedFlags(privationsAwaited(actor));
}

/**
 * "Ate" / "Drank" for crawlers: end each one's Fatigued and tell the GM once how many ended (or that none did). A Fatigued that
 * waited on both ends and now waits on the other is not "ended": its crawler is named in a second toast (Question 4520 a).
 * @param {Actor[]} actors
 * @param {'hunger'|'thirst'} kind
 * @returns {Promise<Item[]>} the debuffs ended
 */
export async function endPrivations(actors, kind) {
  const all = [];
  const waiting = [];
  for (const actor of actors) {
    const before = privationsCarried(actor);
    const ended = await endPrivation(actor, kind);
    all.push(...ended);
    if (!ended.length && before[kind] && privationsCarried(actor)[kind === 'hunger' ? 'thirst' : 'hunger']) {
      waiting.push(actor.name);
    }
  }
  const count = all.length;
  const names = actors.map((a) => a.name).join(', ');
  if (waiting.length && !count) {
    const key = kind === 'hunger' ? 'COG.HarshConditions.StillDrinks' : 'COG.HarshConditions.StillEats';
    globalThis.ui?.notifications?.info?.(`Sprinter RPG | ${text(key, { name: waiting.join(', ') })}`);
    return all;
  }
  const note = count > 0 ? text('COG.HarshConditions.Ended', { name: names, count }) : text('COG.HarshConditions.NoneEnded', { name: names });
  globalThis.ui?.notifications?.info?.(`Sprinter RPG | ${note}`);
  return all;
}

/** The privations one debuff waits on: its own list, else the one its duration unit names (a Fatigued saved before the list). */
function endsOf(item) {
  const listed = (Array.isArray(item.system?.awaitingPrivations) ? item.system.awaitingPrivations : []).filter((k) => PRIVATIONS[k]);
  if (listed.length) return listed;
  const unit = durationSpec(item.system?.durationConfig).unit;
  return Object.values(PRIVATIONS).filter((p) => p.unit === unit).map((p) => p.id);
}

/** The privation Fatigued in force: those that wait on at least one privation. */
function privationDebuffs(actor) {
  return Array.from(actor?.items ?? []).filter((item) => item.type === 'debuff' && debuffInForce(item) && endsOf(item).length);
}

/** Every privation the actor's Fatigued in force wait on, each once. */
function privationsAwaited(actor) {
  return [...new Set(privationDebuffs(actor).flatMap(endsOf))];
}

const awaitedFlags = (kinds) => ({ hunger: kinds.includes('hunger'), thirst: kinds.includes('thirst') });

/**
 * Store the ends on the debuff, its unit the last one added (so the stored shape stays one a single end would have) and its
 * duration text naming every end it still waits on.
 */
async function recordAwaited(debuff, kinds) {
  const ends = [...new Set(kinds)];
  const last = PRIVATIONS[ends[ends.length - 1]];
  await debuff.update({
    'system.awaitingPrivations': ends, 'system.durationConfig.type': last.unit, 'system.duration': privationEndsLabel(ends)
  });
}

/**
 * "Ate" / "Drank" for one crawler: clear this end from each Fatigued in force that waits on it; a Fatigued is deleted once no
 * end remains, so one that waited on both survives the first press.
 * @returns {Promise<Item[]>} the debuffs deleted (none for an unknown kind)
 */
async function endPrivation(actor, kind) {
  if (!PRIVATIONS[kind]) return [];
  const ended = [];
  for (const item of privationDebuffs(actor)) {
    const ends = endsOf(item);
    if (!ends.includes(kind)) continue;
    const rest = ends.filter((k) => k !== kind);
    if (rest.length) await recordAwaited(item, rest);
    else {
      await item.delete();
      ended.push(item);
    }
  }
  return ended;
}
