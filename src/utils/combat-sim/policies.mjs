/**
 * The policies the round engine asks (8.5, 8.8, 8.9): how the crawlers play (three presets over one evaluator) and how the mobs
 * pick targets (the threat score with the GM's pins). A policy pair is made once per fight: it keeps what it watched the fight
 * do (`observedLedger`) and never changes the view it is given.
 */
import {
  attackValue, bestAttackValue, healMean, healValue, evadeValue, redirectValue, tauntChance, assistChance, moveValue,
  slotsLeftOf, incomingSlots, canEvade, killValue, isDying, moveDirection, HORIZON_ROUNDS,
  guideValue, commandValue, auraValue, buffValue, minionOrderWorth
} from './evaluator.mjs';
import { observedLedger, rankedAttacks } from './threat.mjs';
import { reaches } from './bands.mjs';
import { rngIndex, rngPick } from '../rng.mjs';

/**
 * How finely a preset's mistake rate is rolled: one die of this many sides per decision. This system's reading: three
 * decimals are more than the rates need.
 */
const MISTAKE_RESOLUTION = 1000;

/**
 * The crawler policy presets (8.8). Every field is this system's reading of how a table plays; Calibration after 10.70g
 * adjusts Average.
 * - `labelKey`/`hintKey`: the window's lang keys (10.70g).
 * - `sharedFocus`/`focusBonus`: one focus mob for the whole party (highest `killValue` per attack needed); an attack on it is
 *   worth `focusBonus` more.
 * - `healBelow`: heal a standing ally only under this share of its slots (a Dying ally is always healed; 0 heals only the Dying).
 * - `interrupts`: what Step 2 offers.
 * - `intervene`: whether the crawler adds its assist die to an ally's Near Miss.
 * - `orders`: when it guides a pet or commands minions: `positive` (whenever the value is positive), `idle` (when no attack is
 *   worth more), `stuck` (when no attack is possible). Read by the pet and minion orders when the snapshot offers them.
 * - `mistakeRate`: the chance an Action is a random legal attack on a random reachable mob instead of the best.
 * - `potions`: `selfOnly` drinks only for itself; `below` overrides `healBelow` for a potion (null: the same as a heal).
 */
export const POLICY_PRESETS = Object.freeze({
  coordinated: Object.freeze({
    id: 'coordinated', labelKey: 'COG.CombatSim.Preset.Coordinated.Label', hintKey: 'COG.CombatSim.Preset.Coordinated.Hint', sharedFocus: true, focusBonus: 0.25, healBelow: 0.5, interrupts: Object.freeze(['evade', 'heal', 'taunt', 'catcher']),
    intervene: true, orders: 'positive', mistakeRate: 0, potions: Object.freeze({ selfOnly: false, below: null })
  }),
  average: Object.freeze({
    id: 'average', labelKey: 'COG.CombatSim.Preset.Average.Label', hintKey: 'COG.CombatSim.Preset.Average.Hint', sharedFocus: false, focusBonus: 0, healBelow: 0.3, interrupts: Object.freeze(['evade', 'heal', 'taunt']),
    intervene: false, orders: 'idle', mistakeRate: 0.15, potions: Object.freeze({ selfOnly: false, below: null })
  }),
  sloppy: Object.freeze({
    id: 'sloppy', labelKey: 'COG.CombatSim.Preset.Sloppy.Label', hintKey: 'COG.CombatSim.Preset.Sloppy.Hint', sharedFocus: false, focusBonus: 0, healBelow: 0, interrupts: Object.freeze(['evade']),
    intervene: false, orders: 'stuck', mistakeRate: 0.35, potions: Object.freeze({ selfOnly: true, below: 0.2 })
  })
});

/** The default preset id. */
export const DEFAULT_PRESET = 'coordinated';

const fractionLeft = (actor) => {
  const hp = actor.system.attributes.hp;
  return slotsLeftOf(actor) / Math.max(1, Math.ceil(Number(hp.max) / Math.max(1, Number(hp.hpPerBar))));
};

/** Whether a heal on `target` is worth considering under the preset's threshold: it is Dying, or under `below` of its slots. */
const wantsHeal = (view, target, below) => isDying(view, target.id) || fractionLeft(target) < below;

/** The one mob the whole party attacks: highest `killValue` per attack the party needs to drop it. */
function focusOf(view, actor) {
  const attackers = view.standing(actor.side).map((id) => view.actor(id));
  let best = null;
  for (const id of view.enemiesOf(actor)) {
    const mob = view.actor(id);
    const perAttack = attackers.reduce((sum, a) => {
      const values = view.options(a, 'attack').map((o) => attackValue(view, a, o, mob, { ignoreFriendly: true }));
      return sum + Math.max(0, ...values);
    }, 0);
    if (perAttack <= 0) continue;
    const kv = killValue(view, mob);
    const needed = Math.max(1, Math.ceil(slotsLeftOf(mob) / Math.max(1e-9, perAttack / Math.max(1e-9, kv))));
    const score = kv / needed;
    if (!best || score > best.score) best = { id, score };
  }
  return best?.id ?? null;
}

