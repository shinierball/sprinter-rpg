/**
 * src/content/specs/examples/items/warm-up-act.mjs
 * Unreleased set "Warm-Up Act", items. `exampleId('wu', 'i', 1..6)`:
 *   1 Backstage Smelling Salts  a stack of three consumables, one Health Bar slot each: the item the Contingency names
 *   2 Work the Crowd            a spell that costs only Mana and heals its caster one slot: the spell the Heckler Clause names
 *   3 Contingency               the skill, at Bars 2: once a day it uses the salts by itself
 *   4 Heckler Clause            a second Contingency on the `hit` event, naming Work the Crowd (it must be set up with Mana first)
 *   5 Self Destruct             the skill at Rank 1: whoever uses it is Dead, and everything near them takes Force damage
 *   6 Season Finale             the same skill with the whole scene for its area, so nothing is outside the blast
 * The two skills come from the spec builders the Mob Creator's Generator stage calls (`contingencySkillSpec`,
 * `selfDestructSkillSpec`), so the example holds exactly what the creator writes. Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';
import { contingencySkillSpec, selfDestructSkillSpec } from '../../../../data/builders/contingency-specs.mjs';

const SALTS_IDENTIFIER = 'backstage-smelling-salts';
const CROWD_WORK_IDENTIFIER = 'work-the-crowd';

const contingency = contingencySkillSpec({ event: 'bars', atBars: 2, identifier: SALTS_IDENTIFIER, holds: 1, oncePer: 'day', limit: 1 });
const heckler = contingencySkillSpec({ event: 'hit', identifier: CROWD_WORK_IDENTIFIER, oncePer: 'day', limit: 1, slug: 'heckler-clause' });
const selfDestruct = selfDestructSkillSpec({ rank: 1 });
const finale = selfDestructSkillSpec({ rank: 1, shape: 'scene', name: 'Season Finale' });

export const SPECS = Object.freeze([
  {
    type: 'loot',
    _id: exampleId('wu', 'i', 1),
    name: 'Backstage Smelling Salts',
    img: 'icons/consumables/potions/bottle-corked-red.webp',
    system: {
      identifier: SALTS_IDENTIFIER,
      description: '<p>Kept beside the stage manager\'s clipboard for contestants who faint on cue. One sniff restores one Health Bar slot. The stage manager counts them at the end of every taping and has opinions about the total.</p>',
      lootType: 'consumable',
      quantity: 3,
      executionMode: 'all',
      outcomes: [
        { type: 'heal', name: 'One Sniff', healBars: 1, targetType: 'self', description: 'The room comes back. So does the audience.' }
      ]
    }
  },
  {
    type: 'spell',
    _id: exampleId('wu', 'i', 2),
    name: 'Work the Crowd',
    img: 'icons/svg/regen.svg',
    system: {
      identifier: CROWD_WORK_IDENTIFIER,
      rank: 1,
      duration: 'Instantaneous',
      stat: 'cha',
      manaCost: 2,
      range: 'Self',
      checkType: 'passive',
      healing: { hasHealing: true, barsFormula: '1', targetFilter: 'self' },
      description: '<p>Turn the heckle into a bit. The audience forgets it was ever a heckle. You heal 1 Health Bar slot. It costs Mana and nothing else, so a Contingency that names it is paid for ahead of time, when it is set up.</p>'
    }
  },
  {
    ...contingency,
    _id: exampleId('wu', 'i', 3),
    system: {
      ...contingency.system,
      description: '<p>A clause in your contract that the network\'s lawyers added and nobody has read. Name one item you carry. When damage leaves you at 2 Health Bars or fewer, you use it by yourself, once a day. While the clause is set, one unit of that item is held back from ordinary use. This one names the Backstage Smelling Salts.</p>'
    }
  },
  {
    ...heckler,
    _id: exampleId('wu', 'i', 4),
    name: 'Heckler Clause',
    system: {
      ...heckler.system,
      description: '<p>Fine print that kicks in the moment the crowd turns on you. Set it up first, and pay the 2 Mana of Work the Crowd then. When another creature hits you in a fight, you cast Work the Crowd for nothing, once a day, and the clause needs setting up again. Until it is set up it does nothing, and Work the Crowd stays castable by hand at its usual cost.</p>'
    }
  },
  {
    ...selfDestruct,
    _id: exampleId('wu', 'i', 5),
    system: {
      ...selfDestruct.system,
      description: '<p>Every set piece has a big red button. This is the big red button. Using it kills you, and everything within 50 feet takes 1d6 Force damage plus 1 at Rank 1, and everything in the 50 feet beyond takes half. The damage grows by a die and 1 with each Rank; the size does not. You do not attend the encore.</p>'
    }
  },
  {
    ...finale,
    _id: exampleId('wu', 'i', 6),
    system: {
      ...finale.system,
      identifier: 'season-finale',
      description: '<p>The last episode of the season, and the budget for it was spent on this. Same big red button, but the blast is the whole scene: no ring, no Splash, and no wall in the way. It deals 1d6 Force damage plus 1 at Rank 1, a die and 1 more with each Rank, as Self Destruct does. The user does not attend the wrap party.</p>'
    }
  }
]);
