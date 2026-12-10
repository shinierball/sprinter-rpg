/**
 * The pure half of reading a round-end effect formula ("5", "2 bars", "1d10+F", "2d4+2"): the Floor variable, Health Bars and
 * plain numbers are settled here; a dice expression comes back as text for the caller to roll (the live round end rolls it
 * through Foundry's `Roll`, the combat simulator through its injected RNG).
 */
import { BARS_EXPRESSION } from './resource-restore.mjs';

/** A formula with no Actor reads one Health Bar as this many HP. */
const DEFAULT_HP_PER_BAR = 4;

/**
 * @param {string|number} expr
 * @param {object} [options]
 * @param {number} [options.floor=1] what `F` stands for (a falsy Floor reads as 1)
 * @param {number|(() => number)} [options.hpPerBar] HP in one Health Bar, or a function that reads it only when the formula names bars
 * @returns {{ value: number }|{ expression: string }} a settled whole number (never below 0), or the dice expression with `F` replaced
 */
export function readEffectFormula(expr, { floor = 1, hpPerBar = DEFAULT_HP_PER_BAR } = {}) {
  if (!expr && expr !== 0) return { value: 0 };
  if (typeof expr === 'number') return { value: Math.max(0, Math.floor(expr)) };
  const str = String(expr).trim();
  if (!str) return { value: 0 };
  const barMatch = str.match(BARS_EXPRESSION);
  if (barMatch) {
    const perBar = typeof hpPerBar === 'function' ? hpPerBar() : hpPerBar;
    return { value: (parseInt(barMatch[1], 10) || 0) * perBar };
  }
  const sanitized = str.replace(/\bF\b/gi, String(Number(floor) || 1));
  if (!isNaN(Number(sanitized))) return { value: Math.max(0, Math.floor(Number(sanitized))) };
  return { expression: sanitized };
}
