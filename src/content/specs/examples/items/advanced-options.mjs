/**
 * src/content/specs/examples/items/advanced-options.mjs
 * Unreleased set "Advanced Options": items made in the advanced item builder, one per kind it adds pages for, each using
 * more than one page. `exampleId('ao', 'i', 1..5)`: 1 a weapon with a Stat Bonus (the Weapon builder's More page),
 * 2 a buff, 3 a debuff, 4 a spell with a rank break, 5 a consumable. Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';

const id = (n) => exampleId('ao', 'i', n);

export const SPECS = Object.freeze([
  {
    type: 'gear',
    _id: id(1),
    name: 'Deluxe Trim Pole',
    img: 'icons/svg/combat.svg',
    system: {
      identifier: 'deluxe-trim-pole',
      slot: 'hands',
      isWeapon: true,
      description: '<p>A pole for hanging banners, upgraded by someone who had a catalogue. It is a pole, so Quarterstaff Training applies, and the grip is sized for a confident handshake: +1 Strength while you hold it.</p>',
      tags: ['weapon.quarterstaff'],
      associatedSkills: ['quarterstaff'],
      grants: [{ kind: 'stat', stat: 'str', value: 1 }]
    }
  },
  {
    type: 'buff',
    _id: id(2),
    name: 'Studio Lighting Glow',
    img: 'icons/svg/aura.svg',
    system: {
      identifier: 'studio-lighting-glow',
      description: '<p>A flattering key light follows you for 5 minutes. Nothing that hits you is worth a second take: you get 1 DR.</p>',
      tags: ['school.utility'],
      defenseModifiers: [{ kind: 'dr', value: 1, label: 'Flattering light' }],
      durationConfig: { type: 'minutes', value: 5 }
    }
  },
  {
    type: 'debuff',
    _id: id(3),
    name: 'Buyer\'s Remorse',
    img: 'icons/svg/downgrade.svg',
    system: {
      identifier: 'buyers-remorse',
      severity: 'Minor',
      description: '<p>You are sure you should have asked for the receipt. Everything you do for the next 10 minutes comes with second thoughts: -1 Dexterity.</p>',
      grants: [{ kind: 'stat', stat: 'dex', value: -1 }],
      durationConfig: { type: 'minutes', value: 10 }
    }
  },
  {
    type: 'spell',
    _id: id(4),
    name: 'Feature Creep',
    img: 'icons/svg/book.svg',
    system: {
      identifier: 'feature-creep',
      rank: 1,
      stat: 'int',
      manaCost: 3,
      range: '20 feet',
      checkType: 'attack',
      description: '<p>The target is handed a requirements document that keeps growing. 1d6 + Int Force damage, 20 feet. At Rank 5 the document adds a further 1d4 Force damage.</p>',
      tags: ['element.force'],
      baseDamage: { dice: '1d6', stat: 'int', damageType: 'Force' },
      rankBreaks: { rank5: { rank: 5, damageDice: '1d4', damageType: 'Force' } }
    }
  },
  {
    type: 'loot',
    _id: id(5),
    name: 'Complimentary Upgrade Voucher',
    img: 'icons/consumables/potions/bottle-round-corked-red.webp',
    system: {
      identifier: 'complimentary-upgrade-voucher',
      description: '<p>Redeemable at the nearest medical tent for a better seat in the recovery ward. Using it restores 2 Health Bars to you. The voucher is not refundable, and neither is the ward.</p>',
      lootType: 'consumable',
      quantity: 1,
      executionMode: 'all',
      outcomes: [{ type: 'heal', name: 'Better Seat', healBars: 2, targetType: 'self' }]
    }
  }
]);
