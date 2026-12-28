/**
 * The evaluator (8.8): scores every legal Action in one currency, the party's Health Bar slots expected to be saved over a short
 * horizon, so "finish the wounded mob", "Taunt off the healer" and "heal now" compare without hand-tuned priorities. It reads
 * the engine's policy `view` and never changes it. A hit is run through the live damage pipeline in dry mode (`resolveHit` on a
 * copy of the target), so DR, resistances and temporary Health count as they do in the fight.
 */
import { partsDistribution } from './dice.mjs';
import { resolveHit } from './hit.mjs';
import { flatCheckOf, actionFlags } from './conditions.mjs';
import { canPass, bandOf, reaches } from './bands.mjs';
import { isMeleeOption } from './sim-shape.mjs';
import { classifyEvade } from '../roll/check-assists.mjs';
import { RULE_FLAGS } from '../tag/tag-behaviour.mjs';
import { parseDiceSum, averageDiceSum } from '../rng.mjs';
import { healFormulaRange } from '../damage/heal-formula.mjs';
import { attackHits } from '../../documents/session/roll-outcomes.mjs';
import { opposedDifficulty } from '../../data/rules/difficulty-rules.mjs';
import { npcTableBand, npcComparison } from '../combat/npc-vs-npc.mjs';
import { readEffectFormula } from '../damage/effect-formula.mjs';
import { guideDifficulty, commandDifficulty, settleGuide, settleCommandCheck } from './companions.mjs';

/**
 * The rounds an Action's value is counted over (a kill removes a mob's damage for this many rounds; a heal keeps a crawler
 * fighting for this many). This system's reading of "a short horizon": the book gives no look-ahead.
 */
export const HORIZON_ROUNDS = 3;
/**
 * The points a damage roll's spread is cut to before it is run through the hit pipeline (each an equal share of the
 * probability). This system's reading: enough to see a kill threshold, cheap enough to score every Action every decision.
 */
const DAMAGE_QUANTILES = 9;
/** What a Move is worth next to the attack it brings into reach: this system's reading, one Action later. */
const MOVE_DISCOUNT = 0.5;
/** The d20's faces. */
const FACES = 20;

const num = (v) => Number(v) || 0;

/** The memory of spreads, Evade factors and hit chances. */
const caches = new WeakMap();
// A fight's runs share one memory: the key is the fight object every run plays from, so another floor, matchup table or actor list is another memory; each key below holds everything its value reads (a view without a holder lives for its own fight)
const cacheOf = (view) => {
  const holder = view.cacheHolder ?? view;
  if (!caches.has(holder)) caches.set(holder, new Map());
  return caches.get(holder);
};
const memo = (view, key, make) => {
  const cache = cacheOf(view);
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
};

/** Probability of each d20 face under a mode. */
const faceWeight = (mode, face) => (mode === 'advantage' ? (2 * face - 1) / (FACES * FACES) : mode === 'disadvantage' ? (2 * (FACES - face) + 1) / (FACES * FACES) : 1 / FACES);
const modeOf = (net) => (net > 0 ? 'advantage' : net < 0 ? 'disadvantage' : 'normal');
const stepsOf = (mode) => (mode === 'advantage' ? 1 : mode === 'disadvantage' ? -1 : 0);

/** The Health slots a combatant has left, temporary slots included. */
export function slotsLeftOf(actor) {
  const hp = actor.system.attributes.hp;
  return Math.ceil((num(hp.value) + num(hp.temp)) / Math.max(1, num(hp.hpPerBar))) + num(hp.tempBars?.count);
}

/** The Health slots a combatant has at most. */
export const slotsMaxOf = (actor) => {
  const hp = actor.system.attributes.hp;
  return Math.ceil(num(hp.max) / Math.max(1, num(hp.hpPerBar)));
};

/** Whether the combatant is Dying (down, with a countdown running). */
export const isDying = (view, id) => view.runtime(id).dying !== null;

/** How many attacks a combatant makes in a round at most: its attack cap, else its Actions. */
export const attacksPerRound = (actor) => (actor.actions.attackCap === null ? num(actor.actions.max) : actor.actions.attackCap);

