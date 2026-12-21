/**
 * src/content/specs/examples/actors/second-season.mjs
 * Release set "Second Season": one crawler on Floor 2 at level 7, written with the keys a printed character sheet needs rather
 * than the Floor 1 start: `level`, `gender`, `aiFavor`, `popularity`, `starterMode: 'none'`, `skills` and `spells` by ref (one skill
 * shown under another name), `gear` (a worn item with a stat grant, a worn item with Damage Reduction, an active buff the sheet's external
 * buff slot names), `hotlist`, `externalBuffs` and `keptIds`. Her skills and spells are bundled public documents named by identifier.
 * `exampleId('ss', 'a', 1)`. Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';

const RETURNING = exampleId('ss', 'a', 1);

/** The embedded ids the spec fixes: the parent id's first ten characters, a kind letter and a counter (16 characters, as the pack gives its own). */
const embedded = (n) => `${RETURNING.slice(0, 10)}e${String(n).padStart(5, '0')}`;
const BLAZER = embedded(1);
const HARD_HAT = embedded(2);
const WARM_UP = embedded(3);
/** The Heal she kept from her first season: `keptIds` gives the builder's Heal this id instead of the one made from her `_id`. */
const KEPT_HEAL = embedded(4);

export const SPECS = Object.freeze([
  {
    type: 'crawler',
    _id: RETURNING,
    name: 'Marguerite Overby',
    crawlerNumber: '#6103',
    species: 'crawler',
    floor: 'Floor 2',
    level: 7,
    gender: 'she/her',
    aiFavor: 3,
    popularity: 12,
    stats: { str: 3, dex: 4, con: 5, int: 6, cha: 2 },
    starterMode: 'none',
    skills: [
      { ref: 'club', rank: 5, stat: 'str', name: 'Rolled-Up Contract' },
      { ref: 'dagger', rank: 3, stat: 'dex' }
    ],
    spells: [
      { ref: 'heal', rank: 2 },
      { ref: 'confusing-fog', rank: 3 }
    ],
    gear: [
      {
        _id: BLAZER,
        type: 'gear',
        name: 'Season Pass Blazer',
        slot: 'torso',
        equipped: true,
        system: { identifier: 'season-pass-blazer', isWeapon: false, grants: [{ kind: 'stat', stat: 'int', value: 2 }] }
      },
      {
        _id: HARD_HAT,
        type: 'gear',
        name: 'Hard Hat With Sponsor Logo',
        slot: 'head',
        equipped: true,
        system: { identifier: 'hard-hat-with-sponsor-logo', isWeapon: false, drBonus: 1 }
      },
      {
        _id: WARM_UP,
        type: 'buff',
        name: 'Studio Warm-Up',
        system: { identifier: 'studio-warm-up', active: true, grants: [{ kind: 'stat', stat: 'str', value: 1 }] }
      }
    ],
    externalBuffs: [WARM_UP],
    hotlist: [KEPT_HEAL, BLAZER],
    keptIds: [{ type: 'spell', identifier: 'heal', _id: KEPT_HEAL }],
    description: 'Renewed for a second season without being asked. Carries the contract in case anyone checks.',
    pastTrauma: 'A pilot that tested well with exactly one viewer.',
    looseEnds: 'A clause on page nine that nobody has found yet.',
    regrets: 'Reading the fine print aloud.'
  }
]);
