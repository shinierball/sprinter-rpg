/**
 * src/content/specs/examples/items/prop-bench.mjs
 * Unreleased set "Prop Bench": one example per kind the Workbench draws besides weapons, each made only from the bench's
 * parts, so each opens on its bench as authored and is a starting point for "Start from one like it". `exampleId('pb', 'i', 1..12)`.
 *   1 Pep Talk                buff: a Stat boost, an attack bonus against the undead, stacking to 3, one hour
 *   2 Fire Drill Certificate  buff: a Fire ward and a heal every round
 *   3 Dark Room Rash          debuff: Acid every round, only in darkness, a Dexterity escape, ended by Dying
 *   4 Wet Paint               debuff: an Evade penalty, weak to Fire, becomes Dark Room Rash when applied again, Major
 *   5 Bottled Applause        loot, potion: heals two Health Bar slots
 *   6 Mystery Seltzer         loot, consumable: one of three outcomes at random, weighted
 *   7 Blade Polish            loot, consumable: coats a weapon
 *   8 Green Room Gift Bag     loot, box: gold, a magic item, the opener's pick, and sealed
 *   9 Streamer Mine           loot, trap: Fire, a debuff on a Fail, the injuries, an alarm and a 5 ft Splash
 *  10 Glitter Bomb            loot, trap: a d10 per Floor that springs for one creature picked when it is placed
 *  11 Participation Ribbon    achievement: bronze, one bronze box
 *  12 Showed Up Twice         achievement: gold, two boxes of different kinds, XP and Favor
 * The debuffs they name (`minor-injury`, `major-injury`, `staggered`, `blinded`, Dying) are in a new world, and the seltzer names this set's own rash. Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';

const id = (n) => exampleId('pb', 'i', n);
const q = (all = [], any = [], none = []) => ({ all, any, none });
const doc = (type, n, name, img, system) => ({ type, _id: id(n), name, img, system });

/** A reward row of an achievement: one box of `tier` and `kind` (a `lootbox.*` tag id). */
const rewardBox = (tier, kind) => ({ tier, kind, quantity: 1, uuid: '', identifier: '', name: '', whenEmpty: '' });

