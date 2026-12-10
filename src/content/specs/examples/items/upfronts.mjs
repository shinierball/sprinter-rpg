/**
 * src/content/specs/examples/items/upfronts.mjs
 * Unreleased set "Upfronts": the network presents next season's line-up to its sponsors. Two gods, a patron and three upgrades
 * for a personal space, each as its Workbench draws it (the deity, patron and space-upgrade benches list this set first in
 * "Start from one like it"). `exampleId('uf', 'i', 1..6)`.
 *   1 The Focus Group                       a deity: a gift on each tier (two buffs, a debuff), a signature boon and smite, a gold Offering with words, a rival, patronage
 *   2 A Guest Host                          a deity: an Offering of nothing, one tier-1 gift, no rival (the bare altar)
 *   3 The Showrunner's Assistant's Assistant  a patron: two performance Skills, a mentored spell, two access tags, the messenger fairy
 *   4 Greenlit Studio                       a studio for Alchemy tables: crafting time halved, +1 to the crafting check
 *   5 Sponsor Lounge                        a training room with a roll bonus, two rest bonuses and a rest buff
 *   6 Fortified Prop Cage                   Defense, stash capacity and the injury rule
 * Every Skill, spell, buff and god named is in a released set. Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';

const id = (n) => exampleId('uf', 'i', n);
/** A god's gift: a buff or debuff the deity sheet keeps as a copy; `tier` puts it on that worship tier. */
const gift = (type, name, system, tier) => ({ type, name, img: 'icons/svg/aura.svg', system: { identifier: name.toLowerCase().replaceAll(' ', '-'), ...system }, ...(tier ? { tier } : {}) });
const standing = { durationConfig: { type: 'permanent', value: 0 } };