const lift = (value, bonus) => (value > 0 ? value * (1 + bonus) : value);

/** Heals (spell or gear) and potions the actor might use on allies now, each with its value. */
function healCandidates(view, actor, preset, { beforeDamage = false } = {}) {
  const out = [];
  const allies = view.alliesOf(actor).map((id) => view.actor(id));
  for (const option of view.options(actor, 'heal')) {
    const reached = allies.filter((a) => reaches(option.reachFeet, view.zoneOf(actor.id), view.zoneOf(a.id)));
    const wanted = (a) => wantsHeal(view, a, preset.healBelow) || (beforeDamage && incomingSlots(view, a) >= slotsLeftOf(a));
    const slotsFor = (a) => healMean(option, Math.max(0, Math.ceil(a.system.attributes.hp.max / a.system.attributes.hp.hpPerBar) - slotsLeftOf(a)));
    if (option.singleTarget === false) {
      const targets = reached.filter(wanted);
      const value = targets.reduce((s, a) => s + healValue(view, actor, slotsFor(a), a, { beforeDamage }), 0);
      if (targets.length) out.push({ kind: 'heal', optionKey: option.key, targetId: actor.id, value });
    } else {
      for (const a of reached.filter(wanted)) out.push({ kind: 'heal', optionKey: option.key, targetId: a.id, value: healValue(view, actor, slotsFor(a), a, { beforeDamage }) });
    }
  }
  const below = preset.potions.below ?? preset.healBelow;
  for (const option of beforeDamage ? [] : view.options(actor, 'potion')) {
    for (const a of allies) {
      if (preset.potions.selfOnly && a.id !== actor.id) continue;
      if (a.id !== actor.id && view.zoneOf(a.id) !== view.zoneOf(actor.id)) continue;
      if (!wantsHeal(view, a, below)) continue;
      out.push({ kind: 'potion', optionKey: option.key, targetId: a.id, value: healValue(view, actor, Number(option.bars) || 0, a) });
    }
  }
  return out;
}

/**
 * The pet and minion orders (guide, command), the auras and the flat buffs the actor might use now, each with its value.
 * An order carries `order: true` for the `orders` preset field.
 */
function companionCandidates(view, actor) {
  const out = [];
  for (const option of view.options(actor, 'guide')) out.push({ kind: 'guide', optionKey: option.key, order: true, value: guideValue(view, actor, option) });
  for (const option of view.options(actor, 'command')) out.push({ kind: 'command', optionKey: option.key, order: true, value: commandValue(view, actor, option) });
  for (const option of view.options(actor, 'aura')) out.push({ kind: 'aura', optionKey: option.key, value: auraValue(view, actor, option) });
  for (const option of view.options(actor, 'buff')) {
    const lacking = (a) => !a.conditions.some((c) => c.id === option.buff.id);
    const reached = view.alliesOf(actor).map((id) => view.actor(id)).filter((a) => option.targets === 'self' ? a.id === actor.id : reaches(option.reachFeet, view.zoneOf(actor.id), view.zoneOf(a.id)));
    if (option.targets === 'one') {
      for (const a of reached.filter(lacking)) out.push({ kind: 'buff', optionKey: option.key, targetId: a.id, value: buffValue(view, option, a) });
    } else {
      const value = reached.filter(lacking).reduce((sum, a) => sum + buffValue(view, option, a), 0);
      if (value > 0 || reached.some(lacking)) out.push({ kind: 'buff', optionKey: option.key, value });
    }
  }
  return out;
}

/**
 * The candidate an actor plays by its preset's `orders` field: `positive` orders first whenever one is worth anything;
 * `idle` lets the orders compete with every other Action; `stuck` orders only when no attack is possible (none is worth anything).
 */
function pickCandidate(candidates, preset) {
  const orders = candidates.filter((c) => c.order && c.value > 0);
  if (preset.orders === 'positive' && orders.length) return bestOf(orders);
  if (preset.orders === 'stuck') return candidates.some((c) => c.kind === 'attack' && c.value > 0) ? bestOf(candidates.filter((c) => !c.order)) : bestOf(candidates);
  return bestOf(candidates);
}

/**
 * Every legal Step 4 Action of the actor with its value (a negative or zero value is kept: a mistake may pick it).
 * @param {string|null} [sharedFocus] the party's focus when the caller already has it (`focusOf` reads only the side, so one call serves every crawler)
 */
