/**
 * src/content/specs/examples/items/encore.mjs
 * Unreleased set "Encore": the Double Tap maneuver offered two ways. `exampleId('en', 'i', 1..2)`: 1 a Passive Skill that carries
 * `rule.double-tap` (its own `declare` row offers the maneuver on every Attack); 2 a gear item whose own `declare` row in
 * `attackModifiers` offers the same maneuver (`situation.double_tap`) to whoever wears it. Ticked, the maneuver marks the Skill that
 * offered it on an Amazing Success or better. Original text.
 */
import { exampleId } from '../ids.mjs';

export const SPECS = Object.freeze([
  {
    type: 'skill',
    _id: exampleId('en', 'i', 1),
    name: 'Heckler\'s Reprise',
    img: 'icons/svg/target.svg',
    system: {
      identifier: 'hecklers-reprise',
      description: '<p>You announce an encore before anyone has asked for one and give the whole round to a single heckler. While you hold this Skill the Attack Options window offers Double Tap; tick it and every Attack this round goes at the one target. When an Attack lands as an Amazing Success or better, this Skill is marked for advancement.</p>',
      stat: 'dex',
      rank: 1,
      checkType: 'passive',
      tags: ['skillGroup.utility', 'rule.double-tap']
    }
  },
  {
    type: 'gear',
    _id: exampleId('en', 'i', 2),
    name: 'Stage Manager\'s Headset',
    img: 'icons/svg/sound.svg',
    system: {
      identifier: 'stage-managers-headset',
      description: '<p>A headset with one working earpiece and a clipboard voice. Wearing it lets you call the encore: the Attack Options window offers Double Tap, the same as the Skill that teaches it. The headset takes no mark for advancement; it has never been told it can.</p>',
      slot: 'accessory',
      isWeapon: false,
      attackModifiers: [{ kind: 'declare', label: 'Call the encore', option: 'amazing', condition: { all: ['situation.double_tap'] } }]
    }
  }
]);