/** `resolveHit` writes the Health pools only: a copy of those keeps the target as it was (a full clone of the system was the hot spot). */
function probeOf(target) {
  const hp = target.system.attributes.hp;
  return { ...target, system: { ...target.system, attributes: { ...target.system.attributes, hp: { ...hp, tempBars: { ...hp.tempBars } } } } };
}

/** The share of each of an option's damage parts, so a total can be split back into typed parts for the dry run. */
function partShares(option) {
  const parts = option.damage.parts;
  const means = parts.map((p) => partsDistribution([p], option.damage.multipliers).reduce((s, d) => s + d.total * d.p, 0));
  const sum = means.reduce((s, m) => s + m, 0);
  return parts.map((p, i) => ({ type: p.type, share: sum > 0 ? means[i] / sum : i === 0 ? 1 : 0 }));
}

/** A distribution cut to `n` equal-probability points, each the mean total of its slice. */
function cutDistribution(dist, n) {
  const out = [];
  let mass = 0;
  let acc = 0;
  const size = 1 / n;
  for (const { total, p } of dist) {
    let left = p;
    while (left > 1e-12) {
      const take = Math.min(left, size - mass);
      acc += take * total;
      mass += take;
      left -= take;
      if (mass >= size - 1e-12) {
        out.push(Math.round(acc / mass));
        mass = 0;
        acc = 0;
      }
    }
  }
  if (mass > 1e-9) out.push(Math.round(acc / mass));
  return { totals: out, p: 1 / out.length };
}

/**
 * The slots one hit of an option takes off a target, as `[{ p, slots, raw, lethal }]` summing to 1 (`raw` also counts the damage past the last slot): the option's damage spread
 * (cut to `DAMAGE_QUANTILES` points) run through the live damage pipeline against the target's Health now. A Critical Hit
 * is not counted. Cached per attacker source, option, target source and the target's Health.
 * @param {object} view the engine's policy view
 * @param {{ extraDr?: number }} [opts] a Catcher's DR
 */
export function slotSpread(view, attacker, option, target, { extraDr = 0, extraDamage = 0 } = {}) {
  const hp = target.system.attributes.hp;
  // What flat buffs and auras add to the attacker's damage and to the target's DR counts (8.7.4), as the engine counts it
  const added = num(view.flat?.(attacker.id)?.damage) + extraDamage;
  const dr = extraDr + num(view.flat?.(target.id)?.dr);
  const key = `spread|${view.floor}|${attacker.sourceKey}|${option.key}|${target.sourceKey}|${hp.value}|${hp.temp}|${hp.tempBars?.count}|${hp.tempBars?.currentSlotHp}|${hp.tempBars?.element}|${hp.tempBars?.passTag}|${dr}|${added}`;
  return memo(view, key, () => {
    const matchup = view.matchup(attacker, option, target);
    const { totals, p } = cutDistribution(partsDistribution(option.damage.parts, option.damage.multipliers), DAMAGE_QUANTILES);
    for (let i = 0; i < totals.length; i += 1) totals[i] = Math.max(0, totals[i] + added);
    const shares = partShares(option);
    return totals.map((total) => {
      let rest = total;
      const parts = shares.map((s, i) => {
        const amount = i === shares.length - 1 ? rest : Math.round(total * s.share);
        rest -= amount;
        return { type: s.type, finalDamage: amount, baseTotal: amount, multiplier: 1, stat: '', statMod: 0 };
      });
      const hit = resolveHit({ target: probeOf(target), matchup, parts, ignoreDR: Boolean(option.ignoreDR), extraDr: dr });
      return { p, slots: hit.slotsDealt, raw: hit.slotsDealt + num(hit.excess) / Math.max(1, num(hp.hpPerBar)), lethal: hit.isLethal };
    });
  });
}

const meanOf = (spread, field = 'slots') => spread.reduce((s, e) => s + e.p * e[field], 0);

