/**
 * A healer's diagnosis of a debuff the GM hid by hand. The book has no rule for it, so it borrows the nearest ones: First
 * Aid (core p. 192) by default, against the Unopposed Difficulty `10 + 2 × Floor` (p. 59) unless the GM typed one when
 * hiding the debuff. A Success unmasks the debuff for everyone. It is one more obstacle check kind: the healer's card
 * carries a `diagnose` reference to the debuff, and the active GM's client settles it. A diagnosis heals nothing and does not
 * spend First Aid's once-per-rest treatment (Question 2623 (a)). One healer tries once until the bearer's next Short or
 * Long Rest; another try asks a Rule Break (Question 2620 (c)).
 */
import { langText } from '../../utils/lang-text.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { confirmRuleBreak } from '../../utils/rule-break.mjs';
import { hasTriedDiagnosis, maskOf, unmaskDebuff, withDiagnosisTry } from '../../utils/effects/debuff-mask.mjs';
import { withObstacleResult } from '../../utils/obstacle/obstacle-result.mjs';
import { skillPickOptions } from '../../utils/skill/skill-pick-options.mjs';
import { OBSTACLE_CHECK_KINDS, obstacleDifficultySpec, registerObstacleCheckKind } from '../../data/rules/obstacle-rules.mjs';
import { COG_ROLL_OUTCOMES, degreeRank } from '../session/roll-outcomes.mjs';
import { ownedSkillsByQuery, skillByQuery } from './skill-by-query.mjs';

const text = langText({
  'COG.Debuff.Diagnose.Ask': '{name} feels strange. A healer can try to work out why.',
  'COG.Debuff.Diagnose.Button': 'Diagnose ({skill})',
  'COG.Debuff.Diagnose.Worked': '{healer} works out what is wrong with {bearer}: {debuff}.',
  'COG.Debuff.Diagnose.Failed': "{healer} can't tell what is wrong.",
  'COG.Debuff.Diagnose.GMTry': '{healer} tried to diagnose {debuff} on {bearer}: {outcome}.',
  'COG.Debuff.Diagnose.GMRuleBreak': '{healer} went ahead as a Rule Break (an earlier try since {bearer} last rested, or no such Skill).',
  'COG.Debuff.Diagnose.NoHealer': 'Select a token, or give your user a character, to diagnose with.',
  'COG.Debuff.Diagnose.NoSkillAtAll': '{healer} has no {skill} to roll.',
  'COG.Debuff.Diagnose.NoSkill': '{healer} has no {skill}. Roll it untrained anyway as a Rule Break?',
  'COG.Debuff.Diagnose.TriedAlready': '{healer} has already tried to work this out since {bearer} last rested. Try again anyway as a Rule Break?',
  'COG.Debuff.Diagnose.RuleBreakTitle': 'Diagnose a debuff',
  'COG.Debuff.Diagnose.Gone': 'Nothing is left to diagnose.'
});

const DIAGNOSE_KIND = 'diagnose';
const SUCCESS_RANK = degreeRank(COG_ROLL_OUTCOMES.SUCCESS);
const isSuccess = (outcome) => degreeRank(outcome) >= SUCCESS_RANK;

const resolveDoc = (uuid) => {
  if (!uuid || typeof uuid !== 'string') return null;
  try { return globalThis.fromUuidSync?.(uuid) ?? null; } catch { return null; }
};

/** The tag query that finds the Skill a mask names. */
const queryOf = (mask) => ({ any: [mask.skill] });

/** The name of the Skill a mask names, for the button. */
async function skillLabel(mask) {
  const options = await skillPickOptions(mask.skill, { first: mask.skill, firstLabel: mask.skill }).catch(() => []);
  return options.find((o) => o.value === mask.skill)?.label || mask.skill;
}

/**
 * The healer a click means: the controlled token's actor, else the user's character.
 * @returns {object|null}
 */
function clickingHealer() {
  return globalThis.canvas?.tokens?.controlled?.[0]?.actor ?? globalThis.game?.user?.character ?? null;
}

/**
 * Post the public card that asks a healer to work out a hidden debuff. Nothing when hiding by hand is off or the debuff
 * is not hidden.
 * @param {object} bearer the actor carrying the debuff
 * @param {object} item the hidden debuff
 * @returns {Promise<object|null>} the card
 */
export async function askForDiagnosis(bearer, item) {
  if (!bearer || !item) return null;
  const mask = maskOf(item);
  if (!mask) return null;
  const result = {
    kind: DIAGNOSE_KIND,
    lines: [{ text: text('COG.Debuff.Diagnose.Ask', { name: bearer.name ?? '' }), tone: 'neutral' }],
    buttons: [{ kind: DIAGNOSE_KIND, button: 'diagnose', label: text('COG.Debuff.Diagnose.Button', { skill: await skillLabel(mask) }), data: { targetUuid: item.uuid }, forPlayers: true }]
  };
  const ChatMessage = globalThis.ChatMessage;
  return ChatMessage.create(withObstacleResult({ content: '', speaker: ChatMessage.getSpeaker?.({ actor: bearer }) ?? { alias: bearer.name } }, result));
}

