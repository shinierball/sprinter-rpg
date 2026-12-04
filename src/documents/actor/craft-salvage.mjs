/**
 * The Salvage Skill inside `craft()` (core p. 198): after a failed step, a Rank 15 reroll of the crafting check with
 * Advantage, then the Salvage check that can save more materials than Table 47. Both are offered before the step's
 * materials are taken, so nothing is ever given back. Each runs only when a `craftReroll` / `salvageCheck` row matched the
 * step; a row that fails only its condition (the explosives limit) is offered through a Rule Break (Directive 2).
 * `options.salvage` / `options.craftReroll`: true does it without asking, false never, unset asks (and reads as false
 * when `options.interactive === false`, so no Floor clock is spent unasked).
 */
import { confirmRuleBreak } from '../../utils/rule-break.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { craftText } from '../../utils/crafting/craft-text.mjs';
import { readCheckRecord, effectiveCheck, isSuccessOutcome } from '../../utils/roll/check-assists.mjs';
import { craftGradeOf } from '../../utils/crafting/craft-flags.mjs';
import { canRerollCraft, salvageCheckWorthwhile, applySalvageCheck } from '../../utils/crafting/salvage-check.mjs';
import { MINUTES_PER_HOUR } from '../../utils/time/day-clock.mjs';

/** A plain yes or no question (not a Rule Break); false with no dialog API or when `interactive` is false. */
async function askYes(title, message, options) {
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  if (options?.interactive === false || typeof DialogV2?.confirm !== 'function') return false;
  return Boolean(await DialogV2.confirm({ window: { title }, content: `<p>${escapeAttr(message)}</p>`, modal: true }));
}

/**
 * Whether to go ahead: the caller's answer when it gave one, else a question. A blocked option asks a Rule Break and
 * records the line on `ruleBreaks`.
 */
export async function decideSalvage({ answer, blocked, title, message, breakMessage, recorded, options, ruleBreaks }) {
  if (answer === false) return false;
  if (blocked) {
    const res = await confirmRuleBreak({ title, message: breakMessage, options: { ruleBreak: options.ruleBreak === true, interactive: options.interactive } });
    if (!res.confirmed) return false;
    ruleBreaks.push(recorded);
    return true;
  }
  return answer === true ? true : askYes(title, message, options);
}

/**
 * Offer the Rank 15 reroll of a failed or near-missed crafting check. The new roll replaces the first.
 * @param {Actor} actor
 * @param {{ step: object, skill: Item, rollOptions: object, info: object, message: object, options: object, ruleBreaks: string[], spendHours: (hours: number) => Promise<void> }} params
 *   `rollOptions` are the options the step's first roll used; `spendHours` takes hours off the Floor clock
 * @returns {Promise<{ info: object, message: object, rerolled: { from: string, to: string, minutes: number }|null }>}
 */
export async function offerCraftReroll(actor, { step, skill, rollOptions, info, message, options, ruleBreaks, spendHours }) {
  const kept = { info, message, rerolled: null };
  if (!canRerollCraft(info.outcome)) return kept;
  const granted = step.modifiers?.craftReroll;
  const option = granted ?? step.modifiers?.salvageBlocked?.craftReroll;
  if (!option) return kept;
  const minutes = Math.max(0, Number(option.minutes) || 0);
  const go = await decideSalvage({
    answer: options.craftReroll,
    blocked: !granted,
    title: craftText('COG.Craft.Salvage.RerollTitle'),
    message: craftText('COG.Craft.Salvage.RerollAsk', { minutes }),
    breakMessage: craftText('COG.Craft.Salvage.RerollBlocked', { minutes }),
    recorded: craftText('COG.Craft.Salvage.RerollRecorded'),
    options,
    ruleBreaks
  });
  if (!go) return kept;
  const again = await actor.rollSkill(skill, { ...rollOptions, advantage: true });
  const grade = again ? craftGradeOf(again) : null;
  if (!grade) return kept;
  await spendHours(minutes / MINUTES_PER_HOUR);
  return { info: grade, message: again, rerolled: { from: info.outcome, to: grade.outcome, minutes } };
}

/**
 * Roll a Salvage Skill's Unopposed check and judge it (a Natural 20 or 1 counts, as `effectiveCheck` reads the card).
 * @param {Actor} actor
 * @param {Item|object} skill the Skill (or a catalog stand-in) that rolls
 * @param {object} [options] the roll options (`rollSkill`'s)
 * @returns {Promise<{ message: object, record: object, judged: { outcome: string, total: number }, success: boolean }|null>} null when the roll was declined
 */
export async function rollSalvageCheck(actor, skill, options = {}) {
  const message = await actor.rollSkill(skill, { ...options, difficulty: { mode: 'unopposed' } });
  const record = message ? readCheckRecord(message) : null;
  const judged = record ? effectiveCheck(record) : null;
  if (!judged) return null;
  return { message, record, judged, success: isSuccessOutcome(judged.outcome) };
}

/** Units a salvage list keeps, over its salvageable lines. */
const keptUnits = (lines) => lines.filter((l) => l.salvageable !== false).reduce((n, l) => n + l.kept, 0);
const neededUnits = (lines) => lines.filter((l) => l.salvageable !== false).reduce((n, l) => n + l.needed, 0);

/**
 * Offer the Salvage check after a failed step. A Success keeps the better of Table 47's result and the Skill's share of
 * each salvageable line; a failed check leaves Table 47's result.
 * @param {Actor} actor
 * @param {{ step: object, salvage: Array<object>, options: object, ruleBreaks: string[], spendHours: (hours: number) => Promise<void> }} params
 *   `salvage` is the step's lines as `evaluateSalvage` returned them (junk included)
 * @returns {Promise<{ salvage: Array<object>, check: { skillName: string, outcome: string, total: number, dc: number|null, minutes: number, success: boolean }|null }>}
 */
export async function offerSalvageCheck(actor, { step, salvage, options, ruleBreaks, spendHours }) {
  const none = { salvage, check: null };
  const granted = step.modifiers?.salvageCheck;
  const option = granted ?? step.modifiers?.salvageBlocked?.salvageCheck;
  if (!option || !salvageCheckWorthwhile(salvage, option.share)) return none;
  const skill = actor.items.get(option.skillId);
  if (!skill) return none;
  const minutes = Math.max(0, Number(option.minutes) || 0);
  const after = applySalvageCheck(salvage, option.share);
  const data = { skill: skill.name, minutes, now: keptUnits(salvage), total: neededUnits(salvage), after: keptUnits(after) };
  const go = await decideSalvage({
    answer: options.salvage,
    blocked: !granted,
    title: craftText('COG.Craft.Salvage.CheckTitle'),
    message: craftText('COG.Craft.Salvage.CheckAsk', data),
    breakMessage: craftText('COG.Craft.Salvage.CheckBlocked', data),
    recorded: craftText('COG.Craft.Salvage.CheckRecorded'),
    options,
    ruleBreaks
  });
  if (!go) return none;
  const rolled = await rollSalvageCheck(actor, skill, options);
  if (!rolled) return none;
  await spendHours(minutes / MINUTES_PER_HOUR);
  const { judged, record, success } = rolled;
  return {
    salvage: success ? after : salvage,
    check: { skillName: skill.name, outcome: judged.outcome, total: judged.total, dc: record.dc ?? null, minutes, success }
  };
}
