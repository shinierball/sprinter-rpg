/**
 * src/content/specs/examples/items/appraisal-segment.mjs
 * Release set "Appraisal Segment": what the studio's appraiser says an item is worth, one item per way the worth is reached.
 * An item with no price of its own is worth what its effects are worth (gear base, the enchantment ledger and rows priced by
 * the crafting tables, a used-up effect at a fifth); a price set by hand wins, a 0 included. `exampleId('as', 'i', 1..5)`:
 *   1  Studio Prop Ring: one Stat grant, no price set; the worth is worked out (Strength +2: D 4, 500 gold, plus the gear base)
 *   2  Host's Lapel Pin: one ledgered enchantment and the row it wrote; priced once, by the ledger
 *   3  Commemorative Mug: a souvenir whose price is set by hand at 0 (`valueSet`), so it is worth nothing whatever it does
 *   4  Confetti Charge: a potion of one use per dose; priced by one use, a fifth of what the effect would last as
 *   5  Blueprint: Prop Ring: a blueprint for the ring; worth a quarter of the ring
 * Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';

const q = (all = [], any = [], none = []) => ({ all, any, none });

/** The ring's Strength bonus as the blueprint's step: the same +2, so the blueprint is worth a share of the ring's effect. */
const RING_STEP = Object.freeze({
  id: 'prop-ring-strength',
  label: 'Prop Ring Strength',
  property: '',
  category: 'stat',
  bonusLevel: 2,
  materials: [
    { label: 'Misc. Junk', query: q(['material.misc_junk']), quantity: 4, salvageable: true }
  ],
  rows: { grants: [{ kind: 'stat', stat: 'str', value: 2, label: 'Prop Ring' }] }
});

export const SPECS = Object.freeze([
  {
    type: 'gear',
    _id: exampleId('as', 'i', 1),
    name: 'Studio Prop Ring',
    img: 'icons/svg/item-bag.svg',
    system: {
      identifier: 'studio-prop-ring',
      slot: 'accessory',
      description: '<p>Heavier than it looks, which is the point of a prop. Wearing it adds +2 Strength. Nobody typed in a price: the appraiser works one out from what the ring does, and so does every shop that buys it.</p>',
      grants: [{ kind: 'stat', stat: 'str', value: 2, label: 'Prop weight' }]
    }
  },
  {
    type: 'gear',
    _id: exampleId('as', 'i', 2),
    name: 'Host\'s Lapel Pin',
    img: 'icons/svg/aura.svg',
    system: {
      identifier: 'hosts-lapel-pin',
      slot: 'accessory',
      description: '<p>Worn by the host to show how much he likes you. It adds +1 Charisma. The ledger remembers the enchantment that did it, and the appraiser prices that entry once, not the entry and the row it wrote.</p>',
      enchantments: [
        { id: 'lapel-charm', label: 'Camera-Ready Charm', property: '', category: 'stat', bonusLevel: 1, method: 'craft', ruleBreak: false }
      ],
      grants: [{ kind: 'stat', stat: 'cha', value: 1, label: 'Charm', enchantment: 'lapel-charm' }]
    }
  },
  {
    type: 'gear',
    _id: exampleId('as', 'i', 3),
    name: 'Commemorative Mug',
    img: 'icons/svg/coins.svg',
    system: {
      identifier: 'commemorative-mug',
      slot: 'accessory',
      description: '<p>Printed for a season that was cancelled. The studio set its price by hand, at nothing, and the appraiser respects that: a price set on purpose is never second-guessed, a zero included. Left unset, it would be worth the base of any piece of gear.</p>',
      value: 0,
      valueSet: true
    }
  },
  {
    type: 'loot',
    _id: exampleId('as', 'i', 4),
    name: 'Confetti Charge',
    img: 'icons/consumables/potions/bottle-round-corked-red.webp',
    system: {
      identifier: 'confetti-charge',
      description: '<p>One charge, one burst, one lukewarm round of applause that restores five Health Bars. A stack of them is worth a single charge apiece, because each one is used up.</p>',
      lootType: 'potion',
      quantity: 3,
      executionMode: 'all',
      outcomes: [{ type: 'heal', name: 'Lukewarm Applause', healBars: 5, targetType: 'self' }]
    }
  },
  {
    type: 'loot',
    _id: exampleId('as', 'i', 5),
    name: 'Blueprint: Prop Ring',
    img: 'icons/svg/book.svg',
    system: {
      identifier: 'blueprint-prop-ring',
      description: '<p>Diagrams for a ring that weighs more than it should. Gives the item you pick +2 Strength while it is worn. The appraiser values a blueprint at a quarter of what it makes.</p>',
      lootType: 'blueprint',
      quantity: 1,
      blueprint: {
        mode: 'enchant',
        skills: q(['skillGroup.crafting']),
        tables: q(['crafting.table.props']),
        enchantments: [RING_STEP]
      }
    }
  }
]);
