/**
 * What a simulated combatant carries between hits (8.5.6): the Dying countdown, a debuff's round damage and its duration,
 * and the Action flags in force. `rt` is the engine's per-combatant runtime record (`dying`, `dead`); the sim actor holds
 * the conditions. The rules are those of `dying.mjs` and the round-end tick of `combat-round-end.mjs`, over plain data.
 */
import { resolveHit } from './hit.mjs';
import { d20 } from './dice.mjs';
import { parseDiceSum, rollDiceSum } from '../rng.mjs';
import { readEffectFormula } from '../damage/effect-formula.mjs';
import { statCheckDifficulty } from '../../data/rules/difficulty-rules.mjs';
import { RULE_FLAGS } from '../tag/tag-behaviour.mjs';

/**
 * @typedef {object} SimCondition
 * @property {string} id
 * @property {string} [name] display only
 * @property {number|null} rounds rounds left; null lasts the fight
 * @property {string} [damageType] the debuff's own damage type ('' for none): a rider whose type the target is immune to is stopped (core p. 93)
 * @property {{ formula: string, type: string, bonus?: number }|null} tick damage each round, ignoring DR (p. 96); read by `readEffectFormula` (`F` is the Floor, `N bars` the holder's Health Bars); `bonus` is added to the roll
 * @property {string[]} flags `RULE_FLAGS` ids in force while it lasts
 * @property {number} flatCheck added to every check and attack of the holder
 * @property {{ toHit?: number, check?: number, damage?: number, dr?: number, evade?: number }} [flat] what a flat buff adds (8.7.4): to attacks, to every check, to damage dealt, to DR, to Evade
 */

/** A combatant standing: neither Dying nor Dead. */
export const isStanding = (rt) => !rt.dead && rt.dying === null;

/** Put a combatant down for good. */
function die(rt) {
  rt.dead = true;
  rt.dying = null;
}

/**
 * A crawler or mercenary at 0 starts the Dying countdown at its Con Mod (a Con Mod of 0 dies at once); a mob, pet or NPC dies
 * (p. 94). An actor with no zero-Health outcome is left alone.
 */
export function downed(actor, rt) {
  if (actor.zeroHealth === 'dying' && actor.dyingRounds > 0) rt.dying = actor.dyingRounds;
  else if (actor.zeroHealth !== 'none') die(rt);
}

/** Lose one round of the Dying countdown; at 0 the combatant dies. @returns {boolean} whether it died */
function loseDyingRound(rt) {
  if (rt.dying === null) return false;
  rt.dying -= 1;
  if (rt.dying > 0) return false;
  die(rt);
  return true;
}

/**
 * What a hit does to a combatant's Dying or Dead state: a hit that took the last slot downs it; a hit on a Dying one that
 * dealt damage costs it a round instead of Health (p. 94, Question 3037).
 * @param {object} actor
 * @param {object} rt
 * @param {{ isLethal: boolean, ticksDying: boolean }} hit `resolveHit`'s answer
 * @param {boolean} wasDying whether it was Dying before the hit
 * @returns {{ downed: boolean, died: boolean }}
 */
export function settleHit(actor, rt, hit, wasDying) {
  if (wasDying) return { downed: false, died: hit.ticksDying ? loseDyingRound(rt) : false };
  if (!hit.isLethal) return { downed: false, died: false };
  downed(actor, rt);
  return { downed: rt.dying !== null, died: rt.dead };
}

/**
 * Restore Health slots (or all of it): a heal of at least one slot above 0 ends Dying (Table 11, p. 97). The dead are not healed.
 * @returns {{ slots: number }} the slots restored
 */
export function applyHeal(actor, rt, { slots, full = false }) {
  if (rt.dead) return { slots: 0 };
  const hp = actor.system.attributes.hp;
  const before = hp.value;
  hp.value = full ? hp.max : Math.min(hp.max, hp.value + Math.max(0, slots) * hp.hpPerBar);
  if (hp.value > 0 && rt.dying !== null && (full || slots >= 1)) rt.dying = null;
  return { slots: Math.floor((hp.value - before) / hp.hpPerBar) };
}

