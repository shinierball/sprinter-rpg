/**
 * src/content/specs/examples/items/ring-side.mjs
 * Unreleased set "Ring Side": a spell or Skill keeps its attack area and its aura as two separate things.
 * `exampleId('rg', 'i', 1..2)`.
 *   1 Encore Smoke Machine  a spell that is a 15-foot cone attack on enemies (`area`, Fire) and also leaves a 10-foot ring
 *                           around its caster that gives allies +1 Evade (`aura`, `targetFilter: allies`)
 *   2 Crowd Surfer's Wave   a Skill whose aura heals each ally within 10 feet by one Health Bar every pulse (`aura`,
 *                           `healingBars`) and has no area
 * Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';

const id = (n) => exampleId('rg', 'i', n);

export const SPECS = Object.freeze([
  {
    type: 'spell',
    _id: id(1),
    name: 'Encore Smoke Machine',
    img: 'icons/svg/fire.svg',
    system: {
      identifier: 'encore-smoke-machine',
      stat: 'int',
      rank: 1,
      manaCost: 3,
      checkType: 'attack',
      description: '<p>The crew was told to give the finale everything. A 15-foot cone of burning fog, 1d6 Fire damage, enemies only. What is left of the fog hangs around you in a 10-foot ring, and every ally inside it is easier to miss.</p>',
      tags: ['element.fire'],
      area: { hasArea: true, shape: 'cone', radius: 15, targetFilter: 'enemies' },
      baseDamage: { dice: '1d6', stat: 'int', damageType: 'Fire' },
      aura: { hasAura: true, radius: 10, targetFilter: 'allies', evadeBonus: 1 }
    }
  },
  {
    type: 'skill',
    _id: id(2),
    name: 'Crowd Surfer\'s Wave',
    img: 'icons/svg/aura.svg',
    system: {
      identifier: 'crowd-surfers-wave',
      stat: 'cha',
      rank: 1,
      description: '<p>You lie back and the audience passes you along, hands under your shoulders, one wave after another. Each round every ally within 10 feet gets 1 Health Bar back, and none of them were asked first.</p>',
      tags: ['skillGroup.social'],
      delivery: 'self',
      aura: { hasAura: true, radius: 10, targetFilter: 'allies', healingBars: 1 }
    }
  }
]);
