/**
 * src/utils/item-check/rules/heal-formula.mjs
 * A heal formula the heal grammar cannot read heals nothing (`heal-formula.mjs`). A Spell or Skill that heals (or heals
 * over time) is checked on its base formula and on every rank break's replacement formula. A blank formula is not a
 * finding: the base falls back to 1 slot and a blank break inherits.
 */
import { registerItemRule, finding } from '../registry.mjs';
import { parseHealFormula } from '../../damage/heal-formula.mjs';

const HEALING_TYPES = new Set(['spell', 'skill']);

function check(formula, path, where, out) {
  if (typeof formula !== 'string' || !formula.trim()) return;
  const parsed = parseHealFormula(formula);
  if (!parsed.readable) out.push(finding('healing.formula-unreadable', 'broken', path, { formula: parsed.raw, words: parsed.bad.join(', '), where }));
}

registerItemRule('*', (item) => {
  const sys = item?.system ?? {};
  if (!HEALING_TYPES.has(item?.type) || !(sys.healing?.hasHealing || sys.healing?.isHoT)) return [];
  const out = [];
  check(sys.healing?.barsFormula, 'system.healing.barsFormula', 'the base formula', out);
  const breaks = sys.rankBreaks && typeof sys.rankBreaks === 'object' ? sys.rankBreaks : {};
  for (const [key, tier] of Object.entries(breaks)) {
    check(tier?.healing?.barsFormula, `system.rankBreaks.${key}.healing.barsFormula`, `the Rank ${Number(tier?.rank) || '?'} break`, out);
  }
  return out;
});
