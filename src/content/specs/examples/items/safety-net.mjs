/**
 * src/content/specs/examples/items/safety-net.mjs
 * Unreleased set "Safety Net": a race whose perk is a use of a Skill it did not teach. `exampleId('sk', 'i', 1)`.
 *   1 Wire Work Veteran a perk row `skill_use`: once per day the crawler's stunt double uses Crowd Warmer at Rank = the current Floor,
 *                    with no Stat Mod. Nothing is embedded; the crawler's own Crowd Warmer (if any) is untouched.
 * Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';

/** A perk row: `path` is a `system.*` field of the race, `value` the row for it (the creator's Mechanics editor). */
const row = (path, value) => ({ path: `system.${path}`, row: value });

export const SPECS = Object.freeze([
  {
    type: 'race',
    _id: exampleId('sk', 'i', 1),
    name: 'Wire Work Veteran',
    img: 'icons/svg/mystery-man.svg',
    description: 'Hired to be hit, and trained for nothing else. +1 Constitution. The double steps in once a day and does the crowd work for you, as well as the building lets it.',
    size: 'medium',
    stats: { con: 1 },
    customBenefits: [
      {
        name: 'Body Double',
        cost: 1,
        rows: [
          row('grants', { kind: 'skill_use', mode: 'fixed', identifier: 'crowd-warmer', rankFrom: 'floor', rank: 1, stat: 'none', cooldown: { value: 1, unit: 'day' }, label: 'The double takes the call' })
        ]
      }
    ]
  }
]);
