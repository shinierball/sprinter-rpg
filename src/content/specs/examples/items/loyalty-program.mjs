/**
 * src/content/specs/examples/items/loyalty-program.mjs
 * Unreleased set "Loyalty Program": the network's own stores reward the contestants who keep coming back. A gear item with
 * a `discount` and a `saleBonus` trade row (`exampleId('lp', 'i', 1)`: a percent off what its wearer buys and a percent on
 * what it sells, added to every merchant quote), and a gear item with an `interest` trade row (`exampleId('lp', 'i', 2)`:
 * a percent of the gold its wearer holds, offered to the GM each time the floor goes up). All text is original.
 */
import { exampleId } from '../ids.mjs';

export const SPECS = Object.freeze([
  {
    type: 'gear',
    _id: exampleId('lp', 'i', 1),
    name: 'Network Rewards Card',
    img: 'icons/svg/coins.svg',
    system: {
      identifier: 'network-rewards-card',
      slot: 'accessory',
      description: '<p>A laminated card from the network\'s own stores. Show it at any shop: you pay 5% less for what you buy, and the shop pays 5% more for what you sell. Points never expire, which is the only promise on the back.</p>',
      tradeModifiers: [
        { kind: 'discount', value: 5, label: 'Member price' },
        { kind: 'saleBonus', value: 5, label: 'Member buyback' }
      ]
    }
  },
  {
    type: 'gear',
    _id: exampleId('lp', 'i', 2),
    name: 'Patient Money Clip',
    img: 'icons/svg/coins.svg',
    system: {
      identifier: 'patient-money-clip',
      slot: 'accessory',
      description: '<p>A clip stamped with the network\'s savings logo. Each time the party goes down to the next floor, the gold you hold in it earns 2% interest. The producers insist this is unrelated to the floors getting more expensive.</p>',
      tradeModifiers: [
        { kind: 'interest', value: 2, label: 'Floor interest' }
      ]
    }
  }
]);
