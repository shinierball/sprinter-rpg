/**
 * How mobs pick targets (8.9): a threat score from structured data only (Principle 2: no name or text is read), static plus
 * what the fight has shown, with the GM's pins. `score = value / attacksToDrop`, times reach, pin and overkill factors.
 */
import { reaches } from './bands.mjs';
import {
  slotSpread, hitChance, slotsPerAttack, slotsLeftOf, incomingSlots, healMean, attacksPerRound, isDying, moveDirection
} from './evaluator.mjs';

/**
 * The weight of the slots a crawler is expected to remove from mobs each round in its worth as a target. This system's
 * reading: the book gives no target priority (p. 270 leaves the choice to the mob's player), so a crawler's value is what it
 * takes off the mobs and puts back on the party.
 */
const OFFENSE_WEIGHT = 1;
/** The weight of the slots a crawler can restore: healers first, as the GM asked. This system's reading. */
const SUPPORT_WEIGHT = 1.5;
/** What a Taunt or Catcher the crawler can still use counts as, in slots a round. This system's reading. */
const CONTROL_WEIGHT = 0.5;
/** The share of a crawler's value read from what it has done this fight, once round 1 is over. This system's reading. */
const OBSERVED_BLEND = 0.5;
/** The discount on a target a mob must spend a Move to reach. This system's reading. */
const REACH_AFTER_MOVE = 0.8;
/** The factor a GM-pinned target's score gets: it beats any other reachable target. */
const PIN_FACTOR = 1e6;
/** The factor on a target the attacks already declared this round are expected to drop. This system's reading. */
const OVERKILL_FACTOR = 0.1;
/** How far past a target's remaining slots the declared attacks must reach to count as overkill. This system's reading. */
const OVERKILL_MARGIN = 1.25;

const num = (v) => Number(v) || 0;
const KINDS = Object.freeze({ attack: 'attack', heal: 'heal', potion: 'potion' });

/**
 * What each combatant has done this fight, in slots, read from the Health the policy sees change: an Action it returned is
 * noted before the engine plays it and its effect read the next time any policy is asked (the engine hands a policy no
 * statistics). An area attack credits only its chosen target. One ledger per fight.
 */
export function observedLedger() {
  const total = new Map();
  let pending = [];
  return {
    note(view, actor, action) {
      if (!action || !Object.values(KINDS).includes(action.kind)) return;
      const target = view.actor(action.targetId ?? actor.id);
      if (target) pending.push({ actorId: actor.id, kind: action.kind, targetId: target.id, before: slotsLeftOf(target) });
    },
    flush(view) {
      for (const p of pending) {
        const after = slotsLeftOf(view.actor(p.targetId));
        const change = p.kind === KINDS.attack ? p.before - after : after - p.before;
        total.set(p.actorId, (total.get(p.actorId) ?? 0) + Math.max(0, change));
      }
      pending = [];
    },
    slotsBy: (id) => total.get(id) ?? 0
  };
}

/** What a combatant could do of one kind: its usable options, or (a Dying one, whose value is what it gives once healed) every option its Mana pays for. */
const optionsFor = (view, t, kind) => (isDying(view, t.id)
  ? t.options.filter((o) => o.kind === kind && num(o.manaCost) <= num(t.system.attributes.mana.value))
  : view.options(t, kind));

/** The slots a combatant is expected to remove from its enemies each round: its best usable attack on any of them. */
function offenseOf(view, t) {
  let best = 0;
  for (const option of optionsFor(view, t, 'attack')) {
    for (const id of view.enemiesOf(t)) {
      const enemy = view.actor(id);
      const mean = slotSpread(view, t, option, enemy).reduce((s, e) => s + e.p * e.slots, 0);
      best = Math.max(best, hitChance(view, t, option, enemy) * mean);
    }
  }
  return best * attacksPerRound(t);
}