/** The chance a crawler-side attack hits (a mob attack always does: mobs never roll, p. 253). */
export function hitChance(view, attacker, option, target, { toHit = 0 } = {}) {
  const matchup = view.matchup(attacker, option, target);
  if (!option.toHit) return matchup.npcVsNpc ? npcHitChance(matchup) : 1;
  const engaged = view.standing(target.side).some((id) => bandOf(view.zoneOf(attacker.id), view.zoneOf(id)) === 'engaged');
  let net = stepsOf(option.toHit.advantage) + num(matchup.advantage);
  if (engaged && (option.actionType === 'cast' || !isMeleeOption(option))) net -= 1;
  const mode = modeOf(Math.max(-1, Math.min(1, net)));
  const bonus = num(option.toHit.flat) + num(matchup.toHitBonus) + flatCheckOf(attacker) + num(view.flat?.(attacker.id)?.toHit) + toHit + (option.toHit.diceParts ?? []).reduce((s, t) => s + averageDiceSum(parseDiceSum(t) ?? { terms: [] }), 0);
  return memo(view, `hit|${mode}|${Math.round(bonus)}|${num(matchup.dc)}|${option.naturals?.failMax}|${option.naturals?.hitMin}`, () => {
    let chance = 0;
    for (let face = 1; face <= FACES; face += 1) {
      if (attackHits(face + Math.round(bonus), num(matchup.dc), face, option.naturals ?? null)) chance += faceWeight(mode, face);
    }
    return chance;
  });
}

/** The chance an NPC's attack on another NPC hits on Table 8 (p. 83): the d12's hit and Amazing bands, and the compare band when its number is higher. */
function npcHitChance(matchup) {
  const faces = 12;
  let chance = 0;
  for (let face = 1; face <= faces; face += 1) {
    const { band } = npcTableBand(face);
    if (band === 'hit' || band === 'amazing' || (band === 'compare' && npcComparison(matchup.npcVsNpc).isHit)) chance += 1 / faces;
  }
  return chance;
}

/**
 * The chance, over an Evade check, that the target takes each damage multiplier (0 avoided, 0.5 half, 1 full, 2 on a Natural 1).
 * @returns {Array<{ p: number, mult: number }>}
 */
function evadeOutcomes(view, target, matchup, { isArea = false, extraEvade = 0 } = {}) {
  const evade = target.evade;
  const added = num(view.flat?.(target.id)?.evade) + extraEvade + flatCheckOf(target);
  const floor = matchup.attackFloor ?? view.floor;
  const waiveExtras = actionFlags(target, { dying: null, dead: false }).has(RULE_FLAGS.noEvadeFailExtras);
  const key = `evade|${waiveExtras}|${floor}|${target.sourceKey}|${matchup.dc}|${num(matchup.evadeFlat)}|${isArea}|${evade.flat}|${evade.advantage}|${evade.areaOutcome}|${added}`;
  return memo(view, key, () => {
    const out = [];
    for (let face = 1; face <= FACES; face += 1) {
      const total = face + num(evade.flat) + num(matchup.evadeFlat) + added;
      const r = classifyEvade({ total, dc: num(matchup.dc), d20: face, isArea, areaOutcome: evade.areaOutcome ?? 'half', floor, waiveExtras });
      out.push({ p: faceWeight(evade.advantage, face), mult: r.double ? 2 : r.damageMultiplier });
    }
    return out;
  });
}

/** The mean damage multiplier of an Evade (1 when the target will not Evade). */
function evadeFactor(view, target, matchup, { isArea = false, evades = false, extraEvade = 0 } = {}) {
  return evades ? evadeOutcomes(view, target, matchup, { isArea, extraEvade }).reduce((s, e) => s + e.p * e.mult, 0) : 1;
}

/** Whether a crawler-side combatant will Evade attacks this round: it has spent the Action, or can. */
export function canEvade(view, target) {
  const r = view.runtime(target.id);
  return target.side === 'party' && r.dying === null && !r.dead && (r.evading || (view.options(target, 'evade').length > 0 && r.actionsLeft >= 1));
}

/** The slots one attack of a mob option is expected to take off a target, after the target's Evade when it will make one. */
export function slotsPerAttack(view, attacker, option, target, { evades = canEvade(view, target), extraDr = 0, raw = false, extraEvade = 0 } = {}) {
  const matchup = view.matchup(attacker, option, target);
  return meanOf(slotSpread(view, attacker, option, target, { extraDr }), raw ? 'raw' : 'slots') * evadeFactor(view, target, matchup, { isArea: Boolean(option.area), evades, extraEvade });
}

