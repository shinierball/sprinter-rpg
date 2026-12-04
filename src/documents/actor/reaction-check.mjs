/**
 * What a social Skill Check does with the reactions its observer shows (D13). Each line the roller left ticked adds
 * its reason to the roll; giving up an Advantage is free, and giving up a Disadvantage is a Rule Break (Directive 2).
 */
import { confirmRuleBreak, askOptions, RULE_BREAK_REFUSALS } from '../../utils/rule-break.mjs';
import { langText } from '../../utils/lang-text.mjs';

const notify = (level, message) => globalThis.ui?.notifications?.[level]?.(message);
const text = langText({
  'COG.Reactions.Check.IgnoreTitle': 'Ignore a reaction',
  'COG.Reactions.Check.IgnoreConfirm': 'Ignore the Disadvantage from {labels}? This is a Rule Break.'
});

/**
 * Settle the ticked lines of `reactionCheckLines` into the reasons `getRollAdvantageState` takes. A key that is not one
 * of the lines is ignored. Every unticked Disadvantage line is named in one Rule Break confirm: confirmed, they drop and
 * `ruleBreak` is true; refused, they apply.
 * @param {{ key: string, mode: string, label: string }[]} lines
 * @param {string[]} keys the ticked line keys
 * @param {object} [options] roll options (`ruleBreak`, `interactive`)
 * @returns {Promise<{ advantages: string[], disadvantages: string[], ruleBreak: boolean }>}
 */
export async function settleReactionLines(lines, keys, options = {}) {
  const ticked = new Set((keys ?? []).filter((k) => typeof k === 'string'));
  const advantages = [];
  const disadvantages = [];
  const ignored = [];
  for (const line of lines ?? []) {
    const isAdvantage = line.mode === 'advantage';
    if (ticked.has(line.key)) (isAdvantage ? advantages : disadvantages).push(line.label);
    else if (!isAdvantage) ignored.push(line);
  }
  let ruleBreak = false;
  if (ignored.length) {
    const message = text('COG.Reactions.Check.IgnoreConfirm', { labels: ignored.map((l) => l.label).join(', ') });
    const res = await confirmRuleBreak({ title: text('COG.Reactions.Check.IgnoreTitle'), message, reason: message, options: askOptions(options) });
    if (res.confirmed) ruleBreak = true;
    else {
      if (res.refusal !== RULE_BREAK_REFUSALS.CANCELLED) notify('warn', res.reason);
      disadvantages.push(...ignored.map((l) => l.label));
    }
  }
  return { advantages, disadvantages, ruleBreak };
}
