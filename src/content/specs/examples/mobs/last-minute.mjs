/**
 * src/content/specs/examples/mobs/last-minute.mjs
 * Unreleased set "Last Minute" (10.102d2): one mob whose second attack carries a Health gate (`usableAtHealthPercent: 50`): used
 * while its bearer has more than half its Health Bar it asks a Rule Break, and the Combat Simulator holds it back until then. The
 * first attack has no gate, so the pair shows both rows side by side. A Mob Creator state: the card's "Usable at or below % Health"
 * input sets it. `exampleId('lm', 'a', 1)`. Original text, written for this system.
 */
import '../../../../data/builders/mob-payload.mjs'; // registers the `mob` payload delegate (pure)
import { exampleId } from '../ids.mjs';

export const SPECS = Object.freeze([
  {
    type: 'mob',
    _id: exampleId('lm', 'a', 1),
    name: 'Overtime Mascot',
    img: 'icons/svg/skull.svg',
    level: 4,
    designFloor: 2,
    size: 'medium',
    creatureType: 'Humanoid',
    abilities: { str: 5, dex: 4, con: 6, int: 3, cha: 3 },
    description: 'A foam-suited mascot who is paid by the minute and has never once left a game early.',
    aiDescription: 'The costume has a clock in the chest. It is stopped, and it is wrong.',
    attacks: [
      {
        name: 'Foam Handshake',
        toHitStat: 'str',
        damageStat: 'str',
        dice: 1, die: 'd6',
        damageType: 'Bludgeoning',
        hitDifficulty: 11,
        rangeFeet: 5
      },
      {
        name: 'Sudden Death Round',
        toHitStat: 'str',
        damageStat: 'str',
        dice: 2, die: 'd6',
        damageType: 'Bludgeoning',
        hitDifficulty: 12,
        rangeFeet: 5,
        usableAtHealthPercent: 50,
        effects: 'It only comes out when the game is going badly for the mascot.'
      }
    ]
  }
]);