function meanSlots(view, attacker, option, target, extraDr = 0) {
  return meanOf(slotSpread(view, attacker, option, target, { extraDr }));
}

/** The slots a mob is expected to take off the party each round: its best option on each standing crawler, averaged, times its attacks. */
function mobThreat(view, mob, attacks = view.options(mob, 'attack')) {
  const targets = view.standing('party');
  if (!targets.length) return 0;
  if (!attacks.length) return 0;
  const total = targets.reduce((sum, id) => {
    const t = view.actor(id);
    return sum + Math.max(...attacks.map((o) => slotsPerAttack(view, mob, o, t)));
  }, 0);
  return (total / targets.length) * attacksPerRound(mob);
}

/** What a mob's removal is worth over the horizon. */
export const killValue = (view, mob) => mobThreat(view, mob) * HORIZON_ROUNDS;

/** The mean slots a readable heal of `option` restores (a `full` heal restores what the target is missing). */
export function healMean(option, missing) {
  if (option.heal?.full) return missing;
  const range = healFormulaRange(option.heal?.parsed, { mods: option.heal?.mods, rank: option.heal?.rank, bonus: option.heal?.bonus });
  return (range?.mean ?? 0) + num(option.bonusSlots);
}

/** Party slots a crawler's own best attack is expected to save per Action (the value of what it does while it stands). */
export function bestAttackValue(view, c, bonus = {}) {
  let best = 0;
  for (const option of c.options.filter((o) => o.kind === 'attack')) {
    for (const id of view.enemiesOf(c)) best = Math.max(best, attackValue(view, c, option, view.actor(id), { ignoreFriendly: true, ...bonus }));
  }
  return best;
}

/**
 * What the party loses while `c` is Dying: its own best attack value per round, or the slots its best heal restores, whichever
 * is greater, over the horizon. This system's reading: a Dying healer matters as much as a Dying fighter.
 */
function crawlerValue(view, c) {
  const perAction = bestAttackValue(view, c);
  const heal = Math.max(0, ...c.options.filter((o) => o.kind === 'heal').map((o) => healMean(o, 0)));
  return Math.max(perAction * Math.max(1, attacksPerRound(c)), heal) * HORIZON_ROUNDS;
}

/** The creatures on `attacker`'s side standing in the zones an area attack on `target` covers (friendly fire). */
function allyVictims(view, attacker, option, target) {
  if (!option.area) return [];
  const zone = view.zoneOf(target.id);
  const wide = num(option.area.feet) >= 30;
  return view.standing(attacker.side).filter((id) => id !== attacker.id && Math.abs(view.zoneOf(id) - zone) <= (wide ? 1 : 0));
}

/**
 * The value of one attack of `attacker` on mob `target`: the chance it hits, times the share of the mob's remaining slots it
 * removes (a kill removes all of it), times the mob's `killValue`; less the slots an area costs allies in the zones it covers.
 */
export function attackValue(view, attacker, option, target, { ignoreFriendly = false, toHit = 0, damage = 0 } = {}) {
  const left = Math.max(1, slotsLeftOf(target));
  const spread = slotSpread(view, attacker, option, target, { extraDamage: damage });
  const share = spread.reduce((s, e) => s + e.p * (e.lethal ? 1 : Math.min(1, e.slots / left)), 0);
  const pHit = hitChance(view, attacker, option, target, { toHit });
  let value = pHit * share * killValue(view, target);
  if (!ignoreFriendly) {
    for (const id of allyVictims(view, attacker, option, target)) value -= pHit * meanSlots(view, attacker, option, view.actor(id));
  }
  return value;
}

/** The slots the attacks already declared at `target` are expected to take off it this round, counting the damage past its last slot. */
export function incomingSlots(view, target, { evades = canEvade(view, target) } = {}) {
  return view.declaredAt(target.id).reduce((sum, d) => {
    const attacker = view.actor(d.attackerId);
    const option = attacker.options.find((o) => o.key === d.optionKey);
    return option ? sum + slotsPerAttack(view, attacker, option, target, { evades, raw: true }) : sum;
  }, 0);
}

