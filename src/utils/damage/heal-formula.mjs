/**
 * The heal formula grammar: what `healing.barsFormula` (and a rank break's override of it) may say. A closed token
 * grammar of `+`-joined terms, case-insensitive, spaces ignored: a whole number (`2`), dice `NdM` (`d6` is `1d6`), a Stat
 * name (its Mod), `rank` (the item's Rank damage die, Table 37) and `full` (heal to the target's maximum; the whole
 * formula only). Anything else makes the whole formula unreadable: no silent partial read.
 *
 * Pure: the parser and the compiler to a Foundry `Roll` formula. The roller is `rollHealing` (use-card-parts.mjs).
 */
import { firstScalar } from '../first-scalar.mjs';
import { getRankDamageDie } from '../../data/rank-dice.mjs';
import { STAT_KEYS } from '../../models/actors/actor-derivation.mjs';

const HEAL_FULL_WORD = 'full';
const HEAL_RANK_DIE_WORD = 'rank';
/** A term may roll at most this many dice, each with at least two and at most this many sides. */
const HEAL_MAX_DICE = 20;
const HEAL_MIN_SIDES = 2;
const HEAL_MAX_SIDES = 100;

/**
 * @typedef {{ kind: 'int', n: number } | { kind: 'dice', count: number, sides: number } | { kind: 'stat', stat: string } | { kind: 'rankDie' }} HealTerm
 * @typedef {{ readable: boolean, full: boolean, terms: HealTerm[], bad: string[], raw: string }} ParsedHeal
 */

/**
 * Read a heal formula. A blank formula is unreadable with nothing named; `full` with another term is unreadable and names
 * `full`.
 * @param {*} raw the stored formula (a scalar may arrive as an array or a comma list)
 * @returns {ParsedHeal}
 */
export function parseHealFormula(raw) {
  const text = String(firstScalar(raw, '')).trim();
  const unreadable = (bad) => ({ readable: false, full: false, terms: [], bad, raw: text });
  if (!text) return unreadable([]);
  const words = text.toLowerCase().replace(/\s+/g, '').split('+');
  if (words.includes(HEAL_FULL_WORD)) {
    return words.length === 1 ? { readable: true, full: true, terms: [], bad: [], raw: text } : unreadable([HEAL_FULL_WORD]);
  }
  const terms = [];
  const bad = [];
  for (const word of words) {
    const term = readTerm(word);
    if (term) terms.push(term);
    else bad.push(word);
  }
  return bad.length ? unreadable(bad) : { readable: true, full: false, terms, bad: [], raw: text };
}

function readTerm(word) {
  if (/^\d+$/.test(word)) return { kind: 'int', n: parseInt(word, 10) };
  const dice = /^(\d*)d(\d+)$/.exec(word);
  if (dice) {
    const count = dice[1] === '' ? 1 : parseInt(dice[1], 10);
    const sides = parseInt(dice[2], 10);
    return count >= 1 && count <= HEAL_MAX_DICE && sides >= HEAL_MIN_SIDES && sides <= HEAL_MAX_SIDES ? { kind: 'dice', count, sides } : null;
  }
  if (STAT_KEYS.includes(word)) return { kind: 'stat', stat: word };
  if (word === HEAL_RANK_DIE_WORD) return { kind: 'rankDie' };
  return null;
}

/** The dice and the flat part of a Rank damage die at a Rank (Rank 1 is a flat 1, Rank 0 nothing). */
function rankDieParts(rank) {
  const die = getRankDamageDie(rank);
  return { dice: die.parts ?? [], flat: die.value || 0 };
}

/**
 * The Foundry `Roll` formula of a readable, non-`full` heal: the dice, then the flat part (numbers, Stat Mods, a Rank
 * die's flat, the break bonus). No `@` references. `null` for `full` and for an unreadable formula.
 * @param {ParsedHeal} parsed
 * @param {{ mods?: Record<string, number>, rank?: number, bonus?: number }} ctx `mods` the Stat Mods, `rank` the acting Rank,
 *   `bonus` the reached rank breaks' `barsBonus`
 * @returns {string|null}
 */
export function healRollFormula(parsed, { mods = {}, rank = 0, bonus = 0 } = {}) {
  if (!parsed?.readable || parsed.full) return null;
  const dice = [];
  let flat = Number(bonus) || 0;
  for (const term of parsed.terms) {
    if (term.kind === 'int') flat += term.n;
    else if (term.kind === 'dice') dice.push({ count: term.count, sides: term.sides });
    else if (term.kind === 'stat') flat += Number(mods[term.stat]) || 0;
    else {
      const die = rankDieParts(rank);
      dice.push(...die.dice);
      flat += die.flat;
    }
  }
  const diceText = dice.map(({ count, sides }) => `${count}d${sides}`).join(' + ');
  if (!diceText) return String(flat);
  if (flat === 0) return diceText;
  return `${diceText} ${flat < 0 ? '-' : '+'} ${Math.abs(flat)}`;
}

/**
 * The least, most and average slots a readable, non-`full` heal restores, with the heal's floor of 1 slot applied to each.
 * `null` for `full` and for an unreadable formula. Same context as `healRollFormula`.
 * @param {ParsedHeal} parsed
 * @param {{ mods?: Record<string, number>, rank?: number, bonus?: number }} ctx
 * @returns {{ min: number, max: number, mean: number }|null}
 */
export function healFormulaRange(parsed, { mods = {}, rank = 0, bonus = 0 } = {}) {
  if (!parsed?.readable || parsed.full) return null;
  let min = 0;
  let max = 0;
  let mean = 0;
  const addFlat = (n) => { min += n; max += n; mean += n; };
  const addDice = (count, sides) => { min += count; max += count * sides; mean += (count * (sides + 1)) / 2; };
  addFlat(Number(bonus) || 0);
  for (const term of parsed.terms) {
    if (term.kind === 'int') addFlat(term.n);
    else if (term.kind === 'dice') addDice(term.count, term.sides);
    else if (term.kind === 'stat') addFlat(Number(mods[term.stat]) || 0);
    else {
      const die = rankDieParts(rank);
      for (const { count, sides } of die.dice) addDice(count, sides);
      addFlat(die.flat);
    }
  }
  return { min: Math.max(1, min), max: Math.max(1, max), mean: Math.max(1, mean) };
}

const statLabel = (stat) => `${stat[0].toUpperCase()}${stat.slice(1)} Mod`;

/**
 * A heal formula as a card or sheet reads it: `1d6`, `full`, `Rank die (1d8 + 1d6) + 3`. An unreadable one is its own text.
 * @param {ParsedHeal} parsed
 * @param {{ rank?: number }} [ctx]
 * @returns {string}
 */
export function healFormulaText(parsed, { rank } = {}) {
  if (!parsed?.readable) return parsed?.raw ?? '';
  if (parsed.full) return HEAL_FULL_WORD;
  return parsed.terms.map((term) => {
    if (term.kind === 'int') return String(term.n);
    if (term.kind === 'dice') return `${term.count}d${term.sides}`;
    if (term.kind === 'stat') return statLabel(term.stat);
    if (rank === undefined) return 'Rank die';
    const die = rankDieParts(rank);
    return `Rank die (${die.dice.length ? die.dice.map(({ count, sides }) => `${count}d${sides}`).join(' + ') : die.flat})`;
  }).join(' + ');
}
