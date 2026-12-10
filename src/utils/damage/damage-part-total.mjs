/**
 * One damage part's roll, in two pure halves around the dice: what to roll (`damagePartRoll`) and what the rolled total
 * becomes (`damagePartResult`: the Stat Mod and flat value added, a base result multiplier applied to the dice only, the
 * damage multiplier applied, floored at 0). The live attack and spell rollers and the combat simulator all call
 * `damagePartResult`, so a part's number has one definition.
 */

/** Whether a damage part carries a base result multiplier (its rolled dice total is multiplied). */
function hasResultMultiplier(part) {
  return part?.resultMultiplier !== undefined && part?.resultMultiplier !== null;
}

/** The part's Stat Mod when it is stat-driven, else 0. */
const statAdd = (part) => (part.stat ? Number(part.statMod) || 0 : 0);

/** The part's written formula (`1d8 + 3 - 1`), as the card shows it. */
function formulaOf(part) {
  const words = [];
  if (part.dice) words.push(part.dice);
  if (part.stat && part.statMod) words.push(part.statMod >= 0 ? `+ ${part.statMod}` : `- ${Math.abs(part.statMod)}`);
  if (part.value) {
    if (!part.dice && !part.stat) words.push(String(part.value));
    else words.push(part.value >= 0 ? `+ ${part.value}` : `- ${Math.abs(part.value)}`);
  }
  return words.join(' ').trim() || '0';
}

/**
 * What the live roller rolls for a part: the dice alone when a result multiplier applies to them (the Stat Mod and value come
 * after the multiplication), else the whole formula; '' for a flat part, which rolls nothing.
 * @param {object} part
 * @returns {string}
 */
export function damagePartRoll(part) {
  if (!part?.dice) return '';
  return hasResultMultiplier(part) ? String(part.dice) : formulaOf(part);
}

/**
 * What a part deals once it is rolled.
 * @param {object} part a damage part (`dice`, `stat`, `statMod`, `value`, `resultMultiplier`)
 * @param {number} rolled the total of `damagePartRoll(part)`, or with `diceOnly` the total of `part.dice` alone (0 for a flat part)
 * @param {number} multiplier the damage multiplier for the part's type
 * @param {{ diceOnly?: boolean }} [opts] `diceOnly`: the caller rolled the dice and not the Stat Mod and value (the simulator)
 * @returns {object} the part with `formula`, `baseTotal`, `finalDamage` and `multiplier`
 */
export function damagePartResult(part, rolled, multiplier, { diceOnly = false } = {}) {
  const formula = formulaOf(part);
  const dice = part.dice ? Number(rolled) || 0 : 0;
  const multiplied = hasResultMultiplier(part) && part.dice;
  const baseTotal = multiplied
    ? dice * part.resultMultiplier + statAdd(part) + (Number(part.value) || 0)
    : dice + (!part.dice || diceOnly ? statAdd(part) + (Number(part.value) || 0) : 0);
  return {
    ...part,
    formula: multiplied ? `(${part.dice}) x ${part.resultMultiplier}${formula.slice(part.dice.length)}` : formula,
    baseTotal,
    finalDamage: Math.max(0, Math.floor(baseTotal * multiplier)),
    multiplier
  };
}
