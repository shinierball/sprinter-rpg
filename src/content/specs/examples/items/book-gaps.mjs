/**
 * src/content/specs/examples/items/book-gaps.mjs
 * Unreleased set "Book Gaps" (12.43): one example per piece the row adds, each authorable on the item sheet. Append only.
 * `exampleId('bq', 'i', n)`: 1 loafers carrying `rule.dying-move` (a Dying wearer may Move with no Rule Break, 12.43g);
 * 2 Rental Fog Machine, a thrown cloud with `area.obscures` and `area.lasts` placed from its Use card (12.43c);
 * 3 Haze Goggles, `situation.through_smoke` in an attack row (12.43c);
 * 4 Prop Sharpener, an enchant row with `targetItemQuery` and a damage row with `stat: 'roll'` (12.43i).
 * 5 Favourite Segment Badge, a Skill chosen and a race rolled when it is received (`pick` on a grant and a reaction row, 12.43d).
 * 6 Understudy's Cummerbund, `healthBarCount` and `topSlotAdd` defence rows: one slot fewer, the first slot holds more (12.43e).
 * 7 Sponsor Trophy, the three context tags (`situation.foe_higher_level` on a kill heal that rolls `dice` and reaches a chosen party member,
 * `situation.attacker_outside_party` on an immunity, `situation.collapse_within_30h` on a Move row, 12.43f). Original text.
 */
import { exampleId } from '../ids.mjs';

const when = (...all) => ({ all, any: [], none: [] });

const id = (n) => exampleId('bq', 'i', n);

