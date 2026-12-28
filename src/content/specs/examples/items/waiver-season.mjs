/**
 * src/content/specs/examples/items/waiver-season.mjs
 * Unreleased set "Waiver Season", the race: a contestant who has signed every waiver the show prints. `exampleId('ws', 'i', 1)`.
 * It carries three tags as the Mechanics rows of one custom perk, authored in the Race Creator's rows editor:
 *   `rule.no-evade-fail-extras`   a failed Evade adds no Floor bonus and no doubling to the damage it takes
 *   `perk.no_drowning_starving`   a label: water over its head and an empty stomach never harm it (the GM adjudicates)
 *   `perk.fresh_poison_extra`     a label: the first round a Poison effect resolves against it, extra damage equal to the Floor Number
 * The mob (`../mobs/waiver-season.mjs`) carries `creature.swarm`. Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';

/** A perk row: `path` is a `system.*` field of the race, `value` the row for it. */
const row = (path, value) => ({ path: `system.${path}`, row: value });

export const SPECS = Object.freeze([
  {
    type: 'race',
    _id: exampleId('ws', 'i', 1),
    name: 'Release-Form Veteran',
    img: 'icons/svg/aura.svg',
    description: 'Signed every waiver the show has ever printed, including the ones in the margins. A failed Evade costs it no extra damage, it cannot drown or starve, and it takes extra damage equal to the Floor Number the first round a Poison effect resolves against it.',
    size: 'medium',
    stats: {},
    customBenefits: [
      {
        name: 'Signed Away',
        cost: 2,
        rows: [
          row('tags', 'rule.no-evade-fail-extras'),
          row('tags', 'perk.no_drowning_starving'),
          row('tags', 'perk.fresh_poison_extra')
        ]
      }
    ]
  }
]);