export const SPECS = Object.freeze([
  {
    type: 'deity',
    _id: id(1),
    name: 'The Focus Group',
    img: 'icons/svg/eye.svg',
    system: {
      identifier: 'the-focus-group',
      title: 'Deity of Eleven People in a Room',
      temple: 'The Screening Room, third seat from the left',
      highCleric: 'Whoever has the clicker',
      sponsor: 'A snack company with notes',
      symbol: 'A dial turned all the way to the left',
      description: '<p>The Focus Group has never agreed on anything except that it wanted the other sandwich. Its worshippers are liked by most, trusted by some and re-cut for the rest. It gives to the faithful what the room said it wanted, and it takes away what the room said it did not.</p>',
      tags: ['kind.deity'],
      rivals: ['juno'],
      patronage: true,
      offering: { required: true, text: 'A written response, with comments', gold: 15 },
      signature: { stat: 'cha', skills: ['crowd-warmer'] },
      signatureEffects: [
        gift('buff', 'Tested Well', {
          description: '<p>Seven out of eleven said they would watch it again. +1 Charisma for the day.</p>',
          grants: [{ kind: 'stat', stat: 'cha', value: 1, label: 'Tested Well' }],
          durationConfig: { type: 'hours', value: 30 }
        }),
        gift('debuff', 'Mixed Reactions', {
          description: '<p>The room is split and it is loud about it. -1 to hit.</p>',
          attackModifiers: [{ kind: 'bonus', value: -1, label: 'Mixed reactions' }],
          durationConfig: { type: 'hours', value: 30 }
        })
      ],
      tierEffects: [
        gift('buff', 'Complimentary Snacks', {
          ...standing,
          description: '<p>A tray appears in reach. +1 Constitution.</p>',
          grants: [{ kind: 'stat', stat: 'con', value: 1, label: 'Complimentary Snacks' }]
        }, 1),
        gift('buff', 'Favourable Notes', {
          ...standing,
          description: '<p>The comments came back kind. +1 Charisma.</p>',
          grants: [{ kind: 'stat', stat: 'cha', value: 1, label: 'Favourable Notes' }]
        }, 2),
        gift('debuff', 'Test Audience Fatigue', {
          ...standing,
          description: '<p>You have been asked how you feel one too many times. -1 to hit.</p>',
          attackModifiers: [{ kind: 'bonus', value: -1, label: 'Fatigue' }]
        }, 3)
      ]
    }
  },
  {
    type: 'deity',
    _id: id(2),
    name: 'A Guest Host',
    img: 'icons/svg/mystery-man.svg',
    system: {
      identifier: 'a-guest-host',
      title: 'Deity of One Night Only',
      temple: 'The Podium, stage left',
      highCleric: 'Nobody has been told',
      sponsor: 'Whoever was cheapest',
      symbol: 'A name tag, hand-written',
      description: '<p>A Guest Host is introduced warmly, thanks everyone for having them and is not mentioned again. They ask for nothing. They give one small thing, which is more than was in the budget.</p>',
      tags: ['kind.deity'],
      offering: { required: false },
      signature: { stat: 'cha', skills: [] },
      tierEffects: [
        gift('buff', 'Warm Welcome', {
          ...standing,
          description: '<p>The room is on your side for the first minute. +1 Charisma.</p>',
          grants: [{ kind: 'stat', stat: 'cha', value: 1, label: 'Warm Welcome' }]
        }, 1)
      ]
    }
  },
  {
    type: 'patron',
    _id: id(3),
    name: 'Tobias Ream, the Showrunner\'s Assistant\'s Assistant',
    img: 'icons/svg/book.svg',
    system: {
      identifier: 'tobias-ream',
      title: 'Assistant to the assistant to the showrunner',
      availability: 'Whenever the assistant is in a meeting, which is always.',
      specialty: 'Introductions (getting your name onto a list that is already full)',
      performanceSkills: ['cold-open', 'curtain-call'],
      skills: ['pyrotechnic-cue'],
      venues: 'The corridor outside the writers\' room, the second-best lift, the parking structure.',
      messaging: 'fairy',
      quests: 'Get a note to the showrunner that the showrunner will believe came from the showrunner.',
      favours: 'A name on a list. Not the guest list. A list.',
      rewards: 'A lanyard that opens one more door than yours did.',
      tags: ['access.club.champions', 'access.guild.outreach'],
      description: '<p>Tobias answers every message, forwards it up and does not copy anyone in. He sends a messenger fairy because it is the only thing in the building nobody has asked him to reschedule. He will teach what he is allowed to, and he has once or twice taught what he is not.</p>'
    }
  },
  {
    type: 'space_upgrade',
    _id: id(4),
    name: 'Greenlit Studio',
    img: 'icons/svg/upgrade.svg',
    system: {
      identifier: 'greenlit-studio',
      description: '<p>A back room with a kettle, a whiteboard and a sign saying the project is approved, though nobody will say by whom. Anything made at an Alchemy table takes half the time and gets +1 on the crafting check. It takes no table space, and the space needs Rank 2.</p>',
      tags: ['upgrade.studio'],
      tier: 2,
      cost: 100000,
      purchased: true,
      studio: { enabled: true, tableTypeTag: 'crafting.table.alchemist' },
      craftModifiers: [
        { kind: 'time', label: 'Fast-tracked', multiplier: 0.5 }
      ],
      checkModifiers: [
        { kind: 'bonus', label: 'Approved budget', value: 1 }
      ]
    }
  },
  {
    type: 'space_upgrade',
    _id: id(5),
    name: 'Sponsor Lounge',
    img: 'icons/svg/upgrade.svg',
    system: {
      identifier: 'sponsor-lounge',
      description: '<p>Leather seats, a bowl of mints and a rowing machine nobody admits to using. A long rest here takes 1 hour less and leaves you 1 better Well Rested, everyone who rests wakes up with Express Delivery, and the training room adds +2 to its rolls.</p>',
      tier: 2,
      cost: 150000,
      purchased: true,
      bonuses: { restRecoveryBonus: 1, wellRestedBonus: 1, buffs: ['express-delivery'] },
      training: { enabled: true, rollBonus: 2 }
    }
  },
  {
    type: 'space_upgrade',
    _id: id(6),
    name: 'Fortified Prop Cage',
    img: 'icons/svg/upgrade.svg',
    system: {
      identifier: 'fortified-prop-cage',
      description: '<p>A wire cage with a lock that was meant for something else. +2 Defense, room for 10 more things in the stash, and a rest here mends injuries, because a cage this tidy makes it hard to stay hurt.</p>',
      tier: 1,
      cost: 50000,
      purchased: true,
      bonuses: { defenseBonus: 2, stashCapacityBonus: 10, removesInjuriesOnRest: true }
    }
  }
]);