export const SPECS = Object.freeze([
  {
    type: 'gear',
    _id: id(1),
    name: 'Show Must Go On Loafers',
    img: 'icons/svg/item-bag.svg',
    system: {
      identifier: 'show-must-go-on-loafers',
      slot: 'feet',
      quantity: 1,
      description: '<p>Standard issue for the contestants who are, technically, already finished. While you are Dying you still may Move: the loafers keep walking, and the producers keep the camera on you. Anything else a Dying contestant tries still asks the GM for a Rule Break.</p>',
      tags: ['rule.dying-move']
    }
  },
  {
    type: 'gear',
    _id: id(2),
    name: 'Rental Fog Machine',
    img: 'icons/magic/air/fog-gas-smoke-dense-white.webp',
    system: {
      identifier: 'rental-fog-machine',
      slot: 'accessory',
      quantity: 1,
      hasActivatedAbility: true,
      executionMode: 'all',
      description: '<p>The studio rents these by the minute and charges for the minutes you did not use. Using it puts a 20 foot cloud on the map where it lands. The cloud clears after 2 minutes, or sooner if the GM opens a door. Anyone attacking from the cloud or into it attacks at Disadvantage.</p>',
      tags: ['kind.gear', 'usage.consumable'],
      area: { hasArea: true, shape: 'blast', radius: 20, targetFilter: 'both', obscures: true, lasts: { value: 2, unit: 'minutes' } }
    }
  },
  {
    type: 'gear',
    _id: id(3),
    name: 'Haze Goggles',
    img: 'icons/svg/eye.svg',
    system: {
      identifier: 'haze-goggles',
      slot: 'head',
      description: '<p>Tinted lenses the lighting department swears are for the cameras. Your attacks get +2 to hit while you or your target stand in smoke, which the department did not plan for either.</p>',
      tags: ['kind.gear'],
      attackModifiers: [{ kind: 'bonus', value: 2, label: 'Through the haze', condition: when('situation.through_smoke') }]
    }
  },
  {
    type: 'loot',
    _id: id(4),
    name: 'Prop Sharpener',
    img: 'icons/svg/sword.svg',
    system: {
      identifier: 'prop-sharpener',
      description: '<p>The prop department insists these only work on edged and pointed props, and checks. Use it on an equipped dagger, rapier, polearm, javelin, lance, shuriken or other edged weapon and its damage gains your own Stat Mod, the one its own roll uses. Anything else it touches is a Rule Break.</p>',
      lootType: 'consumable',
      quantity: 1,
      executionMode: 'all',
      outcomes: [{
        type: 'enchant_item',
        name: 'Keen Edge',
        targetItemQuery: { any: ['weaponGroup.edge', 'weapon.dagger', 'weapon.rapier', 'weapon.polearm', 'weapon.javelin', 'weapon.lance', 'weapon.shuriken'] },
        enchantments: [{ id: 'keen-edge', label: 'Keen Edge', property: '', category: 'other', bonusLevel: 1, materials: [], rows: { damageModifiers: [{ label: 'Keen Edge', mode: 'add', stat: 'roll' }] } }],
        description: 'Pick an equipped edged or pointed weapon. Its damage gains your Stat Mod again.'
      }]
    }
  },
  {
    type: 'gear',
    _id: id(5),
    name: 'Favourite Segment Badge',
    img: 'icons/svg/item-bag.svg',
    system: {
      identifier: 'favourite-segment-badge',
      slot: 'accessory',
      quantity: 1,
      description: '<p>Issued to contestants on the day they are asked which part of the show they like best, and it will not do anything until they say. Choose a Skill when you receive it: while it is worn, that Skill is at least Rank 15, and you have it even if you never trained it. The badge also rolls a die on the network\'s guest list to decide whose crowd is on your side: that race is not automatically hostile to you, and turns hostile for the rest of the Floor if the badge comes off.</p>',
      tags: ['kind.gear'],
      grants: [{ kind: 'rank_raise', floor: 15, value: 0, giveIfMissing: true, label: 'Your favourite segment', pick: { kind: 'skill' } }],
      reactions: [{
        reactor: 'other', kind: 'attitude', option: 'reluctant', lapse: 'hostileFloor', label: 'Hostility held off',
        pick: { kind: 'race', roll: '1d6', table: [{ min: 1, max: 3, value: 'elven' }, { min: 4, max: 6, value: 'orc' }] }
      }]
    }
  },
  {
    type: 'gear',
    _id: id(6),
    name: "Understudy's Cummerbund",
    img: 'icons/svg/item-bag.svg',
    system: {
      identifier: 'understudys-cummerbund',
      slot: 'torso',
      quantity: 1,
      description: '<p>Cut for a smaller part, with extra padding where the cameras look first. You have one fewer Health Bar slot while you wear it, and your first slot holds 10 more HP, so the first 10 damage you take from full health are part of it.</p>',
      tags: ['kind.gear'],
      defenseModifiers: [
        { kind: 'healthBarCount', value: -1, label: 'Smaller part' },
        { kind: 'topSlotAdd', value: 10, label: 'Padding where it shows' }
      ]
    }
  },
  {
    type: 'gear',
    _id: id(7),
    name: 'Sponsor Trophy',
    img: 'icons/svg/item-bag.svg',
    system: {
      identifier: 'sponsor-trophy',
      slot: 'accessory',
      quantity: 1,
      description: '<p>Presented by a sponsor who watched the replay twice. Each time a Mob that outranks you in Level dies by your hand, name a party member and they heal 1d2+1d4 Health Bar slots. You are immune to damage from crawlers outside your party unless it comes from a Spell. While fewer than 30 hours remain before the floor collapses, your Move is increased by 10, because the sponsor would like to see the finale.</p>',
      tags: ['kind.gear'],
      eventTriggers: [{ label: 'Higher-Level kill heals a party member', event: 'kill', kind: 'heal', dice: '1d2+1d4', target: 'target.one', condition: when('situation.foe_higher_level') }],
      defenseModifiers: [{ kind: 'immunity', label: 'Outsiders\' non-Spell damage', condition: { all: ['situation.attacker_outside_party'], any: [], none: ['kind.spell'] } }],
      vehicleModifiers: [{ kind: 'moveAdd', value: 10, label: 'Fewer than 30 hours to collapse', condition: when('situation.collapse_within_30h') }]
    }
  }
]);