/** Whether the combatant may spend Actions: not down, and no `no-actions` flag in force. */
export function actionFlags(actor, rt) {
  const flags = new Set(actor.ruleFlags);
  for (const c of actor.conditions) for (const f of c.flags) flags.add(f);
  if (rt.dying !== null || rt.dead) flags.add(RULE_FLAGS.noActions);
  return flags;
}

/** The flat bonus every check and attack of the holder carries from its conditions (injuries, woozy-type rows, a buff's `flat.check`). */
export const flatCheckOf = (actor) => actor.conditions.reduce((sum, c) => sum + (Number(c.flatCheck) || 0) + (Number(c.flat?.check) || 0), 0);

/** The names of a `SimCondition.flat` record: what a flat buff or an aura adds (8.7.4). */
export const FLAT_KEYS = Object.freeze(['toHit', 'check', 'damage', 'dr', 'evade']);

/** One figure of the conditions' `flat` records summed: `toHit`, `damage`, `dr` or `evade` (a debuff's negative value included). */
export const flatOf = (actor, key) => actor.conditions.reduce((sum, c) => sum + (Number(c.flat?.[key]) || 0), 0);

/**
 * Roll a debuff's round damage formula through the live reader (`F` for the Floor, `N bars` in the holder's Health Bars,
 * dice and whole numbers); `null` when what is left is not a sum of dice and whole numbers (the snapshot lists it).
 */
export function rollTick(rng, formula, { floor, hpPerBar }) {
  const read = readEffectFormula(formula, { floor, hpPerBar });
  if ('value' in read) return read.value;
  const parsed = parseDiceSum(read.expression);
  return parsed ? rollDiceSum(rng, parsed) : null;
}

/**
 * The round-end damage of the combatant's debuffs (Clean Up 100): each rolls its formula and lands through the hit pipeline
 * ignoring DR. A crawler the damage would drop to 0 first makes a Con check against 10 + Floor; a success ends that debuff
 * and the damage is not taken (p. 96).
 * @returns {Array<{ id: string, damage: number, hit: object|null, avoided: boolean, state: { downed: boolean, died: boolean } }>}
 */
export function tickConditions(actor, rt, { rng, floor }) {
  const events = [];
  for (const condition of [...actor.conditions]) {
    if (!condition.tick || rt.dead) continue;
    const rolled = rollTick(rng, condition.tick.formula, { floor, hpPerBar: actor.system.attributes.hp.hpPerBar });
    const damage = (rolled ?? 0) + (rolled === null ? 0 : Math.max(0, Number(condition.tick.bonus) || 0));
    if (!damage || damage <= 0) continue;
    const type = condition.tick.type || 'Physical';
    const parts = [{ type, finalDamage: damage }];
    // p. 96: the tick bypasses DR, but the holder's other Resistances and Immunities still apply (`tickRows` by debuff id)
    const matchup = actor.tickRows?.[condition.id] ?? null;
    const probe = structuredClone(actor);
    const probeHit = resolveHit({ target: probe, matchup, parts, ignoreDR: true });
    if (actor.zeroHealth === 'dying' && actor.system.attributes.hp.value > 0 && probeHit.isLethal && probeHit.hpLost > 0) {
      const check = d20(rng) + actor.system.abilities.con.mod + flatCheckOf(actor);
      if (check >= statCheckDifficulty({ floor })) {
        actor.conditions = actor.conditions.filter((c) => c !== condition);
        events.push({ id: condition.id, damage, hit: null, avoided: true, state: { downed: false, died: false } });
        continue;
      }
    }
    const wasDying = rt.dying !== null;
    const hit = resolveHit({ target: actor, matchup, parts, ignoreDR: true });
    events.push({ id: condition.id, damage, hit, avoided: false, state: settleHit(actor, rt, hit, wasDying) });
  }
  return events;
}

/**
 * Clean Up 200: each debuff with rounds counts one down and ends at 0; the Dying countdown loses a round, and at 0 the
 * combatant dies.
 * @returns {{ died: boolean }}
 */
export function countDown(actor, rt) {
  actor.conditions = actor.conditions.filter((c) => {
    if (c.rounds === null || c.rounds === undefined) return true;
    c.rounds -= 1;
    return c.rounds > 0;
  });
  return { died: loseDyingRound(rt) };
}
