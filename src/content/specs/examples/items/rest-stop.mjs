/**
 * src/content/specs/examples/items/rest-stop.mjs
 * Unreleased set "Rest Stop": the studio's contestant lounge, where the perks are real and the fine print is longer.
 * `exampleId('rz', 'i', n)`: 1 a buff whose five stat rows read the Floor (`valueFrom: 'floor'`), 2 a buff with a `drScale`
 * row that multiplies the DR in force, 3 an activated buff whose `activate` rows restore Health and Mana to full on Use,
 * 4 a buff that restores Mana on a slow cadence sized by a Stat, 5 a buff that gives a Climb Move at the bearer's Move,
 * 6 a buff whose `safeFall` row offers Safe Fall on a long fall card. Original text.
 */
import { exampleId } from '../ids.mjs';

const id = (n) => exampleId('rz', 'i', n);

/** One stat row that adds the Floor Number; five of them make "every Stat". */
const floorRow = (stat) => ({ kind: 'stat', stat, value: 0, valueFrom: 'floor' });

export const SPECS = Object.freeze([
  {
    type: 'buff',
    _id: id(1),
    name: 'Union-Mandated Nap',
    img: 'icons/svg/sleep.svg',
    system: {
      identifier: 'union-mandated-nap',
      description: '<p>Thirty hours of lying down on company time. You wake up better at everything, by exactly as much as the number on the floor you woke up on: on Floor 3, every Stat is 3 higher. Go down a floor mid-nap and the lounge adds the difference, with a form.</p>',
      grants: ['str', 'dex', 'con', 'int', 'cha'].map(floorRow),
      durationConfig: { type: 'hours', value: 30 }
    }
  },
  {
    type: 'buff',
    _id: id(2),
    name: 'Second Coat of Lacquer',
    img: 'icons/svg/shield.svg',
    system: {
      identifier: 'second-coat-of-lacquer',
      description: '<p>The makeup department applies a finish rated for pyrotechnics. For ten minutes all the Damage Resistance you have is multiplied by 2: armor, buffs and everything else, but not the points you bought for a single hit. A second coat on top of the first multiplies it by 2 again, and the makeup department does not take responsibility for that.</p>',
      defenseModifiers: [{ kind: 'drScale', value: 2 }],
      durationConfig: { type: 'minutes', value: 10 }
    }
  },
  {
    type: 'buff',
    _id: id(3),
    name: 'Full Reset Button',
    img: 'icons/svg/upgrade.svg',
    system: {
      identifier: 'full-reset-button',
      description: '<p>A red button under a glass lid, behind a sign that reads "Not For Use In Front Of The Audience". Press it and your Health and your Mana go back to full at once. The lid snaps shut the instant you let go and stays locked for five hours, and pressing it early takes a Rule Break and a signature.</p>',
      activation: { enabled: true, cooldown: { value: 5, unit: 'hours' }, window: { unit: 'seconds', value: 0 } },
      eventTriggers: [
        { label: 'Full Reset Button', event: 'activate', kind: 'healFull' },
        { label: 'Full Reset Button', event: 'activate', kind: 'manaFull' }
      ]
    }
  },
  {
    type: 'buff',
    _id: id(4),
    name: 'Teleprompter Drip',
    img: 'icons/svg/aura.svg',
    system: {
      identifier: 'teleprompter-drip',
      description: '<p>A slow feed of cue cards that restores your Mana every five minutes: 1 Mana for each point of your Charisma Mod, because the producers insist the charming ones need the least rest. Counted from the world clock or, in a fight, every 30th round.</p>',
      manaPerRound: '1',
      manaCadence: { every: 30 },
      manaScaleBy: { source: 'stat', stat: 'cha' },
      durationConfig: { type: 'hours', value: 1 }
    }
  },
  {
    type: 'buff',
    _id: id(5),
    name: 'Gaffer Tape Soles',
    img: 'icons/svg/up.svg',
    system: {
      identifier: 'gaffer-tape-soles',
      description: '<p>Silver tape, wrapped twice around each boot by a crew member who will not say how many walls it has held up. For ten minutes you have a Climb Move equal to your Move: walls, scaffolds and the set of the second act cost you no extra movement, and if your Move is cut in half, so is your climbing.</p>',
      vehicleModifiers: [{ kind: 'moveMode', option: 'climb' }],
      durationConfig: { type: 'minutes', value: 10 }
    }
  },
  {
    type: 'buff',
    _id: id(6),
    name: 'Stunt Airbag Clause',
    img: 'icons/svg/regen.svg',
    system: {
      identifier: 'stunt-airbag-clause',
      description: '<p>Page forty of the contestant agreement, in a font chosen to be missed. From a fall of 20 feet or more, you may press Safe Fall on the fall card: the fall deals no damage and you land on your feet. It is your call, not the producers\'.</p>',
      defenseModifiers: [{ kind: 'safeFall', value: 20 }]
    }
  }
]);
