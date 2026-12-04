/**
 * src/content/specs/examples/mobs/costume-change.mjs
 * Unreleased set "Costume Change": the Standby Understudy, `exampleId('ch', 'a', 1)`. It is made with the Shape-Shifter Clause
 * (`nature`: an affliction embedded already pending, which the GM changes when its Health reaches a row's percent) and
 * its two attacks are locked per form (`usableWhile`): Clipboard Slap only in the original body, Chomp only while the
 * form tag is in force. A Mob Creator state; the `buildOptions` of the examples-actors pack (`../crawler-build.mjs`)
 * answers the nature's debuff lookup. Original text, written for this system.
 */
import '../../../../data/builders/mob-payload.mjs'; // registers the `mob` payload delegate (pure)
import { exampleId } from '../ids.mjs';
import { FORM_TAG } from '../items/costume-change.mjs';

export const SPECS = Object.freeze([
  {
    type: 'mob',
    _id: exampleId('ch', 'a', 1),
    name: 'Standby Understudy',
    img: 'icons/svg/mystery-man.svg',
    level: 5,
    designFloor: 4,
    size: 'medium',
    creatureType: 'Humanoid',
    abilities: { str: 5, dex: 5, con: 5, int: 3, cha: 6 },
    description: 'Knows every part and has been given none. Changes into whatever costume the scene is short of.',
    aiDescription: 'Our understudy has been waiting eleven seasons for this. The shark suit is hers, and so is the whale.',
    nature: ['shape-shifter-clause'],
    attacks: [
      {
        name: 'Clipboard Slap',
        toHitStat: 'str',
        damageStat: 'str',
        dice: 1, die: 'd6',
        damageType: 'Bludgeoning',
        usableWhile: { all: [], any: [], none: [FORM_TAG] },
        effects: 'Only in her own body. The shark cannot hold a clipboard.'
      },
      {
        name: 'Chomp',
        toHitStat: 'str',
        damageStat: 'str',
        dice: 1, die: 'd10',
        damageType: 'Piercing',
        usableWhile: { all: [FORM_TAG], any: [], none: [] },
        effects: 'Only in a costume. The producers insisted on teeth.'
      }
    ]
  }
]);
