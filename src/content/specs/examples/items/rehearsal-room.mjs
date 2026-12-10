/**
 * src/content/specs/examples/items/rehearsal-room.mjs
 * Unreleased set "Rehearsal Room": spells and Skills built with the Workbench's parts, each drawn on its bench as authored, and
 * a stand-in mob (`../mobs/rehearsal-room.mjs`) whose two attacks are the attack bench's "Start from one like it". `exampleId('rr', 'i', 1..10)`.
 *   1 Rehearsed Pyro Cue          a spell: a 15-foot cone of Fire, an Ice bonus row against beasts, Rank 5 more damage, a cooldown of one scene
 *   2 Craft Services Plaster      a spell: a heal over time, a debuff cleansed, Rank 10 a bigger heal
 *   3 Studio Space Heater         an aura spell: periodic Fire damage and a debuff on whoever stands near, for enemies
 *   4 Cancellation Notice         a spell: a Dexterity save with a fail debuff, 60 feet, Armour-Piercing
 *   5 Warm-Up Chant               a spell: a buff granted to the party, 30 feet, a Mana cost
 *   6 Prop Saber Training         a weapon Skill for the longsword: Rank 5 and 15 more damage, Rank 10 a debuff
 *   7 Reading the Teleprompter    a check Skill: an accuracy gem (a check rolls no attack) and a surer hit from Rank 5
 *   8 Dramatic Pause              a technique Skill that applies to the longsword
 *   9 Warmed Up                   the buff Warm-Up Chant grants
 * Every debuff named is one a new world has (Base Set). Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';

const id = (n) => exampleId('rr', 'i', n);

export const SPECS = Object.freeze([
  {
    type: 'spell',
    _id: id(1),
    name: 'Rehearsed Pyro Cue',
    img: 'icons/svg/fire.svg',
    system: {
      identifier: 'rehearsed-pyro-cue',
      stat: 'int',
      rank: 1,
      manaCost: 3,
      range: 'Self',
      checkType: 'attack',
      description: '<p>Run through so often the crew no longer flinches. A 15-foot cone of fire, 1d6 + Int Fire damage to every enemy in it, and 1d4 Ice damage more against a beast, for reasons nobody will explain. From Rank 5 the cone burns for 1d6 more. It can be called once a scene.</p>',
      tags: ['element.fire', 'shape.cone'],
      baseDamage: { dice: '1d6', stat: 'int', damageType: 'Fire' },
      area: { hasArea: true, shape: 'cone', radius: 15, targetFilter: 'enemies' },
      damageModifiers: [{ mode: 'add', dice: '1d4', damageType: 'Ice', condition: { any: ['subject.creature.beast'] } }],
      rankBreaks: { rank5: { rank: 5, damageDice: '1d6' } },
      cooldown: { value: 1, unit: 'scene' }
    }
  },
  {
    type: 'spell',
    _id: id(2),
    name: 'Craft Services Plaster',
    img: 'icons/svg/heal.svg',
    system: {
      identifier: 'craft-services-plaster',
      stat: 'cha',
      rank: 1,
      manaCost: 3,
      range: '30 feet',
      checkType: 'none',
      description: '<p>A strip of tape and a cup of something warm. The ally you name regains 1 Health Bar at the start of each of their turns for 3 rounds, and a Flambe on them goes out. From Rank 10 each pulse is 2 Health Bars.</p>',
      tags: ['school.healing'],
      healing: { hasHealing: true, barsFormula: '1', targetFilter: 'allies', isHoT: true, hotRounds: 3, cleanseDebuffs: ['flambe'] },
      rankBreaks: { rank10: { rank: 10, healing: { barsBonus: 1 } } }
    }
  },
  {
    type: 'spell',
    _id: id(3),
    name: 'Studio Space Heater',
    img: 'icons/svg/aura.svg',
    system: {
      identifier: 'studio-space-heater',
      stat: 'int',
      rank: 1,
      manaCost: 3,
      range: 'Self',
      checkType: 'passive',
      delivery: 'self',
      description: '<p>A heater with a mind of its own sits on your shoulder. Every enemy within 10 feet takes 1d4 Fire damage each round and trips over its own cable (Wobbly Knees). It lasts a minute, and nobody has found the off switch.</p>',
      tags: ['element.fire'],
      aura: { hasAura: true, radius: 10, targetFilter: 'enemies', hasPeriodicDamage: true, periodicDamageFormula: '1d4', periodicDamageType: 'Fire', inflictedDebuffs: ['wobbly-knees'] },
      durationConfig: { type: 'minutes', value: 1 }
    }
  },
  {
    type: 'spell',
    _id: id(4),
    name: 'Cancellation Notice',
    img: 'icons/svg/sound.svg',
    system: {
      identifier: 'cancellation-notice',
      stat: 'cha',
      rank: 1,
      manaCost: 4,
      range: '60 feet',
      rangeFeet: 60,
      checkType: 'none',
      description: '<p>A letter, read aloud, sixty feet away. The target makes a Dexterity check against DC 12 or is Gaffer Taped where they stand. It also deals 1d6 + Cha Psychic damage, and the letter ignores Damage Reduction: nothing about it was ever negotiable.</p>',
      tags: ['school.debuff'],
      baseDamage: { dice: '1d6', stat: 'cha', damageType: 'Psychic' },
      ignoreDR: true,
      contest: { hasContest: true, contestType: 'dc', targetStat: 'dex', customDC: 12, onFailDebuff: 'gaffer-taped' }
    }
  },
  {
    type: 'spell',
    _id: id(5),
    name: 'Warm-Up Chant',
    img: 'icons/svg/sound.svg',
    system: {
      identifier: 'warm-up-chant',
      stat: 'cha',
      rank: 1,
      manaCost: 2,
      range: '30 feet',
      checkType: 'none',
      description: '<p>Three syllables, repeated until the party agrees. Everyone within 30 feet is Warmed Up for the scene.</p>',
      tags: ['school.utility'],
      durationConfig: { type: 'scene', value: 0 },
      appliedBuffs: [{ buff: 'warmed-up', target: 'target.party', range: 30 }]
    }
  },
  {
    type: 'skill',
    _id: id(6),
    name: 'Prop Saber Training',
    img: 'icons/svg/sword.svg',
    system: {
      identifier: 'prop-saber-training',
      stat: 'str',
      rank: 0,
      checkType: 'attack',
      isAttack: true,
      hasDamage: true,
      description: '<p>The saber is foam and the lessons are not. Base Damage: 1d8 + Strength Slashing. At Rank 5 and again at Rank 15 it deals 1d8 more, and at Rank 10 a hit leaves the target Wobbly Knees.</p>',
      tags: ['skillGroup.combat', 'action.attack', 'skillGroup.weapon', 'weapon.longsword', 'weaponClass.melee', 'element.slashing'],
      baseDamage: { dice: '1d8', stat: 'str', damageType: 'Slashing' },
      rankBreaks: {
        rank5: { rank: 5, damageDice: '1d8' },
        rank10: { rank: 10, debuff: 'wobbly-knees' },
        rank15: { rank: 15, damageDice: '1d8' }
      }
    }
  },
  {
    type: 'skill',
    _id: id(7),
    name: 'Reading the Teleprompter',
    img: 'icons/svg/book.svg',
    system: {
      identifier: 'reading-the-teleprompter',
      stat: 'int',
      rank: 1,
      checkType: 'skill',
      description: '<p>You get through the speech without a stumble, as long as the scroll does not stop. It rolls no attack, so its +1 gem is only worth something once the Skill is lent to one; from Rank 5 the gem is +2.</p>',
      tags: ['skillGroup.knowledge'],
      attackModifiers: [{ kind: 'bonus', value: 1 }],
      rankBreaks: { rank5: { rank: 5, toHitBonus: 1 } }
    }
  },
  {
    type: 'skill',
    _id: id(8),
    name: 'Dramatic Pause',
    img: 'icons/svg/clockwork.svg',
    system: {
      identifier: 'dramatic-pause',
      stat: 'cha',
      rank: 0,
      checkType: 'passive',
      isTechnique: true,
      isAttack: false,
      hasDamage: false,
      description: '<p>You hold the blade up and wait for the music. Applies to a longsword attack: it deals +1d4 base damage.</p>',
      tags: ['kind.skill', 'kind.technique', 'action.passive'],
      appliesToQuery: { all: [], any: ['weapon.longsword'], none: [] },
      techniqueConfig: { isDamageEffect: true, damageBonus: '1d4', description: 'Deal +1d4 base damage.' }
    }
  },
  {
    type: 'buff',
    _id: id(9),
    name: 'Warmed Up',
    img: 'icons/svg/aura.svg',
    system: {
      identifier: 'warmed-up',
      description: '<p>Loose shoulders, a clear throat. You get +1 on Checks.</p>',
      checkModifiers: [{ kind: 'bonus', value: 1, label: 'Warmed up' }],
      durationConfig: { type: 'scene', value: 0 }
    }
  }
]);