function actCandidates(view, actor, preset, sharedFocus = undefined) {
  const out = [];
  const focus = !preset.sharedFocus ? null : sharedFocus === undefined ? focusOf(view, actor) : sharedFocus;
  if (view.attacksLeft(actor.id) >= 1) {
    for (const option of view.options(actor, 'attack')) {
      for (const id of view.enemiesOf(actor)) {
        const enemy = view.actor(id);
        if (!view.reaches(actor, option, enemy)) continue;
        out.push({ kind: 'attack', optionKey: option.key, targetId: id, value: lift(attackValue(view, actor, option, enemy), id === focus ? preset.focusBonus : 0) });
      }
    }
  }
  out.push(...healCandidates(view, actor, preset));
  out.push(...companionCandidates(view, actor));
  if (view.options(actor, 'move').length && moveDirection(view, actor)) out.push({ kind: 'move', value: moveValue(view, actor) });
  return out;
}

/** The first candidate with the greatest value (ties keep the order built). */
const bestOf = (list) => list.reduce((best, c) => (!best || c.value > best.value ? c : best), null);

/** The Step 2 interrupts of the actor worth more than what the same Action would buy in Step 4. */
function interruptCandidates(view, actor, preset) {
  const out = [];
  const allowed = new Set(preset.interrupts);
  const rt = view.runtime(actor.id);
  if (allowed.has('evade') && !rt.evading && view.options(actor, 'evade').length && view.declaredAt(actor.id).length) out.push({ kind: 'evade', value: evadeValue(view, actor) });
  if (allowed.has('heal')) out.push(...healCandidates(view, actor, preset, { beforeDamage: true }));
  const allies = view.alliesOf(actor).filter((id) => id !== actor.id).map((id) => view.actor(id));
  if (allowed.has('taunt')) {
    for (const option of view.options(actor, 'taunt')) {
      for (const id of view.enemiesOf(actor)) {
        const mob = view.actor(id);
        if (!reaches(option.range?.feet, view.zoneOf(actor.id), view.zoneOf(id))) continue;
        const chance = tauntChance(view, actor, option, mob);
        const value = Math.max(0, ...allies.map((a) => redirectValue(view, a, actor, { chance, evades: canEvade(view, actor), only: id })));
        out.push({ kind: 'taunt', optionKey: option.key, targetId: id, value });
      }
    }
  }
  if (allowed.has('catcher')) {
    for (const option of view.options(actor, 'catcher')) {
      for (const a of allies.filter((x) => reaches(option.range?.feet, view.zoneOf(actor.id), view.zoneOf(x.id)))) {
        out.push({ kind: 'catcher', optionKey: option.key, targetId: a.id, value: redirectValue(view, a, actor, { extraDr: Number(option.drBonus) || 0 }) });
      }
    }
  }
  return out;
}

/**
 * Make a policy pair for one fight.
 * @param {object} [p]
 * @param {keyof typeof POLICY_PRESETS} [p.preset]
 * @param {{ die: (sides: number) => number }|null} [p.rng] the policy's own dice (for a preset's mistakes); not the fight's, so the fight's dice are not spent on it. A preset with no mistakes never asks it.
 * @param {Iterable<string>} [p.pins] combatant ids the GM pinned: "target this one first", this run only
 * @param {boolean} [p.rosterOrder] play Step 4 in roster order, each crawler once per pass, instead of best value first (8.8; Question 5137 b)
 * @returns {{ party: object, mobs: object, rules: object }} policies for `simulateFight`, and the preset's fields (`POLICY_PRESETS`) they play by
 */
