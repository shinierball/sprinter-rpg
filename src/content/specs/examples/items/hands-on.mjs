/**
 * src/content/specs/examples/items/hands-on.mjs
 * Unreleased set "Hands-On": the `delivery.touch` tag, a spell or Skill delivered at melee range, 5 ft.
 * `exampleId('ho', 'i', 1..3)`.
 *   1 Sponsor Handshake   an attack spell by touch; Rank 10 a Range bonus of 5 ft that adds to its reach
 *   2 Makeup Touch-Up     a passive heal by touch, judged at the cast
 *   3 Mic Check           an attack Skill by touch
 * Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';

const id = (n) => exampleId('ho', 'i', n);

export const SPECS = Object.freeze([
  {
    type: 'spell',
    _id: id(1),
    name: 'Sponsor Handshake',
    img: 'icons/svg/lightning.svg',
    system: {
      identifier: 'sponsor-handshake',
      stat: 'int',
      rank: 1,
      manaCost: 3,
      range: 'Touch',
      checkType: 'attack',
      delivery: 'touch',
      description: '<p>A firm grip, a warm smile and a small static shock the contract did not mention. The target must be within 5 feet: 1d6 + Int Electric damage, and no cover or crowding enemy spoils the aim. From Rank 5 the shock is 1d6 more, and from Rank 10 the handshake now reaches across the podium, 5 feet farther.</p>',
      tags: ['element.electric'],
      baseDamage: { dice: '1d6', stat: 'int', damageType: 'Electric' },
      rankBreaks: {
        rank5: { rank: 5, damageDice: '1d6' },
        rank10: { rank: 10, rangeBonus: 5 }
      }
    }
  },
  {
    type: 'spell',
    _id: id(2),
    name: 'Makeup Touch-Up',
    img: 'icons/svg/heal.svg',
    system: {
      identifier: 'makeup-touch-up',
      stat: 'cha',
      rank: 1,
      manaCost: 2,
      range: 'Touch',
      checkType: 'none',
      delivery: 'touch',
      description: '<p>A quick dab between takes. A creature within 5 feet, you included, regains 1d3 Health Bars. The make-up department insists this is not healing, only continuity.</p>',
      tags: ['school.healing'],
      healing: { hasHealing: true, barsFormula: '1d3', targetFilter: 'all' }
    }
  },
  {
    type: 'skill',
    _id: id(3),
    name: 'Mic Check',
    img: 'icons/svg/sound.svg',
    system: {
      identifier: 'mic-check',
      stat: 'cha',
      rank: 0,
      checkType: 'attack',
      isAttack: true,
      hasDamage: true,
      delivery: 'touch',
      description: '<p>You tap the target on the chest, loudly, and say "one, two". It must be within 5 feet. Base Damage: 1d6 + Charisma Sonic, and nobody on the crew will tell you why it works.</p>',
      tags: ['skillGroup.combat', 'action.attack'],
      baseDamage: { dice: '1d6', stat: 'cha', damageType: 'Sonic' }
    }
  }
]);
