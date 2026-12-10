/**
 * src/content/specs/examples/mobs/rehearsal-room.mjs
 * Unreleased set "Rehearsal Room": the Understudy, `exampleId('rr', 'a', 1)`, a mob so that the attack bench's "Start from one
 * like it" lists its two attacks first (a mob is the only kind the picker reads); and two mobs for the mob Workbench's "Start from
 * one like it", `exampleId('rr', 'a', 2)` and `exampleId('rr', 'a', 3)`, below.
 *   Rehearsed Haymaker  an attack with its own dice; a Critical Hit leaves the target Wobbly Knees
 *   Mascot Swipe        an attack with reach, a 5-foot burst and a cooldown of one round
 * Each carries a weapon class (`weaponClass.unarmed`, `weaponClass.natural`), so the attack bench draws a fist and a claw.
 * The Warm-Up Act is the smallest start (a minion, one attack with a cooldown, a trophy of two); the Headliner is a boss with a Fire
 * resistance, Mana, a nature affliction, a melee attack with a critical rider and a cone with a save, its stats filled to budget.
 * A Mob Creator state: the replay test enters it through the rendered creator. Original text, written for this system.
 */
import '../../../../data/builders/mob-payload.mjs'; // registers the `mob` payload delegate (pure)
import { exampleId } from '../ids.mjs';

export const SPECS = Object.freeze([
  {
    type: 'mob',
    _id: exampleId('rr', 'a', 1),
    name: 'The Understudy',
    img: 'icons/svg/skull.svg',
    level: 2,
    designFloor: 2,
    size: 'medium',
    creatureType: 'Humanoid',
    tags: ['creature.humanoid'],
    abilities: { str: 5, dex: 4, con: 4, int: 3, cha: 4 },
    description: 'Knows every line and every blow of the lead, and has never been allowed on the stage. It practises on whoever walks into the rehearsal room.',
    aiDescription: 'And now, a stand-in who has waited three seasons for this. Please give the understudy your full attention. It will take it either way.',
    attacks: [
      {
        name: 'Rehearsed Haymaker',
        toHitStat: 'str',
        damageStat: 'str',
        dice: 1, die: 'd8',
        damageType: 'Bludgeoning',
        tags: ['weaponClass.unarmed'],
        onHit: { crit: { debuffs: ['wobbly-knees'] } },
        effects: 'Thrown exactly as it was blocked in the script.'
      },
      {
        name: 'Mascot Swipe',
        toHitStat: 'dex',
        damageStat: 'dex',
        dice: 1, die: 'd6',
        damageType: 'Slashing',
        tags: ['weaponClass.natural'],
        rangeFeet: 10,
        area: { shape: 'burst', radius: 5 },
        cooldown: { value: 1, unit: 'rounds' },
        effects: 'The costume has claws. The costume was not cleared with anyone.'
      }
    ]
  },
  {
    type: 'mob',
    _id: exampleId('rr', 'a', 2),
    name: 'The Warm-Up Act',
    img: 'icons/svg/skull.svg',
    level: 1,
    designFloor: 1,
    size: 'small',
    creatureType: 'Humanoid',
    tags: ['creature.humanoid'],
    isMinion: true,
    abilities: { str: 2, dex: 2, con: 1, int: 1, cha: 2 },
    description: 'Sent out first to make the audience feel tall. It has been told this is a promotion.',
    aiDescription: 'Please welcome the opening act. It has prepared four minutes. It has been given ninety seconds.',
    attacks: [
      {
        name: 'Polite Applause Slap',
        toHitStat: 'str',
        damageStat: 'str',
        dice: 1, die: 'd4',
        damageType: 'Bludgeoning',
        cooldown: { value: 1, unit: 'rounds' },
        effects: 'Delivered with both hands, in rhythm, and with feeling.'
      }
    ],
    loot: [
      { name: 'Unused Ticket Stub', quantity: 2, lootType: 'crafting', value: 0, description: 'Admit one. Nobody did.' }
    ]
  },
  {
    type: 'mob',
    _id: exampleId('rr', 'a', 3),
    name: 'The Headliner',
    img: 'icons/svg/skull.svg',
    level: 4,
    designFloor: 3,
    size: 'large',
    creatureType: 'Humanoid',
    tags: ['creature.humanoid'],
    bossTier: 'neighborhood',
    abilities: { str: 11, dex: 8, con: 8, int: 5, cha: 5 },
    nature: ['wobbly-knees'],
    description: 'The name on the poster. Arrives late, leaves with the prize and expects the crawlers to clap on the way out.',
    aiDescription: 'And now, the reason you bought a ticket. Please remain seated. It will tell you when you may stop.',
    traits: [
      { name: 'Flame-Retardant Cape', type: 'resistance', damageType: 'Fire', tags: [] }
    ],
    attacks: [
      {
        name: 'Encore',
        toHitStat: 'str',
        damageStat: 'str',
        dice: 2, die: 'd8',
        damageType: 'Bludgeoning',
        onHit: { crit: { debuffs: ['wobbly-knees'] } },
        effects: 'Performed again, at length, by popular demand of the performer.'
      },
      {
        name: 'Spotlight Sweep',
        toHitStat: 'dex',
        damageStat: 'dex',
        dice: 1, die: 'd8',
        damageType: 'Fire',
        area: { shape: 'cone', radius: 15 },
        contest: { hasContest: true, targetStat: 'dex', customDC: 12, onFailDebuff: 'wobbly-knees' },
        effects: 'It is very bright. Looking away is the only part of the act that is optional.'
      }
    ]
  }
]);
