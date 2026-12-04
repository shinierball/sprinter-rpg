/**
 * src/content/specs/examples/items/crowd-barrier.mjs
 * Unreleased set "Crowd Barrier": a held prop that only a contestant with a line attack may carry, and that widens that line.
 * `exampleId('cb', 'i', 1)` is gear with a `requirements[kind: hasAction]` row (a line that is not a spell) and an
 * `attackModifiers[kind: areaBonus]` row (a 5 foot Splash on each side of the wielder's line attacks, whose victims Evade with
 * Advantage); `exampleId('cb', 'i', 2)` is an attack Skill with a line area that meets the requirement and takes the Splash;
 * `exampleId('cb', 'i', 3)` is a spell with a line area, which does neither. All text is original.
 */
import { exampleId } from '../ids.mjs';

const q = (all = [], any = [], none = []) => ({ all, any, none });
const NON_SPELL_LINE = q(['shape.line'], [], ['kind.spell']);

export const SPECS = Object.freeze([
  {
    type: 'gear',
    _id: exampleId('cb', 'i', 1),
    name: 'Stanchion Shield',
    img: 'icons/svg/shield.svg',
    system: {
      identifier: 'stanchion-shield',
      slot: 'hands',
      isWeapon: false,
      description: '<p>A velvet rope on two brass posts, bolted to a riot shield. Only a contestant who already has a line attack, from a Skill, an attack or a weapon but not a spell, may carry it. While it is equipped, each of that attack\'s sides grows a 5 foot Splash, and a victim standing in the Splash Evades with Advantage.</p>',
      requirements: [{ kind: 'hasAction', query: NON_SPELL_LINE, label: 'Needs a line attack that is not a spell' }],
      attackModifiers: [
        { kind: 'areaBonus', option: 'splash', value: 5, advantage: 'advantage', scope: 'owner', label: 'Queue management', condition: NON_SPELL_LINE }
      ]
    }
  },
  {
    type: 'skill',
    _id: exampleId('cb', 'i', 2),
    name: 'Conga Line Charge',
    img: 'icons/svg/aura.svg',
    system: {
      identifier: 'conga-line-charge',
      stat: 'str',
      rank: 1,
      checkType: 'attack',
      description: '<p>You lead a conga line through the audience at a brisk walk. A line 20 feet long and 5 feet wide, 1d6 Bludgeoning damage to everything in it, enemies only.</p>',
      tags: ['skillGroup.combat', 'element.bludgeoning'],
      area: { hasArea: true, shape: 'line', lineLength: 20, lineWidth: 5, targetFilter: 'enemies' },
      baseDamage: { dice: '1d6', stat: 'str', damageType: 'Bludgeoning' }
    }
  },
  {
    type: 'spell',
    _id: exampleId('cb', 'i', 3),
    name: 'Spotlight Sweep',
    img: 'icons/svg/light.svg',
    system: {
      identifier: 'spotlight-sweep',
      stat: 'int',
      rank: 1,
      manaCost: 2,
      checkType: 'attack',
      description: '<p>A follow spot swings across the stage. A line 30 feet long and 5 feet wide, 1d6 Fire damage, enemies only. It is a spell, so the Stanchion Shield neither asks for it nor widens it.</p>',
      tags: ['element.fire'],
      area: { hasArea: true, shape: 'line', lineLength: 30, lineWidth: 5, targetFilter: 'enemies' },
      baseDamage: { dice: '1d6', stat: 'int', damageType: 'Fire' }
    }
  }
]);