/** Ask one Rule Break question; the diagnosis goes ahead only on a confirm. */
async function askRuleBreak(message) {
  const verdict = await confirmRuleBreak({ title: text('COG.Debuff.Diagnose.RuleBreakTitle'), message });
  return verdict.confirmed;
}

/**
 * The Diagnose button: roll the healer's Skill against the debuff's Difficulty. A healer who has tried since the bearer's
 * last rest, or who lacks the Skill, is asked a Rule Break first (Directive 2).
 * @param {object} _message the asking card
 * @param {{ targetUuid?: string }} data
 * @returns {Promise<object|null>} the roll's card, or null when nothing was rolled
 */
async function diagnoseButton(_message, data) {
  const ui = globalThis.ui;
  const item = resolveDoc(data?.targetUuid);
  const mask = item ? maskOf(item) : null;
  if (!mask) {
    ui?.notifications?.info?.(text('COG.Debuff.Diagnose.Gone'));
    return null;
  }
  const healer = clickingHealer();
  if (!healer) {
    ui?.notifications?.warn?.(text('COG.Debuff.Diagnose.NoHealer'));
    return null;
  }
  const skill = skillByQuery(healer, queryOf(mask));
  if (!skill) {
    ui?.notifications?.warn?.(text('COG.Debuff.Diagnose.NoSkillAtAll', { healer: healer.name ?? '', skill: await skillLabel(mask) }));
    return null;
  }
  const bearer = item.parent;
  let ruleBreak = false;
  if (hasTriedDiagnosis(mask, healer.uuid)) {
    if (!(await askRuleBreak(text('COG.Debuff.Diagnose.TriedAlready', { healer: healer.name ?? '', bearer: bearer?.name ?? '' })))) return null;
    ruleBreak = true;
  }
  if (!ownedSkillsByQuery(healer, queryOf(mask)).length) {
    if (!(await askRuleBreak(text('COG.Debuff.Diagnose.NoSkill', { healer: healer.name ?? '', skill: skill.name ?? '' })))) return null;
    ruleBreak = true;
  }
  return healer.rollSkill(skill, {
    obstacle: { kind: DIAGNOSE_KIND, targetUuid: item.uuid, ruleBreak },
    difficulty: obstacleDifficultySpec(mask)
  });
}

/**
 * Settle a diagnosis card (the active GM's client). The first settle records the healer's try. A Success unmasks the
 * debuff, once: a reroll that reaches Success unmasks, a later settle at the same degree changes nothing.
 * @param {object} _message
 * @param {{ record: object, ref: object, prior: string|null, outcome: string }} ctx
 */
async function settleDiagnosis(_message, { record, ref, prior, outcome }) {
  const item = resolveDoc(ref?.targetUuid);
  const healer = resolveActorByUuid(record?.rollerUuid);
  if (!item || !healer) return null;
  const mask = maskOf(item);
  const bearer = item.parent;
  const best = degreeRank(prior) > degreeRank(outcome) ? prior : outcome;
  const worked = isSuccess(best);
  if (mask) {
    if (worked && !isSuccess(prior)) await unmaskDebuff(item);
    else if (prior === null || prior === undefined) {
      await item.update(withDiagnosisTry(mask, { actorUuid: healer.uuid, outcome, at: globalThis.game?.time?.worldTime ?? 0 }));
    }
  }
  const names = { healer: healer.name ?? '', bearer: bearer?.name ?? '', debuff: item.name ?? '' };
  const notes = [text('COG.Debuff.Diagnose.GMTry', { ...names, outcome: String(outcome).replaceAll('_', ' ') })];
  if (ref.ruleBreak === true) notes.push(text('COG.Debuff.Diagnose.GMRuleBreak', names));
  return {
    result: { lines: [{ text: text(worked ? 'COG.Debuff.Diagnose.Worked' : 'COG.Debuff.Diagnose.Failed', names), tone: worked ? 'good' : 'neutral' }] },
    gmCopy: { targets: [], notes, buttons: [] }
  };
}

/** Register the `diagnose` check kind. Called from `init`. */
export function registerDiagnoseCheckKind() {
  registerObstacleCheckKind({ id: DIAGNOSE_KIND, settle: settleDiagnosis, buttons: { diagnose: diagnoseButton } });
  return Object.keys(OBSTACLE_CHECK_KINDS).includes(DIAGNOSE_KIND);
}
