/**
 * src/content/specs/examples/items/slow-drip.mjs
 * Unreleased set "Slow Drip": Mana over time and party bands. `exampleId('dp', 'i', 1..4)`: 1 a potion whose restore is spread
 * over rounds (`overRounds`), 2 a buff with `manaPerRound` and a one-minute clock length, 3 the consumable whose Grant Buff
 * outcome lands that buff, 4 a loot box whose three gold rows are banded by party size (`partyMin` / `partyMax`; gold rows, because dropping the same item
 * twice stacks one row, so the sheet cannot make three item rows of one prize, Question 3841). Original text.
 */
import { exampleId } from '../ids.mjs';

const id = (n) => exampleId('dp', 'i', n);

/** The hamper's gold row for a band of party sizes (0 = no bound). A gold row has an Add button, so the sheet can make the three. */
const goldRow = (formula, partyMin, partyMax) => ({ kind: 'gold', formula, partyMin, partyMax });

export const SPECS = Object.freeze([
  {
    type: 'loot',
    _id: id(1),
    name: 'Sponsored Electrolyte Drip',
    img: 'icons/consumables/potions/bottle-round-corked-blue.webp',
    system: {
      identifier: 'sponsored-electrolyte-drip',
      description: '<p>A sponsor\'s drink with a long straw and a longer disclaimer. It does not hand over its Mana in one go: you get 4 Mana back at each Clean Up for 6 rounds, and out of combat 4 every 10 seconds for a minute. Two of them at once give 8 a round, and the sponsor calls that a bundle.</p>',
      lootType: 'potion',
      quantity: 1,
      executionMode: 'all',
      outcomes: [
        { type: 'restore_resource', name: 'Steady Top-Up', resource: 'mana', amount: 4, overRounds: 6, targetType: 'self', description: 'The label says "a little at a time" and means it.' }
      ]
    }
  },
  {
    type: 'buff',
    _id: id(2),
    name: 'Studio Drip Line',
    img: 'icons/svg/aura.svg',
    system: {
      identifier: 'studio-drip-line',
      description: '<p>A line taped to your arm by someone with a clipboard. It gives you 2 Mana at each Clean Up while it runs, and every 10 seconds of the clock out of combat. It runs for a minute, and the tape holds for exactly that long.</p>',
      manaPerRound: '2',
      durationConfig: { type: 'minutes', value: 1 }
    }
  },
  {
    type: 'loot',
    _id: id(3),
    name: 'Backstage Drip Bag',
    img: 'icons/consumables/potions/bottle-corked-green.webp',
    system: {
      identifier: 'backstage-drip-bag',
      description: '<p>A bag of something clear on a hook. Hang it up and the Studio Drip Line runs in you for the next minute. It is one use, and the bag is not returnable.</p>',
      lootType: 'consumable',
      quantity: 1,
      executionMode: 'all',
      outcomes: [
        { type: 'buff', name: 'Hang the Bag', buffIdentifier: 'studio-drip-line', targetType: 'self', description: 'You are, briefly, a hydration station.' }
      ]
    }
  },
  {
    type: 'loot',
    _id: id(4),
    name: 'Contestant Welcome Hamper',
    img: 'icons/containers/chest/chest-reinforced-steel-red.webp',
    system: {
      identifier: 'contestant-welcome-hamper',
      description: '<p>Packed by team size, so that nobody feels left out and nobody feels special. The gold is a stipend, and the stipend is smaller the more of you there are. A party of two or fewer finds 30 gold, three or four find 20 and five or more find 10. The hamper counts the party, not the contestants.</p>',
      lootType: 'box',
      quantity: 1,
      box: {
        tier: 'bronze',
        contents: [goldRow('30', 0, 2), goldRow('20', 3, 4), goldRow('10', 5, 0)],
        whenEmpty: ''
      }
    }
  }
]);
