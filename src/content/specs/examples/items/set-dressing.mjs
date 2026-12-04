/**
 * src/content/specs/examples/items/set-dressing.mjs
 * Unreleased set "Set Dressing": the props the crew leaves where a crawler will find them. `exampleId('sd', 'i', 1..8)`:
 * 1-4 traps (loot type `trap`: a crafted obvious one that burns, an alarm light with no damage, a hidden trapdoor with
 * three disarm checks, a magical teleport loop nobody can avoid); 5 a Prop Chest (loot type `box`, tagged hidden-off, one
 * item row and a gold formula); 6 lockpicks (`item.lockpicks`); 7 a key (`item.key`, its identifier is the lock's key id);
 * 8 a debuff for a shoulder used as a battering ram; 9-10 two skills whose `checkModifiers` rows read the situations
 * `situation.trap_scan` and `situation.no_lockpicks` (Disadvantage below a Rank). All text is original.
 * Placed Regions and walls are scene data and are not in packs.
 */
import { SYSTEM_ID } from '../../../../constants.mjs';
import { exampleId } from '../ids.mjs';

const id = (n) => exampleId('sd', 'i', n);
const itemUuid = (n) => `Compendium.${SYSTEM_ID}.examples-items.Item.${id(n)}`;

export const SPECS = Object.freeze([
  {
    type: 'loot',
    _id: id(1),
    name: 'Streamer Charge',
    img: 'icons/svg/explosion.svg',
    system: {
      identifier: 'streamer-charge',
      description: '<p>A cardboard tube with a pull tab, sitting in plain view at ankle height. It is not hiding. It wants to be seen, and then it wants to go off. A burst of burning streamers for one d6 Fire per Floor.</p>',
      lootType: 'trap',
      quantity: 1,
      tags: ['trap.kind.crafted', 'trap.concealment.obvious'],
      trap: {
        effects: { dice: '', damageType: 'Fire' },
        foundText: 'A tube of streamers with a pull tab sticks out of the floor.',
        springText: 'The tube goes off with a cheerful pop and a great deal of fire.'
      }
    }
  },
  {
    type: 'loot',
    _id: id(2),
    name: 'Applause Light',
    img: 'icons/svg/light.svg',
    system: {
      identifier: 'applause-light',
      description: '<p>A lamp on a stand that lights up the moment anyone steps near. It does no damage. It tells everybody in earshot exactly where you are.</p>',
      lootType: 'trap',
      quantity: 1,
      tags: ['trap.kind.alarm', 'trap.concealment.off'],
      trap: {
        effects: { dice: '0', alarm: true },
        foundText: 'A lamp with a sign that reads APPLAUSE.',
        springText: 'The lamp flares and a recorded crowd cheers for you.'
      }
    }
  },
  {
    type: 'loot',
    _id: id(3),
    name: 'Trapdoor Cue',
    img: 'icons/svg/trap.svg',
    system: {
      identifier: 'trapdoor-cue',
      description: '<p>A section of floor painted to match the rest of it, hinged for a cue the crew has not rehearsed. Whoever steps on it can try to jump clear (Dex) and otherwise drops for one d6 Bludgeoning per Floor. Undoing the hinge takes three good checks, because the crew made it sturdy.</p>',
      lootType: 'trap',
      quantity: 1,
      tags: ['trap.kind.dungeon', 'trap.concealment.hidden'],
      trap: {
        avoid: { mode: 'stat', stat: 'dex' },
        disarm: { checks: 3 },
        effects: { dice: '', damageType: 'Bludgeoning' },
        foundText: 'One floor panel is a hair too clean at the seams.',
        springText: 'The panel drops away on cue.'
      }
    }
  },
  {
    type: 'loot',
    _id: id(4),
    name: 'Rehearsal Loop',
    img: 'icons/svg/portal.svg',
    system: {
      identifier: 'rehearsal-loop',
      description: '<p>A patch of corridor that has been rehearsed so many times it now does it on its own. Step in and you are put back where you came from, with no roll to stop it. Only someone trained in the art of the trick (Detect Trap, Rank 5) will notice it is magic.</p>',
      lootType: 'trap',
      quantity: 1,
      tags: ['trap.kind.teleport', 'trap.concealment.off', 'trap.magical'],
      trap: {
        avoid: { mode: 'none' },
        effects: { dice: '0' },
        foundText: 'The same scuff mark appears twice in a row.',
        springText: 'The corridor resets, and so do you.'
      }
    }
  },
  {
    type: 'loot',
    _id: id(5),
    name: 'Prop Chest',
    img: 'icons/containers/chest/chest-reinforced-steel-red.webp',
    system: {
      identifier: 'prop-chest',
      description: '<p>A chest the guide leaves for the crawlers to open. The lid is real. The contents are whatever the prop department had left over.</p>',
      lootType: 'box',
      quantity: 1,
      tags: ['trap.concealment.off'],
      box: {
        tier: 'bronze',
        contents: [
          { kind: 'item', uuid: itemUuid(6), identifier: 'stagehands-lockpicks', itemType: 'loot', name: "Stagehand's Lockpicks", quantity: 1 },
          { kind: 'gold', formula: '2d6' }
        ],
        whenEmpty: ''
      }
    }
  },
  {
    type: 'loot',
    _id: id(6),
    name: "Stagehand's Lockpicks",
    img: 'icons/svg/up.svg',
    system: {
      identifier: 'stagehands-lockpicks',
      description: '<p>A roll of bent wire and a flashlight the size of a pen. The crew uses it on every door that has to open on cue.</p>',
      lootType: 'treasure',
      quantity: 1,
      tags: ['item.lockpicks']
    }
  },
  {
    type: 'loot',
    _id: id(7),
    name: 'Dressing Room Key',
    img: 'icons/sundries/misc/key-steel.webp',
    system: {
      identifier: 'dressing-room-key',
      description: '<p>A brass key on a star-shaped tag. It opens the dressing room and nothing else, which the star makes a point of.</p>',
      lootType: 'treasure',
      quantity: 1,
      tags: ['item.key']
    }
  },
  {
    type: 'debuff',
    _id: id(8),
    name: 'Sore Shoulder',
    img: 'icons/svg/downgrade.svg',
    system: {
      identifier: 'sore-shoulder',
      severity: 'Minor',
      description: '<p>You put your shoulder into a door, and the door put its door into your shoulder. -1 to Strength Checks through the next round.</p>',
      checkModifiers: [{ kind: 'bonus', value: -1, label: 'Sore Shoulder', condition: { all: ['check.stat', 'stat.str'], any: [], none: [] } }],
      durationConfig: { type: 'rounds', value: 1 }
    }
  },
  {
    type: 'skill',
    _id: id(9),
    name: 'Floor Sweep',
    img: 'icons/svg/eye.svg',
    system: {
      identifier: 'floor-sweep',
      stat: 'int',
      rank: 1,
      description: '<p>You walk the set looking for panels that are a hair too clean. Sweeping a whole room, or doing it on the move, rolls with Disadvantage until Rank 6.</p>',
      checkModifiers: [
        { kind: 'advantage', advantage: 'disadvantage', label: 'Sweeping on the move', maxRank: 5, condition: { all: ['situation.trap_scan'], any: [], none: [] } }
      ]
    }
  },
  {
    type: 'skill',
    _id: id(10),
    name: 'Improvised Picking',
    img: 'icons/svg/padlock.svg',
    system: {
      identifier: 'improvised-picking',
      stat: 'dex',
      rank: 1,
      description: '<p>You open a lock with a hairpin and a bad attitude. Without proper tools it rolls with Disadvantage until Rank 8.</p>',
      checkModifiers: [
        { kind: 'advantage', advantage: 'disadvantage', label: 'No proper tools', maxRank: 7, condition: { all: ['situation.no_lockpicks'], any: [], none: [] } }
      ]
    }
  }
]);