/**
 * Evading: for every attack declared at `c`, the slots the Evade is expected to keep off it, plus the crawler's own value when
 * the attacks are expected to drop it and the Evade expected to stop that.
 */
export function evadeValue(view, c) {
  const left = slotsLeftOf(c);
  let saved = 0;
  let without = 0;
  let withEvade = 0;
  for (const d of view.declaredAt(c.id)) {
    const attacker = view.actor(d.attackerId);
    const option = attacker.options.find((o) => o.key === d.optionKey);
    if (!option) continue;
    const mean = meanSlots(view, attacker, option, c);
    const factor = evadeFactor(view, c, view.matchup(attacker, option, c), { isArea: Boolean(option.area), evades: true });
    saved += mean * (1 - factor);
    without += mean;
    withEvade += mean * factor;
  }
  return saved + (without >= left && withEvade < left ? crawlerValue(view, c) : 0);
}

/** The slots a heal puts back on `target` and the value of keeping it standing (see 8.8 "Heal"). */
export function healValue(view, healer, slots, target, { beforeDamage = false } = {}) {
  const missing = Math.max(0, slotsMaxOf(target) - slotsLeftOf(target));
  const dying = isDying(view, target.id);
  const restored = dying ? Math.min(slots, slotsMaxOf(target)) : Math.min(slots, missing);
  let value = restored;
  if (dying && slots >= 1 && view.runtime(target.id).dying <= 1) value += crawlerValue(view, target);
  if (beforeDamage && !dying) {
    const incoming = incomingSlots(view, target);
    const left = slotsLeftOf(target);
    if (incoming >= left && incoming < left + slots) value += crawlerValue(view, target);
  }
  return value;
}

/** Redirecting an attack from `ally` to `taker`: `chance` of success times the slots it saves (what `ally` would take less what `taker` takes). */
export function redirectValue(view, ally, taker, { chance = 1, extraDr = 0, evades = false, only = null } = {}) {
  let best = 0;
  for (const d of view.declaredAt(ally.id)) {
    if (only && d.attackerId !== only) continue;
    const attacker = view.actor(d.attackerId);
    const option = attacker.options.find((o) => o.key === d.optionKey);
    if (!option) continue;
    const onAlly = slotsPerAttack(view, attacker, option, ally);
    const onTaker = slotsPerAttack(view, attacker, option, taker, { evades, extraDr });
    best = Math.max(best, onAlly - onTaker);
  }
  return chance * best;
}

/** The chance a Taunt check of `checkFlat` beats the mob's opposed Difficulty (a d20 and a flat figure). */
export function tauntChance(view, taunter, option, mob) {
  const dc = opposedDifficulty({ mod: mob.system.abilities.int.mod, floor: view.floor });
  const need = dc - num(option.checkFlat) - flatCheckOf(taunter);
  return Math.min(1, Math.max(0, (FACES + 1 - need) / FACES));
}

/** The chance an assist die of `formula` covers a shortfall. */
export function assistChance(formula, shortfall) {
  const parsed = parseDiceSum(formula);
  if (!parsed) return 0;
  if (shortfall <= 0) return 1;
  let dist = new Map([[0, 1]]);
  for (const term of parsed.terms) {
    for (let k = 0; k < ('n' in term ? 1 : term.count); k += 1) {
      const next = new Map();
      for (const [sum, p] of dist) {
        if ('n' in term) next.set(sum + term.n, (next.get(sum + term.n) ?? 0) + p);
        else for (let face = 1; face <= term.sides; face += 1) next.set(sum + face, (next.get(sum + face) ?? 0) + p / term.sides);
      }
      dist = next;
    }
  }
  return [...dist].filter(([sum]) => sum >= shortfall).reduce((s, [, p]) => s + p, 0);
}

/**
 * Whether the actor can step toward the enemy now (8.4.2): the way is not blocked by the screening rule.
 * @returns {number} the direction (+1 or -1), or 0
 */
