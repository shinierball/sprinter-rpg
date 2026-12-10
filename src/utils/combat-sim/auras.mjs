/**
 * Auras in the simulated fight (8.7.3): who an aura reaches, in range bands, and what its entry and pulse do to a combatant.
 * Membership is the live `computeAuraMembers` itself, called with token views of the sim actors and a measure that answers
 * the feet of the band two of them stand in, so the rule (the holder excluded, the downed excluded, hostile effects reaching
 * enemies whatever the filter) is the live one. The engine owns the timing (after a Move, at a cast, at Clean Up 150).
 */
import { computeAuraMembers } from '../../documents/actor/aura-pulse.mjs';
import { BAND_FEET, bandOf } from './bands.mjs';
import { rollTick } from './conditions.mjs';

/**
 * What an aura carries into the fight, read at snapshot time.
 * @typedef {object} SimAura
 * @property {string} key `aura:<item id>`: unique among the holder's auras and options; also the key of the pulse's matchup row
 * @property {string} [itemId] the item that gives it
 * @property {string} [sourceUuid] its uuid: the stamp of the `<item> Aura` buff it gives (`auraSourceUuidOf`)
 * @property {boolean} [unplayed] it grants or inflicts something the engine does not play (listed `aura-effects`)
 * @property {number} radiusFeet `auraRadius`
 * @property {'allies'|'enemies'|'both'} filter `normalizeAuraFilter`
 * @property {boolean} hostile it damages or inflicts debuffs, so enemies are members whatever the filter
 * @property {{ attack: number, damage: number, evade: number }} bonuses what a member gains while inside
 * @property {{ slots: number, hpPerSlot: number, element: string, passTag: string }} tempBars granted to a member that has none
 * @property {number} healBars Health slots restored to the holder and each ally member at each pulse (a heal over time: set once per member)
 * @property {boolean} isHoT
 * @property {number} hotRounds rounds of the heal over time
 * @property {{ formula: string, type: string }|null} damage one roll per pulse, applied to every enemy member
 * @property {number|null} roundsLeft rounds it lasts; null lasts the fight (a worn aura)
 */

/** The actor type a token view of a side carries: `isMobSide` reads it, and a party-side minion must not read as a mob. */
const VIEW_TYPE = Object.freeze({ party: 'crawler', mobs: 'mob' });
/** The token dispositions the live side rule reads: friendly and hostile. */
const VIEW_DISPOSITION = Object.freeze({ party: 1, mobs: -1 });

/** The token view of a sim actor, standing in `zone`. */
function viewOf(actor, zone) {
  const hp = actor.system.attributes.hp;
  return { id: actor.id, zone, disposition: VIEW_DISPOSITION[actor.side], actor: { id: actor.id, uuid: actor.id, type: VIEW_TYPE[actor.side], system: { attributes: { hp: { value: hp.value } } } } };
}

/**
 * The combatants an aura reaches now.
 * @param {{ holder: object, aura: SimAura, actors: object[], zoneOf: (id: string) => number }} p `actors` are the combatants that are still in the fight
 * @returns {{ allies: string[], enemies: string[] }} ids
 */
export function auraMembers({ holder, aura, actors, zoneOf }) {
  const tokens = actors.map((a) => viewOf(a, zoneOf(a.id)));
  const casterToken = tokens.find((t) => t.id === holder.id);
  const found = computeAuraMembers({
    caster: casterToken.actor, casterToken, tokens, radius: aura.radiusFeet, filter: aura.filter, hostile: aura.hostile,
    measure: (a, b) => BAND_FEET[bandOf(a.zone, b.zone)]
  });
  return { allies: found.allies.map((a) => a.id), enemies: found.enemies.map((a) => a.id) };
}

/** Give a sim actor the aura's temporary Health Bars (the live `grantTempBars` write): the actor keeps them until they are spent. */
export function grantAuraTempBars(actor, { slots, hpPerSlot, element, passTag }) {
  const hp = actor.system.attributes.hp;
  hp.tempBars = { ...hp.tempBars, count: slots, hpPerSlot, currentSlotHp: hpPerSlot, element, passTag };
  hp.temp = slots * hpPerSlot;
}

/** One pulse's damage roll (shared by every enemy member), in the aura's own damage formula; `null` when it is not readable. */
export function rollAuraDamage(rng, aura, { floor, hpPerBar }) {
  return aura.damage ? rollTick(rng, aura.damage.formula, { floor, hpPerBar }) : null;
}
