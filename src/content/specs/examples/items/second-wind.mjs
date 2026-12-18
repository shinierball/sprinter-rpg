/**
 * src/content/specs/examples/items/second-wind.mjs
 * Unreleased set "Second Wind": a heal that never ends. `exampleId('sw', 'i', 1..3)`: 1 a buff whose heal fires every third round
 * and every round once its Rank reaches the bearer's Charisma Mod (`healingCadence.every`, `healingCadence.fastAtStat`); 2 a Passive
 * Skill that keeps that buff applied while it is held (`persistentBuffs`), at the Skill's own Rank and with no end; 3 a consumable
 * that lands the same buff at Rank 10 for one minute (a Grant Buff outcome row's `rank` and `duration`); 4 a Minor Injury debuff
 * that buff ends after a set time (`debuffTimers`: a tag query, a time and a From Rank). Original text.
 */
import { exampleId } from '../ids.mjs';

export const SPECS = Object.freeze([
  {
    type: 'buff',
    _id: exampleId('sw', 'i', 1),
    name: 'Ad Break Recovery',
    img: 'icons/svg/regen.svg',
    system: {
      identifier: 'ad-break-recovery',
      description: '<p>The commercial runs long and you sit down for all of it. You heal 1 Health Bar slot every third round. While this buff\'s Rank is at least your Charisma Mod you heal 1 slot every round instead. Out of combat the clock does the counting: every 10 seconds when fast and every 30 when slow. It does not run out. From Rank 3 a Minor Injury you picked up on set clears 2 minutes after it landed, and from Rank 8 it clears after 1 minute. A Long-Term Minor Injury is not a bump and waits for its rest.</p>',
      tags: ['school.utility'],
      healingPerRound: '1 bar',
      healingCadence: { every: 3, fastAtStat: 'cha' },
      durationConfig: { type: 'permanent', value: 0 },
      debuffTimers: [
        { condition: { all: ['injury.minor'], any: [], none: ['injury.long_term'] }, after: { value: 2, unit: 'minutes' }, fromRank: 3 },
        { condition: { all: ['injury.minor'], any: [], none: ['injury.long_term'] }, after: { value: 1, unit: 'minutes' }, fromRank: 8 }
      ]
    }
  },
  {
    type: 'skill',
    _id: exampleId('sw', 'i', 2),
    name: 'Between Takes',
    img: 'icons/svg/sleep.svg',
    system: {
      identifier: 'between-takes',
      description: '<p>You learn to recover while the cameras look somewhere else. As long as you hold this Skill you have Ad Break Recovery at the Skill\'s Rank, with no end. Only the buff\'s healing counts; nothing is rolled and nothing is used.</p>',
      stat: 'cha',
      rank: 1,
      checkType: 'passive',
      tags: ['skillGroup.utility'],
      persistentBuffs: ['ad-break-recovery']
    }
  },
  {
    type: 'gear',
    _id: exampleId('sw', 'i', 3),
    name: 'Sponsor Energy Shot',
    img: 'icons/svg/pill.svg',
    system: {
      identifier: 'sponsor-energy-shot',
      description: '<p>One small bottle with a logo larger than the bottle. Drink it and you have Ad Break Recovery at Rank 10 for one minute, whether or not you know how to rest. Drinking it counts as a testimonial.</p>',
      slot: 'accessory',
      isWeapon: false,
      hasActivatedAbility: true,
      executionMode: 'all',
      tags: ['usage.consumable'],
      outcomes: [
        { type: 'buff', name: 'Sip', targetType: 'self', buffIdentifier: 'ad-break-recovery', rank: 10, duration: { type: 'minutes', value: 1 }, description: 'It tastes like a number.' }
      ]
    }
  },
  {
    type: 'debuff',
    _id: exampleId('sw', 'i', 4),
    name: 'Studio Pratfall',
    img: 'icons/svg/falling.svg',
    system: {
      identifier: 'studio-pratfall',
      severity: 'Minor',
      description: '<p>The banana peel was a prop and the floor was not. A dull bruise and a sore dignity: -1 to all your checks. It heals with a long rest, or sooner for anyone who recovers as fast as they can fall.</p>',
      tags: ['injury.minor'],
      checkModifiers: [{ kind: 'bonus', value: -1, label: 'Studio Pratfall' }],
      durationConfig: { type: 'long_rest', value: 1 }
    }
  }
]);
