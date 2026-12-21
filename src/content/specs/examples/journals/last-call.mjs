/**
 * src/content/specs/examples/journals/last-call.mjs
 * Unreleased set "Last Call", journals: one floor-1 neighborhood `exampleId('lc', 'j', 1)` (a `buildPayload('neighborhood', spec)` input).
 *
 * It lists one local mob kind, a People row, a boss, a found item and a trap (row ids `m1`, `n1`, `b1`, `i1`, `r1`) and one fight
 * scenario of band Strong that uses every way a group can read the difficulty chosen at run time:
 *   a roster group with no band (follows the fight's band), a pinned count (scaled by band ratio), a pinned kind with its own band
 *   (shifted with the fight), a boss row, a People row, an item row and a trap row (entry groups: never scaled), and a pinned
 *   group marked `fixed` ("as written").
 * At a party of 4 the counts are, hand-worked from Table 49 (Weak 2, Moderate 4, Strong 6, Overwhelming 8):
 *   Strong     roster 6, bar-back x4, bar-back (Weak) x2, boss 1, regular 1, wristband, sticky floor, bar-back x1 (fixed)
 *   Moderate   roster 4, bar-back x3 (ceil(4 x 100/150)), bar-back (Weak, held) x2, the rest as written
 *   Overwhelming roster 8, bar-back x6 (ceil(4 x 200/150)), bar-back (Moderate) x4, the rest as written
 * Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';
import { exampleUuid } from '../refs.mjs';

const actor = (n) => exampleUuid('examples-actors', 'Actor', exampleId('lc', 'a', n));
const item = (n) => exampleUuid('examples-items', 'Item', exampleId('lc', 'i', n));

const BAR_BACK = actor(1);
const CLOSING_MANAGER = actor(2);
const REGULAR = actor(3);

export const SPECS = Object.freeze([
  {
    type: 'neighborhood',
    _id: exampleId('lc', 'j', 1),
    key: 'last-call',
    name: 'Last Call',
    floor: 1,
    theme: 'A bar that is always about to close and never does',
    summary: '<p>A corner bar with one door, one office and a closing time that keeps moving. Everyone inside is waiting for the lights to come up. The lights are working as intended.</p>',
    pitch: '<p>A hand-lettered sign over the door says LAST CALL. A second sign under it says it has been last call since the building opened.</p>',
    quarters: [
      { name: 'The Bar', note: '<p>Twelve stools, one occupied, and a rail that is stickier than it should be.</p>' },
      { name: 'The Door', note: '<p>Entrance, exit and complaints desk, in that order of use. The floor beside it has been left unmopped on purpose.</p>' },
      { name: 'The Office', note: '<p>Behind the bar, with a window that looks onto the bar.</p>' },
      { name: 'The Stockroom', note: '<p>Crates, empties and a second set of crates that are also empties.</p>' }
    ],
    scenes: [
      { name: 'The Bar, after hours', note: 'A long room with the door at one end, the office at the other and the bar between them.', quarter: 'q1' }
    ],
    mobs: {
      rows: [
        { uuid: BAR_BACK, approach: 'Will stop and listen if told the delivery is late, and fight on the party\'s side if told the manager is the reason.', sway: { check: 'cha', difficulty: 12 } }
      ]
    },
    npcs: [
      {
        uuid: REGULAR, quarter: 'q1',
        note: '<p>A regular who was here before the bar and will be here after it. Takes no side in any fight and sits through all of them.</p>',
        wants: 'Nobody to take the stool.',
        offers: 'The way to the office, if asked while the manager is not looking.'
      }
    ],
    bosses: [
      {
        uuid: CLOSING_MANAGER, quarter: 'q3',
        note: '<p>The manager locks the door at last call and then calls last call. The key ring has forty keys and none of them is the door\'s.</p>',
        wants: 'Everyone out by closing, which is not a time that has been set.',
        clues: [
          '<p>He cannot leave the office while the stool by the bar is taken.</p>'
        ]
      }
    ],
    items: [
      { uuid: item(1), quarter: 'q1', role: 'found', note: 'Under the third stool. Anyone who looks down will see it.' }
    ],
    traps: [
      { uuid: item(2), quarter: 'q2', note: 'The unmopped patch by the door. The staff walk around it.' }
    ],
    scenarios: [
      {
        name: 'Closing Time',
        text: 'The manager calls last call and the bar-backs carry the call to the party. The regular does not look up. Sized for a Strong fight, because the manager has had a long night and wants it over.',
        quarter: 'q1', scene: 'v1', band: 'strong', boss: true, startCombat: true, side: 'hostile',
        groups: [
          { roster: true, zone: 'bar' },
          { uuid: BAR_BACK, count: '4', zone: 'door' },
          { uuid: BAR_BACK, band: 'weak', zone: 'door' },
          { entry: 'bosses:b1', zone: 'office' },
          { entry: 'npcs:n1', zone: 'bar' },
          { entry: 'items:i1', zone: 'bar' },
          { entry: 'traps:r1', zone: 'door' },
          { uuid: BAR_BACK, count: '1', fixed: true }
        ]
      }
    ]
  }
]);
