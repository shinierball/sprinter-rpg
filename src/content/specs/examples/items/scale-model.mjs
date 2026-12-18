/**
 * src/content/specs/examples/items/scale-model.mjs
 * Unreleased set "Scale Model": sizes that add a Stat of the one holding the item (a short name is the Mod, a full name the score).
 * `exampleId('sz', 'i', 1..4)`.
 *   1 Floodlight Pan       a spell: a Burst of 10 ft + the caster's Int Mod, and + Intelligence at Rank 10
 *   2 Presence Field       a spell: an aura of 5 ft + the caster's Charisma score, that gives allies inside +1 Evade
 *   3 Long Arm of the Gag  a Skill: an attack with a Range that adds Str Mod at Rank 5 and the Str score at Rank 15
 *   4 Follow Spot          a spell: a Burst of 5 ft + the caster's Intelligence score
 * Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';

const id = (n) => exampleId('sz', 'i', n);

export const SPECS = Object.freeze([
  {
    type: 'spell',
    _id: id(1),
    name: 'Floodlight Pan',
    img: 'icons/svg/light.svg',
    system: {
      identifier: 'floodlight-pan',
      stat: 'int',
      rank: 1,
      manaCost: 4,
      range: '30 feet',
      rangeFeet: 30,
      checkType: 'attack',
      delivery: 'placed',
      description: '<p>The lighting rig swings round and everyone in a 10 ft Burst, plus your Int Mod in feet, is suddenly very visible: 1d6 + Int Holy damage. From Rank 10 the Burst is your whole Intelligence score wider.</p>',
      tags: ['delivery.placed', 'element.holy'],
      baseDamage: { dice: '1d6', stat: 'int', damageType: 'Holy' },
      area: { hasArea: true, shape: 'burst', radius: 10, radiusPlus: { stat: 'int', form: 'mod' }, targetFilter: 'enemies' },
      rankBreaks: {
        rank10: { rank: 10, area: { radiusPlus: { stat: 'int', form: 'score' } } }
      }
    }
  },
  {
    type: 'spell',
    _id: id(2),
    name: 'Presence Field',
    img: 'icons/svg/aura.svg',
    system: {
      identifier: 'presence-field',
      stat: 'cha',
      rank: 1,
      manaCost: 3,
      range: 'Self',
      checkType: 'none',
      delivery: 'self',
      description: '<p>You stand there, charismatically. Allies within 5 ft of you, plus your Charisma score in feet, take +1 Evade for as long as the field holds, and nobody on the crew can say why it works.</p>',
      tags: ['delivery.self'],
      aura: { hasAura: true, radius: 5, radiusPlus: { stat: 'cha', form: 'score' }, targetFilter: 'allies', evadeBonus: 1 }
    }
  },
  {
    type: 'skill',
    _id: id(3),
    name: 'Long Arm of the Gag',
    img: 'icons/svg/target.svg',
    system: {
      identifier: 'long-arm-of-the-gag',
      stat: 'dex',
      rank: 0,
      checkType: 'attack',
      isAttack: true,
      hasDamage: true,
      rangeFeet: 20,
      description: '<p>A rubber glove on a spring, launched at 1d4 + Str Bludgeoning damage. Range: 20 feet. From Rank 5 the spring is your Str Mod in feet longer, and from Rank 15 your whole Strength score.</p>',
      tags: ['skillGroup.combat', 'action.attack'],
      baseDamage: { dice: '1d4', stat: 'str', damageType: 'Bludgeoning' },
      rankBreaks: {
        rank5: { rank: 5, rangePlus: { stat: 'str', form: 'mod' } },
        rank15: { rank: 15, rangePlus: { stat: 'str', form: 'score' } }
      }
    }
  },
  {
    type: 'spell',
    _id: id(4),
    name: 'Follow Spot',
    img: 'icons/svg/light.svg',
    system: {
      identifier: 'follow-spot',
      stat: 'int',
      rank: 1,
      manaCost: 2,
      range: '30 feet',
      rangeFeet: 30,
      checkType: 'attack',
      delivery: 'placed',
      description: '<p>A small bright circle that follows whoever you point at: everything within 5 ft of it, plus your whole Intelligence score in feet, takes 1d4 + Int Holy damage. The operator finds this disproportionate and has said so.</p>',
      tags: ['delivery.placed', 'element.holy'],
      baseDamage: { dice: '1d4', stat: 'int', damageType: 'Holy' },
      area: { hasArea: true, shape: 'burst', radius: 5, radiusPlus: { stat: 'int', form: 'score' }, targetFilter: 'enemies' }
    }
  }
]);
