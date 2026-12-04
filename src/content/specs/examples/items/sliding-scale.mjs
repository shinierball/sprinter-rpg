/**
 * src/content/specs/examples/items/sliding-scale.mjs
 * Unreleased set "Sliding Scale": a spell whose ticket prices are posted at the door. `exampleId('sl', 'i', 1)`: an attack
 * spell whose Rank 5 break offers three cast options (a cheaper cast that hits softer, a dearer cast with a Rank die, and
 * one that lands the example debuff of Stage Fright instead of damage) and whose Rank 10 break's Rank die lands at the end
 * of the round. Original text.
 */
import { exampleId } from '../ids.mjs';

export const SPECS = Object.freeze([
  {
    type: 'spell',
    _id: exampleId('sl', 'i', 1),
    name: 'Ticket Tier Zap',
    img: 'icons/svg/lightning.svg',
    system: {
      identifier: 'ticket-tier-zap',
      rank: 1,
      stat: 'int',
      manaCost: 4,
      range: '30 feet',
      duration: 'Instantaneous',
      checkType: 'attack',
      baseDamage: { dice: '1d6', stat: 'int', damageType: 'Electric' },
      delivery: 'target',
      description: '<p>A studio zap with the prices posted at the door: 1d6 Electric damage plus Int. From Rank 5 you pick a seat when you cast: the cheap seats cost 2 Mana and take 3 off the damage, the VIP section costs 6 Mana and adds a Rank damage die, and Freeze Frame costs the usual 4 Mana, deals no damage and leaves the target caught in the Spotlight Freeze Debuff. From Rank 10 a Rank damage die arrives at the end of the round, because the applause arrives late.</p>',
      tags: ['kind.spell', 'action.attack', 'stat.int', 'element.electric', 'delivery.target'],
      rankBreaks: {
        rank5: {
          rank: 5,
          notes: 'Pick a seat when you cast.',
          castOptions: [
            { id: 'cheap-seats', label: 'Cheap seats', manaCost: 2, damageBonus: -3 },
            { id: 'vip-section', label: 'VIP section', manaCost: 6, rankDamageDice: 1 },
            { id: 'freeze-frame', label: 'Freeze Frame', replacesDamage: true, debuffs: ['spotlight-freeze'] }
          ]
        },
        rank10: {
          rank: 10,
          rankDamageDice: 1,
          rankDamageTiming: 'roundEnd',
          notes: 'The applause arrives late.'
        }
      }
    }
  }
]);