export function moveDirection(view, actor) {
  const enemyZones = view.enemiesOf(actor).filter((id) => !view.runtime(id).dead).map((id) => view.zoneOf(id));
  if (!enemyZones.length) return 0;
  const here = view.zoneOf(actor.id);
  const nearest = enemyZones.reduce((a, b) => (Math.abs(b - here) < Math.abs(a - here) ? b : a));
  const dir = Math.sign(nearest - here);
  if (dir === 0) return 0;
  if (here === 0) {
    const inClash = (side) => view.standing(side).filter((id) => view.zoneOf(id) === 0).length;
    const enemySide = actor.side === 'party' ? 'mobs' : 'party';
    if (!canPass(inClash(actor.side), inClash(enemySide))) return 0;
  }
  return dir;
}

/** The value of a Move: the best attack it brings into reach next Action, discounted once. */
export function moveValue(view, actor) {
  const dir = moveDirection(view, actor);
  if (!dir) return 0;
  const there = view.zoneOf(actor.id) + dir;
  let best = 0;
  for (const option of actor.options.filter((o) => o.kind === 'attack')) {
    for (const id of view.enemiesOf(actor)) {
      const enemy = view.actor(id);
      if (!reaches(option.reachFeet, view.zoneOf(actor.id), view.zoneOf(id)) && reaches(option.reachFeet, there, view.zoneOf(id))) best = Math.max(best, attackValue(view, actor, option, enemy));
    }
  }
  return best * MOVE_DISCOUNT;
}

// -- pets, minions, auras and buffs (8.7, 8.8) ---------------------------------------------------------------------------------

/** What a mob-side or party-side actor takes off the party each round at most (its threat), for a minion's worth. */
const attackCount = (actor) => Math.max(1, attacksPerRound(actor));

/**
 * Guide a pet: the chance of each state the check can settle on, times the pet's attacks that state allows (a Guided pet attacks
 * once a round, a Frenzied one with every Action), times what one of its attacks is worth, over the horizon.
 */
export function guideValue(view, owner, option) {
  const pet = view.actor(option.companionId);
  const perAttack = bestAttackValue(view, pet);
  if (perAttack <= 0) return 0;
  const dc = guideDifficulty({ intMod: num(pet.system.abilities.int.mod), floor: view.floor });
  let attacks = 0;
  for (let face = 1; face <= FACES; face += 1) {
    const { state } = settleGuide({ total: face + num(option.checkFlat) + flatCheckOf(owner), d20: face, dc });
    attacks += (state === 'free' ? num(pet.actions.max) : state === 'limited' ? 1 : 0) / FACES;
  }
  return attacks * perAttack * HORIZON_ROUNDS;
}

/** The chance a split creature's command check succeeds (the Difficulty is Unopposed). */
function commandChance(view, owner, option) {
  if (!option.checked) return 1;
  const dc = commandDifficulty({ floor: view.floor });
  let chance = 0;
  for (let face = 1; face <= FACES; face += 1) {
    if (settleCommandCheck({ total: face + num(option.checkFlat) + flatCheckOf(owner), d20: face, dc, commanded: [], group: ['x'] }).success) chance += 1 / FACES;
  }
  return chance;
}

/** Command minions: each one's attack value a round over the horizon, times the chance the order lands. */
export function commandValue(view, owner, option) {
  const worth = view.orderable(option).reduce((sum, id) => {
    const minion = view.actor(id);
    return sum + bestAttackValue(view, minion) * attackCount(minion) * HORIZON_ROUNDS;
  }, 0);
  return worth * commandChance(view, owner, option);
}

/**
 * A mob-side controller's order (8.9.4): the slots its uncommanded minions are expected to take off the party each round,
 * and the slots its own best attack is.
 * @returns {{ minions: number, own: number }}
 */
export function minionOrderWorth(view, controller, option) {
  return { minions: view.orderable(option).reduce((sum, id) => sum + mobThreat(view, view.actor(id), view.actor(id).options.filter((o) => o.kind === 'attack')), 0), own: mobThreat(view, controller) };
}

