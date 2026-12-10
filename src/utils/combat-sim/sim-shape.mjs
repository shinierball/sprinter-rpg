/**
 * The shape of a simulated combatant: plain, structured-cloneable data with no function and no document reference, so the
 * engine runs with no world and a run can be copied per iteration. Field names follow the stored schema where the engine
 * hands the object to an existing pure function (`system.attributes.hp`, `system.abilities`), so `spendHpPools`,
 * `totalDrFor` and `getHpPerBar` read a sim actor as they read an Actor.
 */

import { REACH_WEAPON_FEET, REACH_INCREMENT_FEET } from '../../data/rules/attack-situation-rules.mjs';

/** The two sides of a fight. */
export const SIM_SIDES = Object.freeze({ party: 'party', mobs: 'mobs' });

/**
 * One thing a combatant can choose to do (`kind` decides which engine code reads it; the other fields belong to the kind).
 * @typedef {object} SimOption
 * @property {'attack'|'heal'|'potion'|'move'|'evade'|'taunt'|'catcher'|'intervene'|'guide'|'command'|'aura'|'buff'} kind
 * @property {string} key unique among the actor's options
 * @property {string} actionType the `COG_ACTION_TYPES` id the live ledger would record
 * @property {string} [itemId]
 * @property {number} [reachFeet]
 * @property {boolean} [melee]
 * @property {boolean} [area]
 * @property {{ flat: number, diceParts: string[], advantage: string, advantageNet?: number }} [toHit] crawler side; `advantageNet` is the net count of Advantage reasons (`advantage` is its sign)
 * @property {{ debuffs: string[], evadeFail: Array<{ ref: string, degree: string }>, slotLoss: Array<{ ref: string, minSlotsLost: number }>, crit: string[] }} [onHit] the debuffs a hit lands (every `all`-mode list)
 * @property {number} [hotRounds] a heal over time: its rolled slots heal at each Clean Up for this many rounds
 * @property {{ base: number, floor: number, net: number, flat: number, dc: number }} [mob] mob side (`getAttackDifficultyState`)
 * @property {{ parts: object[], critParts: object[], multipliers: object }} [damage]
 * @property {boolean} [ignoreDR]
 * @property {number} [manaCost]
 * @property {number} [cooldownRounds]
 * @property {{ failMax: number, hitMin: number }} [naturals]
 * @property {string[]} [unreadableDice] part formulas `parseDiceSum` cannot read (F4 a)
 * @property {boolean} [rangeUnset] a ranged weapon with no `rangeFeet`
 * @property {boolean} [unplayedRiders] its On Hit block holds a rider the engine does not land (listed `on-hit-riders`)
 * @property {boolean} [dropsCheckRows] a Taunt, guide or command whose check has dice or Advantage rows the engine drops (listed `taunt-check-rows`)
 * @property {boolean} [isFree] an interrupt that spends no Action (a rank break's `actionCost: 0`)
 * @property {boolean} [ignoreDebuffs] a Catcher at Rank 15 takes a hit without the rider debuffs
 * @property {string} [companionId] a `guide` option: the roster id of the pet it guides
 * @property {number} [checkFlat] a `guide` or checked `command` option: the owner's flat check figure
 * @property {string[]} [minionIds] a `command` option: the roster ids of the minions one order reaches
 * @property {boolean} [checked] a `command` option for a split creature: a check decides
 * @property {import('./auras.mjs').SimAura} [aura] an `aura` option: the aura it raises
 * @property {'self'|'one'|'all'} [targets] a `buff` option: who the buff lands on
 * @property {object} [buff] a `buff` option: the `SimCondition` it lands, with its `flat` record
 */

/**
 * One combatant.
 * @typedef {object} SimActor
 * @property {string} id unique in the fight (`c:<combatantId>`, `t:<tokenId>`, `x:<actorUuid>#<n>`)
 * @property {string} sourceKey shared by copies of one actor; matchup rows are keyed by it
 * @property {string} type the actor type
 * @property {'party'|'mobs'} side
 * @property {string} name display only; no rule reads it
 * @property {number} floor
 * @property {number} level
 * @property {boolean} isBoss
 * @property {string|null} bossTier
 * @property {boolean} countsAsAlly
 * @property {'dying'|'dead'|'none'} zeroHealth
 * @property {number} dyingRounds
 * @property {object} system `{ abilities, attributes: { hp, dr, mana } }`, the subset damage-math reads
 * @property {number} antiPiercingDr
 * @property {{ max: number, attackCap: number|null }} actions
 * @property {{ flat: number, diceParts: string[], advantage: string, areaOutcome: string }} evade `areaOutcome` is what an area attack's Evade gives (`half`, `none` or `full`)
 * @property {SimOption[]} options
 * @property {object[]} conditions debuffs in force (`SimCondition`)
 * @property {Record<string, object>} conditionCatalog the `SimCondition` of every debuff an option can inflict, by the reference the option names
 * @property {Record<string, { reductions: object }>} tickRows what a round-end tick of each debuff (by `SimCondition.id`) meets on this combatant (matchup-shaped, judged with the debuff as the item); a landed debuff brings its row from the matchup's `conditionRows`
 * @property {import('./companions.mjs').SimCompanion|null} companions set for a pet or a minion
 * @property {import('./auras.mjs').SimAura[]} auras the auras it has on at the start of the fight
 * @property {string[]} heldAuras the source uuids of the aura buffs it already holds (an aura on at the snapshot has given them its bonuses already)
 * @property {string[]} ruleFlags
 * @property {Array<{ source: string, entry: string, detail: string }>} notSimulated
 */

/** An empty combatant: every field present with a neutral value, the base `simSnapshot` fills in. @returns {SimActor} */
export function blankSimActor() {
  return {
    id: '', sourceKey: '', type: 'mob', side: SIM_SIDES.mobs, name: '', floor: 1, level: 1,
    isBoss: false, bossTier: null, countsAsAlly: false, zeroHealth: 'none', dyingRounds: 0,
    system: {
      abilities: Object.fromEntries(['str', 'dex', 'con', 'int', 'cha'].map((k) => [k, { mod: 0 }])),
      attributes: {
        hp: { value: 0, max: 0, bars: 0, hpPerBar: 1, temp: 0, topSlotAdd: 0, tempBars: { count: 0, hpPerSlot: 0, currentSlotHp: 0, element: '', passTag: '' } },
        dr: { total: 0, unscaled: 0, scale: 1 },
        mana: { value: 0, max: 0 }
      }
    },
    antiPiercingDr: 0, actions: { max: 2, attackCap: null }, evade: { flat: 0, diceParts: [], advantage: 'normal', areaOutcome: 'half' },
    options: [], conditions: [], conditionCatalog: {}, tickRows: {}, companions: null, auras: [], heldAuras: [], ruleFlags: [], notSimulated: []
  };
}

/**
 * Whether an option is a melee one: it has a reach and no more than a Reach weapon with the Reach property gives (10 ft and
 * one 5 ft increment, p. 82). A ranged option, or one with no range set (`reachFeet: null`, the far band), is not.
 * @param {SimOption} option
 */
export function isMeleeOption(option) {
  return option?.reachFeet !== null && option?.reachFeet !== undefined && option.reachFeet <= REACH_WEAPON_FEET + REACH_INCREMENT_FEET;
}
