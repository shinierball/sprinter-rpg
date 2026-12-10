/**
 * Who fights (D4 a) and where each starts (8.4.4): the viewed Combat's combatants, else the controlled tokens. Each entry
 * carries its snapshot and a starting zone the window lets the GM change. Reads only; nothing is written.
 */
import { simSnapshot } from './sim-snapshot.mjs';
import { orderOptionsOf } from './sim-companions.mjs';
import { notSimulatedEntry } from '../../../utils/combat-sim/not-simulated.mjs';
import { isMeleeOption } from '../../../utils/combat-sim/sim-shape.mjs';
import { BAND_FEET, ZONE } from '../../../utils/combat-sim/bands.mjs';
import { tokenEdgeFeet } from '../../../utils/combat/interrupts.mjs';
import { isMobSide } from '../../../utils/combat/combat-sides.mjs';
import { combatantActor } from '../combatants.mjs';
import { countCrawlerSideAllies } from '../action-ledger.mjs';
import { averageDiceSum, parseDiceSum } from '../../../utils/rng.mjs';

const BACK = { party: ZONE.partyBack, mobs: ZONE.mobBack };
const FAR = { party: ZONE.partyFar, mobs: ZONE.mobFar };

/** The mean of one damage part: its dice, its flat value and its Stat Mod. */
const partMean = (part) => averageDiceSum(parseDiceSum(part.dice) ?? { terms: [] }) + (Number(part.value) || 0) + (Number(part.statMod) || 0);

/** The mean damage of an attack option (zero for one with no readable part). */
const meanDamage = (option) => (option.damage?.parts ?? []).reduce((sum, p) => sum + partMean(p), 0);

/** The zone of a combatant with no token: the clash for a melee best attack, else its side's back zone. */
export function defaultZone(sim) {
  const attacks = sim.options.filter((o) => o.kind === 'attack');
  const best = attacks.reduce((top, o) => (top && meanDamage(top) >= meanDamage(o) ? top : o), null);
  return best && isMeleeOption(best) ? ZONE.clash : BACK[sim.side];
}

/** The zone from the distance to the nearest enemy token, or null when no distance can be measured. */
function tokenZone(entry, all) {
  if (!entry.token) return null;
  let nearest = null;
  for (const other of all) {
    if (other === entry || other.side === entry.side || !other.token) continue;
    const feet = tokenEdgeFeet(entry.token, other.token);
    if (Number.isFinite(feet) && (nearest === null || feet < nearest)) nearest = feet;
  }
  if (nearest === null) return null;
  if (nearest <= BAND_FEET.engaged) return ZONE.clash;
  return nearest <= BAND_FEET.near ? BACK[entry.side] : FAR[entry.side];
}

/**
 * Tie each pet and minion to its owner or controller in the roster (8.7): it fights on the controller's side (Question 5133 (a): a
 * crawler's NPC minion fights for the party, though it is counted for the boss's Actions as the live tracker counts it), and the
 * controller gets the Guide and Command options for it. A pet that has an owner who is not here is listed `pet-no-owner`.
 */
function attachCompanions(entries) {
  const byController = new Map();
  for (const entry of entries) {
    const c = entry.sim.companions;
    if (!c) continue;
    const boss = entries.find((o) => o !== entry && o.actor.uuid === c.controllerKey);
    if (!boss) {
      // Only a pet the guidance rule governs (it has an owner) is held back for want of one; the GM's ownerless pet acts freely, as live
      if (c.role === 'pet' && c.guided) entry.sim.notSimulated.push(notSimulatedEntry('pet-no-owner', entry.sim.name));
      continue;
    }
    if (c.role === 'minion') {
      entry.side = boss.side;
      entry.sim.side = boss.side;
    }
    byController.set(boss, [...(byController.get(boss) ?? []), entry]);
  }
  for (const [boss, followers] of byController) boss.sim.options.push(...orderOptionsOf(boss.actor, followers));
}

/**
 * @param {{ combat?: object|null, tokens?: object[], fresh?: boolean, floor?: number }} [p]
 * @returns {Array<{ id: string, actor: object, token: object|null, side: 'party'|'mobs', zone: number, sim: import('../../../utils/combat-sim/sim-shape.mjs').SimActor }>}
 */
export function simRoster({ combat = null, tokens = [], fresh = false, floor } = {}) {
  const combatants = Array.from(combat?.combatants ?? []).filter((c) => c && !c.defeated);
  const alliesCount = combat ? countCrawlerSideAllies(combat) : undefined;
  const sources = combatants.length
    ? combatants.map((c) => ({ id: `c:${c.id}`, actor: combatantActor(c), token: c.token?.object ?? c.token ?? null, tokenDoc: c.token }))
    : tokens.map((t) => ({ id: `t:${t.id}`, actor: t.actor, token: t, tokenDoc: t.document }));
  const entries = sources.filter((s) => s.actor).map((s) => {
    const side = isMobSide({ actor: s.actor, token: s.tokenDoc }) ? 'mobs' : 'party';
    return { id: s.id, actor: s.actor, token: s.token, side, sim: simSnapshot(s.actor, { fresh, floor, id: s.id, side, alliesCount }), zone: 0 };
  });
  // A minion joins its controller's side first: its starting zone is measured from, and to, the sides it fights on
  attachCompanions(entries);
  for (const entry of entries) entry.zone = tokenZone(entry, entries) ?? defaultZone(entry.sim);
  return entries;
}