export function createPolicies({ preset = DEFAULT_PRESET, rng = null, pins = [], rosterOrder = false } = {}) {
  const rules = POLICY_PRESETS[preset];
  if (!rules) throw new Error(`Combat simulator: unknown policy preset "${preset}"`);
  if (rules.mistakeRate > 0 && !rng) throw new Error(`Combat simulator: preset "${preset}" needs an rng for its mistakes`);
  const observed = observedLedger();
  const pinned = new Set(pins);

  /** The engine's Action of a candidate (a Move names no option or target). */
  const actionOf = (c) => ({ kind: c.kind, ...(c.optionKey && { optionKey: c.optionKey }), ...(c.targetId && { targetId: c.targetId }) });

  const noted = (view, actor, action) => {
    observed.note(view, actor, action);
    return action;
  };

  const attackAction = (c) => ({ kind: 'attack', optionKey: c.option.key, targetId: c.target.id });

  // The candidates `nextActor` scored for the crawler it named: nothing changes before that crawler acts, so `act` reuses them
  let scored = null;

  const party = {
    ...(!rosterOrder && {
      /** Best value first across the party (8.8): the ready crawler whose chosen Action is worth most; ties go to the earlier in acting order. */
      nextActor(view, ready) {
        observed.flush(view);
        let best = null;
        // The focus reads the party's side only, so it is the same for every ready crawler: compute it once per turn
        const focus = rules.sharedFocus && ready.length ? focusOf(view, view.actor(ready[0])) : null;
        for (const id of ready) {
          const candidates = actCandidates(view, view.actor(id), rules, focus);
          const value = pickCandidate(candidates, rules)?.value ?? -Infinity;
          if (!best || value > best.value) best = { id, value, candidates };
        }
        scored = best && { id: best.id, candidates: best.candidates };
        return best?.id ?? null;
      }
    }),
    act(view, actor) {
      observed.flush(view);
      const candidates = scored?.id === actor.id ? scored.candidates : actCandidates(view, actor, rules);
      scored = null;
      if (rules.mistakeRate > 0 && rngIndex(rng, MISTAKE_RESOLUTION) < rules.mistakeRate * MISTAKE_RESOLUTION) {
        const mistake = rngPick(rng, candidates.filter((c) => c.kind === 'attack'));
        if (mistake) return noted(view, actor, actionOf(mistake));
      }
      const best = pickCandidate(candidates, rules);
      if (!best || best.value <= 0) return null;
      return noted(view, actor, actionOf(best));
    },
    interrupts(view, actor) {
      observed.flush(view);
      const opportunity = Math.max(0, bestOf(actCandidates(view, actor, rules))?.value ?? 0);
      const chosen = interruptCandidates(view, actor, rules).filter((c) => c.value > opportunity && c.value > 0).sort((a, b) => b.value - a.value);
      const actions = [];
      const seen = new Set();
      // What the actions already listed will pay by the time a later one is taken (the engine runs the list in order)
      const pending = { mana: 0, keys: new Set() };
      let left = view.actionsLeft(actor.id);
      for (const c of chosen) {
        const key = `${c.kind}|${c.optionKey ?? ''}|${c.targetId ?? ''}`;
        // A free interrupt (a rank break's `actionCost: 0`) spends no Action, so it neither needs one nor uses one up
        const free = c.kind !== 'evade' && actor.options.find((o) => o.key === c.optionKey)?.isFree === true;
        if (!free && left < 1) continue;
        if (seen.has(key) || (c.kind === 'evade' && actions.some((a) => a.kind === 'evade'))) continue;
        const option = actor.options.find((o) => o.key === c.optionKey);
        if (option && !view.usable(actor, option, pending)) continue;
        seen.add(key);
        if (option) {
          pending.mana += Number(option.manaCost) || 0;
          if (option.cooldownRounds || option.cooldownUnit) pending.keys.add(option.key);
        }
        if (!free) left -= 1;
        actions.push(noted(view, actor, actionOf(c)));
      }
      return actions;
    },
    intervene(view, helper, check) {
      if (!rules.intervene) return false;
      const option = helper.options.find((o) => o.kind === 'intervene');
      if (!option) return false;
      const chance = assistChance(option.assistFormula, Number(check.dc) - Number(check.total));
      if (chance <= 0) return false;
      const roller = view.actor(check.actorId);
      const opportunity = Math.max(0, bestOf(actCandidates(view, helper, rules))?.value ?? 0);
      return chance * bestAttackValue(view, roller) * HORIZON_ROUNDS > opportunity;
    }
  };

  const mobs = {
    declare(view, actor) {
      observed.flush(view);
      // A controller orders its uncommanded minions (8.9.4) when they are worth more a round than its own attack
      const order = view.options(actor, 'command').find((o) => {
        const worth = minionOrderWorth(view, actor, o);
        return worth.minions > worth.own;
      });
      if (order) return { kind: 'command', optionKey: order.key };
      if (view.attacksLeft(actor.id) < 1) return null;
      const ranked = rankedAttacks(view, actor, { pins: pinned, observed });
      const best = ranked.find((c) => c.eligible);
      const canMove = view.options(actor, 'move').length > 0 && moveDirection(view, actor) !== 0;
      if (best && best.reach === 1) return attackAction(best);
      if (best && canMove) return { kind: 'move' };
      const now = ranked.find((c) => c.eligible && c.reach === 1);
      if (now) return attackAction(now);
      if (best) return null;
      return ranked.every((c) => c.reach === 0) && canMove ? { kind: 'move' } : null;
    },
    act(view, actor) {
      if (view.attacksLeft(actor.id) < 1) return null;
      const best = rankedAttacks(view, actor, { pins: pinned, observed }).find((c) => c.eligible && c.reach === 1);
      return best ? attackAction(best) : null;
    }
  };

  return { party, mobs, rules };
}