export const SPECS = Object.freeze([
  doc('buff', 1, 'Pep Talk', 'icons/svg/aura.svg', {
    identifier: 'pep-talk',
    description: '<p>A producer leans in and says you are doing great, twice. For an hour you gain +2 Charisma, and +1 to attack checks against the undead, who have heard worse. It stacks up to three times, which the producer considers excessive.</p>',
    durationConfig: { type: 'hours', value: 1 },
    grants: [{ kind: 'stat', stat: 'cha', value: 2 }],
    attackModifiers: [{ kind: 'bonus', value: 1, condition: q([], ['subject.creature.undead']) }],
    repeat: { mode: 'stack', max: 3 }
  }),
  doc('buff', 2, 'Fire Drill Certificate', 'icons/svg/fire.svg', {
    identifier: 'fire-drill-certificate',
    description: '<p>Signed by a man who has never seen a fire. For ten minutes you resist Fire damage, and you recover 1d4 Health at the start of every round, because the certificate says you are calm.</p>',
    durationConfig: { type: 'minutes', value: 10 },
    defenseModifiers: [{ kind: 'resistance', damageType: 'Fire' }],
    healingPerRound: '1d4'
  }),
  doc('debuff', 3, 'Dark Room Rash', 'icons/svg/acid.svg', {
    identifier: 'dark-room-rash',
    severity: 'Minor',
    description: '<p>It only itches when the lights go out, and the lights always go out. In the dark you take 1d4 Acid damage every round. Spend an Action on a Dexterity check against the Stat Difficulty to scratch it off. It also clears when you are Dying, which is its own kind of relief.</p>',
    durationConfig: { type: 'combat', value: 0 },
    damagePerRound: '1d4',
    damageType: 'Acid',
    lightGate: 'dark',
    escape: { mode: 'check', stats: ['dex'], difficulty: 'stat' },
    curedBy: q([], ['condition.dying'])
  }),
  doc('debuff', 4, 'Wet Paint', 'icons/svg/waterfall.svg', {
    identifier: 'wet-paint',
    severity: 'Major',
    description: '<p>The sign was there. It was facing the wall. You take -1 to Evade checks and you are Weak to Fire, because the paint is mostly solvent. Put on again, it is no longer paint: it becomes Dark Room Rash.</p>',
    durationConfig: { type: 'combat', value: 0 },
    defenseModifiers: [{ kind: 'evade', value: -1 }, { kind: 'vulnerability', damageType: 'Fire' }],
    repeat: { mode: 'promote', into: 'dark-room-rash' }
  }),
  doc('loot', 5, 'Bottled Applause', 'icons/consumables/potions/bottle-round-corked-blue.webp', {
    identifier: 'bottled-applause',
    description: '<p>Open it and a studio audience gets to its feet. You recover two Health Bar slots. The bottle does not clap along; the clapping is entirely inside.</p>',
    lootType: 'potion',
    quantity: 1,
    executionMode: 'all',
    outcomes: [{ name: '', type: 'heal', targetType: 'self', healBars: 2 }]
  }),
  doc('loot', 6, 'Mystery Seltzer', 'icons/consumables/potions/bottle-corked-green.webp', {
    identifier: 'mystery-seltzer',
    description: '<p>Fizzy, unlabelled and free. One of three things happens when you drink it, chosen at random: half the time it heals you a Health Bar slot, three times in ten it leaves you with a Dark Room Rash, and one time in five it puts 10 Mana back.</p>',
    lootType: 'consumable',
    quantity: 1,
    executionMode: 'random',
    outcomes: [
      { name: '', weight: 50, type: 'heal', targetType: 'self', healBars: 1 },
      { name: '', weight: 30, type: 'debuff', targetType: 'self', debuffIdentifier: 'dark-room-rash' },
      { name: '', weight: 20, type: 'restore_resource', targetType: 'self', resource: 'mana', amount: 10 }
    ]
  }),
  doc('loot', 7, 'Blade Polish', 'icons/consumables/potions/bottle-corked-red.webp', {
    identifier: 'blade-polish',
    description: '<p>Buffed to a shine that photographs beautifully and blinds whoever it is pointed at. Use it on a weapon and the weapon is coated: a hit lands the Blinded debuff on its target.</p>',
    lootType: 'consumable',
    quantity: 1,
    executionMode: 'all',
    outcomes: [{ name: '', type: 'coat_weapon', targetType: 'self', debuffIdentifier: 'blinded', bonusLevel: 1 }]
  }),
  doc('loot', 8, 'Green Room Gift Bag', 'icons/containers/bags/pack-leather-white-tan.webp', {
    identifier: 'green-room-gift-bag',
    description: '<p>Left in the green room for whoever gets there first. It holds a handful of gold, a magic item of the sponsors\' choosing and one thing of your own pick, and it stays shut until the GM says the contents are ready.</p>',
    lootType: 'box',
    quantity: 1,
    box: {
      tier: 'bronze',
      contents: [
        { kind: 'gold', formula: '2d6' },
        { kind: 'magicItem', tier: 'bronze' },
        { kind: 'choice', itemType: 'gear', quantity: 1, query: q(['kind.gear']) }
      ],
      whenEmpty: 'keep'
    }
  }),
  doc('loot', 9, 'Streamer Mine', 'icons/svg/explosion.svg', {
    identifier: 'streamer-mine',
    description: '<p>A pressure plate under a drift of celebratory paper. Stepping on it sets off a burst of burning streamers: one d6 Fire per Floor. Anyone who fails the check to avoid it is Staggered, a Major Fail lands a Minor Injury and a Critical Fail a Major Injury. It rings an alarm, and the Splash reaches 5 feet beyond it for half damage.</p>',
    lootType: 'trap',
    quantity: 1,
    tags: ['trap.kind.crafted', 'trap.concealment.obvious'],
    trap: {
      effects: { dice: '', damageType: 'Fire', onFail: ['staggered'], onMajorFail: ['minor-injury'], onCriticalFail: ['major-injury'], alarm: true },
      splash: 5,
      foundText: 'A drift of paper streamers lies a little too neatly over a plate in the floor.',
      springText: 'The plate clicks and the room is suddenly very festive and very hot.'
    }
  }),
  doc('loot', 10, 'Glitter Bomb', 'icons/svg/light.svg', {
    identifier: 'glitter-bomb',
    description: '<p>A tin with a tiny label and a long grudge. It does one d10 per Floor of Slashing damage, and it only springs for the one creature the placer picked when setting it down. Everyone else walks past. The glitter will be found in the carpet for years.</p>',
    lootType: 'trap',
    quantity: 1,
    tags: ['trap.kind.crafted', 'trap.concealment.hidden'],
    trap: {
      effects: { dice: '', dieFaces: 10, damageType: 'Slashing', onMajorFail: ['minor-injury'], onCriticalFail: ['major-injury'] },
      targeted: true,
      foundText: 'A small tin sits where a tin should not.',
      springText: 'The lid pops and the glitter goes exactly where it was told.'
    }
  }),
  doc('achievement', 11, 'Participation Ribbon', 'icons/svg/up.svg', {
    identifier: 'participation-ribbon',
    tier: 'bronze',
    category: 'Attendance',
    quote: 'You were there. The ribbon is how we can tell.',
    description: '<p>Finish a scene on the same Floor you started it on.</p>',
    reward: 'A Bronze Box.',
    rewardBoxes: [rewardBox('bronze', '')]
  }),
  doc('achievement', 12, 'Showed Up Twice', 'icons/svg/card-hand.svg', {
    identifier: 'showed-up-twice',
    tier: 'gold',
    category: 'Attendance',
    quote: 'Once is a coincidence. Twice is a career.',
    description: '<p>Be present for two separate scenes of the same episode, as the GM judges it.</p>',
    reward: 'A Gold Swag Box, a Gold Catering Box, 5 XP and 2 AI Favor.',
    xp: 5,
    favor: 2,
    rewardBoxes: [rewardBox('gold', 'lootbox.swag'), rewardBox('gold', 'lootbox.catering')]
  })
]);