/** The slots a mob is expected to take off the party each round, with `bonus` on the target's defence, spread over the party. */
function incomingPerRound(view, target, bonus = {}) {
  const attackers = view.enemiesOf(target).filter((id) => !view.runtime(id).dead).map((id) => view.actor(id));
  const total = attackers.reduce((sum, e) => {
    const options = view.options(e, 'attack');
    return sum + (options.length ? Math.max(...options.map((o) => slotsPerAttack(view, e, o, target, bonus))) * attacksPerRound(e) : 0);
  }, 0);
  return total / Math.max(1, view.standing(target.side).length);
}

/**
 * What a flat bonus is worth to `member` each round: the slots its attacks gain (through the hit chance and the damage spread
 * with and without the bonus) and the slots it would no longer take (through its DR and Evade with and without).
 * @param {{ toHit?: number, check?: number, damage?: number, dr?: number, evade?: number }} flat
 */
function bonusValue(view, member, flat) {
  const toHit = num(flat.toHit) + num(flat.check);
  const attackGain = (toHit || num(flat.damage)) ? (bestAttackValue(view, member, { toHit, damage: num(flat.damage) }) - bestAttackValue(view, member)) * attackCount(member) : 0;
  const defenceGain = (num(flat.dr) || num(flat.evade)) ? incomingPerRound(view, member) - incomingPerRound(view, member, { extraDr: num(flat.dr), extraEvade: num(flat.evade) }) : 0;
  return Math.max(0, attackGain) + Math.max(0, defenceGain);
}

const roundsOf = (rounds) => Math.min(HORIZON_ROUNDS, rounds === null || rounds === undefined ? HORIZON_ROUNDS : rounds);

/** The value of a flat buff on one recipient: its per-round worth over the rounds it lasts (capped at the horizon). */
export function buffValue(view, option, recipient) {
  return bonusValue(view, recipient, option.buff.flat) * roundsOf(option.buff.rounds);
}

/** The slots one pulse of an aura's damage is expected to take off `enemy` (a dry run through the hit pipeline, DR and Resistances counted). */
function pulseSlots(view, holder, aura, enemy) {
  const read = readEffectFormula(aura.damage.formula, { floor: view.floor, hpPerBar: holder.system.attributes.hp.hpPerBar });
  const mean = 'value' in read ? read.value : averageDiceSum(parseDiceSum(read.expression) ?? { terms: [] });
  const hit = resolveHit({ target: probeOf(enemy), matchup: view.matchup(holder, { key: aura.key }, enemy), parts: [{ type: aura.damage.type || 'Physical', finalDamage: Math.round(mean) }] });
  return { slots: hit.slotsDealt, lethal: hit.isLethal };
}

/**
 * Raising an aura: once, the temporary slots it gives members that have none; each round of its life, what its bonuses are worth
 * to the allies in reach, the slots it heals, and the share of each enemy in reach it removes (a kill removes all of it).
 */
export function auraValue(view, holder, option) {
  const { aura } = option;
  const { allies, enemies } = view.auraMembers(holder.id, aura);
  const friends = [holder.id, ...allies].map((id) => view.actor(id));
  const once = aura.tempBars.slots > 0 ? friends.filter((a) => num(a.system.attributes.hp.tempBars?.count) <= 0).length * aura.tempBars.slots : 0;
  let perRound = [holder.id, ...allies].reduce((sum, id) => sum + bonusValue(view, view.actor(id), { toHit: aura.bonuses.attack, damage: aura.bonuses.damage, evade: aura.bonuses.evade }), 0);
  if (aura.healBars > 0) {
    const rounds = aura.isHoT ? aura.hotRounds : 1;
    perRound += friends.reduce((sum, a) => sum + Math.min(aura.healBars * rounds, Math.max(0, slotsMaxOf(a) - slotsLeftOf(a))), 0);
  }
  if (aura.damage) {
    perRound += enemies.reduce((sum, id) => {
      const enemy = view.actor(id);
      const hit = pulseSlots(view, holder, aura, enemy);
      return sum + (hit.lethal ? 1 : Math.min(1, hit.slots / Math.max(1, slotsLeftOf(enemy)))) * killValue(view, enemy);
    }, 0);
  }
  return once + perRound * roundsOf(aura.roundsLeft);
}
