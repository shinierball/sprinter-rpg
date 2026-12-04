/**
 * src/content/specs/examples/items/costume-change.mjs
 * Unreleased set "Costume Change": the fields that make a transformation depend on the world. `exampleId('ch', 'i', 1..8)`.
 *   1 Sun Lamp Rash        a debuff that ticks only while its bearer stands in bright light (`lightGate`)
 *   2 Wardrobe Curse       an affliction the Dying Debuff cures (`curedBy`), changing its victim into the Prop Shark
 *   3 Prop Shark           a form race; the tag it carries is what a mob's attack lock reads (`usableWhile`)
 *   4 Rubber Whale         a second form race, bigger
 *   5 Costume Fumble       the -2 Evade for one round that a change into a form lands (`forms[].onEnter`)
 *   6 Shape-Shifter Clause a mob's nature: two forms, each offered at a Health percent (`forms[].atHealth`)
 *   7 Finale Gauntlet      a weapon whose Critical Hit and whose kill both land the Wardrobe Curse (`onHit.crit`, `onHit.lethal`)
 *   8 Finale Brawl         the weapon Skill the gauntlet lists
 * The mob (`../mobs/costume-change.mjs`) names the clause in `nature` and locks its attacks per form; the pet
 * (`../actors/costume-change.mjs`) carries the curse. Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';

const id = (n) => exampleId('ch', 'i', n);
const PERMANENT = Object.freeze({ type: 'permanent', value: 0 });

/** The tag both form races carry; the mob's attacks read it. */
export const FORM_TAG = 'creature.beast';

/** A form race: a point-buy race ticked "Transformation form", with one perk that gives it the form tag. */
const formRace = (n, name, img, size, description, stats) => ({
  type: 'race',
  _id: id(n),
  name,
  img,
  description,
  form: true,
  size,
  stats,
  customBenefits: [{ name: 'Costume Shell', cost: 1, rows: [{ path: 'system.tags', row: FORM_TAG }] }]
});

export const SPECS = Object.freeze([
  {
    type: 'debuff',
    _id: id(1),
    name: 'Sun Lamp Rash',
    img: 'icons/svg/fire.svg',
    system: {
      identifier: 'sun-lamp-rash',
      severity: 'Minor',
      description: '<p>The rash only argues with bright light. Stand under the sun lamp and you lose 1 Health Bar at the end of each combat round; step into the shade and the studio considers the matter closed.</p>',
      damageType: 'Fire',
      damagePerRound: '1 bar',
      lightGate: 'bright',
      durationConfig: PERMANENT
    }
  },
  {
    type: 'debuff',
    _id: id(2),
    name: 'Wardrobe Curse',
    img: 'icons/svg/mystery-man.svg',
    system: {
      identifier: 'wardrobe-curse',
      severity: 'Major',
      description: '<p>The costume fits whenever the GM says so, and it is a shark. It comes off if you are Dying, which the wardrobe department regards as a fair trade.</p>',
      curedBy: { all: [], any: ['condition.dying'], none: [] },
      transform: { forms: [{ race: 'prop-shark' }], effects: [], cue: 'apply', curable: 'always' },
      durationConfig: PERMANENT
    }
  },
  formRace(3, 'Prop Shark', 'icons/svg/pawprint.svg', 'large',
    'Six feet of foam and a fin on a stick. It bites, the producers say, because the script does.', { str: 2, dex: -1 }),
  formRace(4, 'Rubber Whale', 'icons/svg/pawprint.svg', 'huge',
    'Inflated backstage and released on cue. The audience is told it is a whale, and the audience is generous.', { str: 3, dex: -3 }),
  {
    type: 'debuff',
    _id: id(5),
    name: 'Costume Fumble',
    img: 'icons/svg/downgrade.svg',
    system: {
      identifier: 'costume-fumble',
      severity: 'Minor',
      description: '<p>Mid-change, with one arm in each outfit. -2 Evade until the end of the round.</p>',
      defenseModifiers: [{ kind: 'evade', label: 'Costume Fumble', value: -2 }],
      durationConfig: { type: 'rounds', value: 1 }
    }
  },
  {
    type: 'debuff',
    _id: id(6),
    name: 'Shape-Shifter Clause',
    img: 'icons/svg/aura.svg',
    system: {
      identifier: 'shape-shifter-clause',
      severity: 'Major',
      description: '<p>The understudy changes costume when the hit points run low: into the Prop Shark at half Health, the Rubber Whale at a fifth. The GM is asked each time and has the last word. Each change costs a round of Evade.</p>',
      transform: {
        forms: [
          { race: 'prop-shark', label: '', tokenImg: '', atHealth: 50, onEnter: ['costume-fumble'] },
          { race: 'rubber-whale', label: '', tokenImg: '', atHealth: 20, onEnter: ['costume-fumble'] }
        ],
        effects: [],
        cue: 'apply',
        curable: 'always'
      },
      durationConfig: PERMANENT
    }
  },
  {
    type: 'gear',
    _id: id(7),
    name: 'Finale Gauntlet',
    img: 'icons/svg/combat.svg',
    system: {
      identifier: 'finale-gauntlet',
      slot: 'hands',
      isWeapon: true,
      tags: ['weaponGroup.power', 'weapon.warhammer', 'weaponClass.melee'],
      associatedSkills: ['finale-brawl'],
      description: '<p>Sequined, and heavier than it looks. A Critical Hit with it hands the target a Wardrobe Curse, and so does the hit that finishes them; the GM decides whether the target deserved it before clicking Change.</p>',
      onHit: {
        crit: { debuffs: ['wardrobe-curse'] },
        lethal: { debuffs: ['wardrobe-curse'], mode: 'all' }
      }
    }
  },
  {
    type: 'skill',
    _id: id(8),
    name: 'Finale Brawl',
    img: 'icons/svg/sword.svg',
    system: {
      identifier: 'finale-brawl',
      stat: 'str',
      rank: 0,
      description: '<p>Ending a scene by hitting someone, as the script calls for. Power Weapons group. Base Damage: 1d8 + Str Bludgeoning.</p>',
      tags: ['skillGroup.weapon', 'skillGroup.combat', 'action.attack', 'weaponGroup.power', 'weapon.warhammer', 'weaponClass.melee'],
      isAttack: true,
      hasDamage: true,
      baseDamage: { dice: '1d8', stat: 'str', damageType: 'Bludgeoning' }
    }
  }
]);