/** The slots a combatant can restore to its side each round now (a heal it has the Mana, charges and cooldown for), plus its control capacity. */
function supportOf(view, t) {
  const max = Math.ceil(num(t.system.attributes.hp.max) / Math.max(1, num(t.system.attributes.hp.hpPerBar)));
  const heal = Math.max(0, ...optionsFor(view, t, 'heal').map((o) => healMean(o, max)));
  const control = optionsFor(view, t, 'taunt').length + optionsFor(view, t, 'catcher').length;
  return { heal, control };
}

/** `OFFENSE_WEIGHT * offense + SUPPORT_WEIGHT * heal + CONTROL_WEIGHT * control`. */
function staticValue(view, t) {
  const { heal, control } = supportOf(view, t);
  return OFFENSE_WEIGHT * offenseOf(view, t) + SUPPORT_WEIGHT * heal + CONTROL_WEIGHT * control;
}

/** The target's worth to its side: its static value in round 1, then blended with what it has done per round. */
function valueOf(view, t, observed) {
  const base = staticValue(view, t);
  if (view.round <= 1) return base;
  const perRound = observed.slotsBy(t.id) / Math.max(1, view.round - 1);
  return (1 - OBSERVED_BLEND) * base + OBSERVED_BLEND * perRound;
}

/** Whether a standing combatant on the target's side with a usable heal reaches it. */
function healReach(view, t) {
  return view.standing(t.side).some((id) => id !== t.id && view.options(view.actor(id), 'heal').some((o) => reaches(o.reachFeet, view.zoneOf(id), view.zoneOf(t.id))));
}

/** 1 when the option reaches the target now, `REACH_AFTER_MOVE` when one Move brings it in reach, else 0. */
function reachFactor(view, mob, option, target) {
  if (view.reaches(mob, option, target)) return 1;
  const dir = moveDirection(view, mob);
  if (dir && view.options(mob, 'move').length && reaches(option.reachFeet, view.zoneOf(mob.id) + dir, view.zoneOf(target.id))) return REACH_AFTER_MOVE;
  return 0;
}

/**
 * The score of `option` of `mob` on `target`, and whether the target may be attacked at all: it is in reach now or after a Move,
 * is not a mount hit by a single-target attack, and, if Dying, a standing ally with a usable heal reaches it (S10 a: finishing
 * the Dying only when that removes an Action from the party).
 * @param {{ pins?: Set<string>, observed: ReturnType<typeof observedLedger> }} ctx
 * @returns {{ score: number, reach: number, eligible: boolean }}
 */
function targetScore(view, mob, option, target, { pins = new Set(), observed }) {
  const reach = reachFactor(view, mob, option, target);
  const none = { score: 0, reach, eligible: false };
  if (reach === 0) return none;
  const pinned = pins.has(target.id);
  if (target.companions?.isMount && !option.area && !pinned) return none;
  const dying = isDying(view, target.id);
  const healed = dying && healReach(view, target);
  if (dying && !healed && !pinned) return none;
  let drop;
  if (dying) drop = view.runtime(target.id).dying;
  else drop = slotsLeftOf(target) / slotsPerAttack(view, mob, option, target);
  let score = (valueOf(view, target, observed) / Math.max(1, drop)) * reach;
  if (pinned) return { score: PIN_FACTOR * (1 + score), reach, eligible: true };
  if (!dying && incomingSlots(view, target) >= OVERKILL_MARGIN * slotsLeftOf(target)) score *= OVERKILL_FACTOR;
  return { score, reach, eligible: true };
}

/**
 * Every (option, target) a mob might attack, scored, eligible first and best first (ties keep roster order).
 * @returns {Array<{ option: object, target: object, score: number, reach: number, eligible: boolean }>}
 */
export function rankedAttacks(view, mob, ctx) {
  const out = [];
  for (const option of view.options(mob, 'attack')) {
    for (const id of view.enemiesOf(mob)) {
      const target = view.actor(id);
      out.push({ option, target, ...targetScore(view, mob, option, target, ctx) });
    }
  }
  return out.sort((a, b) => Number(b.eligible) - Number(a.eligible) || b.score - a.score);
}
