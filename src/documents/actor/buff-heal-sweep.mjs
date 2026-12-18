/**
 * Buff restores on the world clock. Two lanes. Healing: an actor outside a running combat is healed by each buff with a
 * per-round heal whose time runs on the clock, once per interval boundary the clock crosses (a round, or `every` rounds
 * on a slow cadence). The clock-healed buffs: the ones a held Skill keeps, and applied copies whose duration is a clock unit or
 * permanent (healed only up to their `expiresAt`). A buff counted in rounds, or ending with the combat, never heals here.
 * Mana: a buff with `manaPerRound` on the same kind of copy restores that Mana every round (10 seconds; every `manaCadence.every`
 * rounds, times its `manaScaleBy`), up to its `expiresAt`. One update per actor and no chat card, per lane. Active GM only.
 */
import { isActiveGM } from '../../utils/gm-relay.mjs';
import { runsOnClock } from '../../utils/time/durations.mjs';
import { isBuffSuppressed } from '../../utils/effects/dispel.mjs';
import { healCadenceOf, healsFast, healsOverClock, manaCadenceOf, strongestHealSources } from '../../utils/effects/heal-cadence.mjs';
import { scaledMana } from '../../utils/effects/mana-scale.mjs';
import { restoredValue } from '../../utils/damage/resource-restore.mjs';
import { restoredHealth } from '../../utils/damage/slot-math.mjs';
import { getCurrentFloor } from '../../utils/floor/current-floor.mjs';
import { inRunningCombat } from '../combat/combatants.mjs';
import { evaluateEffectFormula } from '../combat-round-end.mjs';
import { sweepActors } from './duration-expiry.mjs';
import { heldSkillBuffs } from './held-buffs.mjs';
import { confirmHealing, settleHealed } from './healing.mjs';

/** The buffs that heal this actor on the clock, one source per non-stacking buff. Reads synchronously. */
function clockHealSources(actor) {
  const copies = Array.from(actor.items ?? []).filter((item) => item.type === 'buff' && item.system?.active === true
    && String(item.system?.healingPerRound ?? '').trim() && runsOnClock(item) && !isBuffSuppressed(actor, item));
  const held = heldSkillBuffs(actor).filter((buff) => String(buff.system?.healingPerRound ?? '').trim());
  return strongestHealSources([...copies, ...held]);
}

/** The heals one actor is owed for the clock move: each source with the number of times it fires. */
function planHeals(actor, from, to) {
  const plan = [];
  for (const buff of clockHealSources(actor)) {
    const cadence = healCadenceOf(buff);
    const rank = Number(buff.system?.rank) || 0;
    const fast = healsFast(cadence, { rank, abilities: actor.system?.abilities });
    const expiresAt = buff.system?.durationConfig?.expiresAt;
    // A Skill keeps its buff with no end, even when the buff resolved to a stamped copy on the actor. A permanent copy stores null: no end
    const end = Number.isFinite(expiresAt) && buff.sourceSkillId === undefined ? Math.min(to, expiresAt) : to;
    const count = healsOverClock(cadence, fast, from, end);
    if (count > 0) plan.push({ expr: buff.system.healingPerRound, count });
  }
  return plan;
}

/**
 * The Mana each buff with `manaPerRound` is owed for the clock move: its formula and how many times it fires (up to its `expiresAt`).
 * A slower buff fires on its `manaCadence` boundaries and each firing is scaled by its `manaScaleBy` (`buff` is kept for that).
 */
function planMana(actor, from, to) {
  const plan = [];
  for (const buff of Array.from(actor.items ?? [])) {
    if (buff.type !== 'buff' || buff.system?.active !== true || !String(buff.system?.manaPerRound ?? '').trim()) continue;
    if (!runsOnClock(buff) || isBuffSuppressed(actor, buff)) continue;
    const expiresAt = buff.system?.durationConfig?.expiresAt;
    const end = Number.isFinite(expiresAt) ? Math.min(to, expiresAt) : to;
    const cadence = manaCadenceOf(buff);
    const count = healsOverClock(cadence, cadence.every <= 1, from, end);
    if (count > 0) plan.push({ expr: buff.system.manaPerRound, count, buff });
  }
  return plan;
}

/** The sum of a plan's formulas, each rolled once per time it fires (and scaled when the entry carries its buff). */
async function planTotal(plan, actor, floor) {
  let total = 0;
  for (const { expr, count, buff } of plan) {
    for (let i = 0; i < count; i += 1) {
      const rolled = await evaluateEffectFormula(expr, { actor, floor });
      total += buff ? scaledMana(buff, rolled, actor).amount : rolled;
    }
  }
  return total;
}

/**
 * Heal and restore Mana for every actor outside a running combat for a clock move.
 * @param {number} now world seconds after the move
 * @param {number} previous world seconds before it
 * @returns {Promise<number>} how many actors were healed
 */
async function sweepBuffRestores(now, previous) {
  const to = Number(now) || 0;
  const from = Number(previous) || 0;
  // Every actor's sources are read now, before the first await: the sweep that ends a copy this same step runs after this read
  const owed = [];
  for (const actor of sweepActors()) {
    if (inRunningCombat(actor)) continue;
    const plan = planHeals(actor, from, to);
    const manaPlan = planMana(actor, from, to);
    if (plan.length || manaPlan.length) owed.push({ actor, plan, manaPlan });
  }
  const floor = getCurrentFloor();
  let healed = 0;
  for (const { actor, plan, manaPlan } of owed) {
    const total = await planTotal(plan, actor, floor);
    const manaTotal = await planTotal(manaPlan, actor, floor);
    if (manaTotal > 0 && actor.system?.attributes?.mana) {
      const mana = actor.system.attributes.mana;
      const before = Number(mana.value) || 0;
      const after = restoredValue(before, manaTotal, Number(mana.max) || 0);
      if (after > before) await actor.update({ 'system.attributes.mana.value': after });
    }
    if (!(total > 0)) continue;
    const hp = actor.system?.attributes?.hp;
    const before = Number(hp?.value ?? hp?.max ?? 0);
    const after = restoredHealth(actor, before, total, Number(hp?.max) || 0);
    if (!(after > before)) continue;
    const gate = await confirmHealing(actor, { interactive: false });
    if (!gate.proceed) continue;
    await actor.update({ 'system.attributes.hp.value': after });
    await settleHealed(actor, { before, after });
    healed += 1;
  }
  return healed;
}

let registered = false;
/** Register the world-clock restores (active GM only at run time). Once, from the ready hook, before the duration sweep. */
export function registerBuffHealHooks() {
  if (registered) return;
  registered = true;
  globalThis.Hooks?.on?.('updateWorldTime', (worldTime, delta) => {
    if (!isActiveGM()) return;
    return sweepBuffRestores(worldTime, worldTime - (Number(delta) || 0));
  });
}
