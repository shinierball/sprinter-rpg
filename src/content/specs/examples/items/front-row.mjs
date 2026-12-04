/**
 * src/content/specs/examples/items/front-row.mjs
 * Unreleased set "Front Row": two Area Attack spells side by side. `exampleId('fr', 'i', 1..2)`: 1 a cone that carries
 * `rule.area-each` (its one roll is compared with each creature's own Evade, whatever the world's Area Attack targeting
 * setting says); 2 a small burst with damage and no tag (the world's setting decides how it is judged). Original text.
 */
import { exampleId } from '../ids.mjs';

export const SPECS = Object.freeze([
  {
    type: 'spell',
    _id: exampleId('fr', 'i', 1),
    name: 'Slime Cannon Cue',
    img: 'icons/svg/net.svg',
    system: {
      identifier: 'slime-cannon-cue',
      rank: 1,
      stat: 'int',
      manaCost: 4,
      range: '15 feet',
      duration: 'Instantaneous',
      checkType: 'attack',
      baseDamage: { dice: '', stat: '', damageType: '' },
      delivery: 'placed',
      description: '<p>The host points the slime cannon along the front row and calls each contestant by name. One Spell Attack, a 15ft Cone, and every creature in it is judged on its own Evade, whatever the world\'s Area Attack targeting setting says. Each one it hits is Held.</p>',
      tags: ['kind.spell', 'action.attack', 'shape.aoe', 'shape.cone', 'stat.int', 'delivery.placed', 'rule.area-each'],
      area: { hasArea: true, shape: 'cone', radius: 15, targetFilter: 'enemies' },
      onHit: { debuffs: ['condition.held'] }
    }
  },
  {
    type: 'spell',
    _id: exampleId('fr', 'i', 2),
    name: 'Confetti Mortar',
    img: 'icons/svg/explosion.svg',
    system: {
      identifier: 'confetti-mortar',
      rank: 1,
      stat: 'int',
      manaCost: 4,
      range: '30 feet',
      duration: 'Instantaneous',
      checkType: 'attack',
      baseDamage: { dice: '1d8', stat: 'int', damageType: 'Bludgeoning' },
      delivery: 'placed',
      description: '<p>A mortar of wet confetti, aimed at one seat and landing on the whole row. A 10ft Burst for 1d8 + Intelligence Bludgeoning damage to every creature in it. This spell carries no tag: the world\'s Area Attack targeting setting decides whether the one Attack against the creature you aimed at stands for everyone, or each creature is judged on its own Evade.</p>',
      tags: ['kind.spell', 'action.attack', 'shape.aoe', 'stat.int', 'element.bludgeoning', 'delivery.placed'],
      area: { hasArea: true, shape: 'burst', radius: 10, targetFilter: 'enemies' }
    }
  }
]);
