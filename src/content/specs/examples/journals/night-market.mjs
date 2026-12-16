/**
 * src/content/specs/examples/journals/night-market.mjs
 * Unreleased set "Night Market", journals: a floor-1 neighborhood `exampleId('nm', 'j', 1)` and a floor-3 Group Quest
 * `exampleId('nm', 'j', 2)`, each a `buildPayload('neighborhood' | 'quest', spec)` input (one JournalEntry holding one `hub` page).
 *
 * The neighborhood has four quarters (core p. 262), two kinds of local mob joined by the `neighborhood.night-market` tag, a boss with
 * three clue notes, the set's stallkeeper with a boon, a found item and a reward item, two tags of its own and a six-row grinding table and, from 10.78e, two fight scenarios.
 * The quest has three stages and no quarters (no official quests before the Third Floor, core p. 20; stages stand where quarters do, p. 262),
 * the same stallkeeper as its giver and a name-only walk-on, one pinned mob kind, the boss, a key item and a reward item.
 * Documents are named by their compendium uuids, built from `exampleId`, so every `_id` stays what the release shipped.
 * Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';
import { exampleUuid, EXAMPLE_LANTERN_LIT_TAG } from '../refs.mjs';
import { NIGHT_MARKET_BOON } from '../items/night-market.mjs';

const actor = (n) => exampleUuid('examples-actors', 'Actor', exampleId('nm', 'a', n));
const item = (n) => exampleUuid('examples-items', 'Item', exampleId('nm', 'i', n));
const table = (n) => exampleUuid('examples-tables', 'RollTable', exampleId('nm', 't', n));

const STALLKEEPER = actor(1);
const QUEUE_JUMPER = actor(2);
const LANTERN_HAWKER = actor(3);
const NIGHT_AUDITOR = actor(4);
const NIGHT_MARKET_GRIND = table(1);

export const SPECS = Object.freeze([
  {
    type: 'neighborhood',
    _id: exampleId('nm', 'j', 1),
    key: 'night-market',
    name: 'The Night Market',
    floor: 1,
    theme: 'Paper lanterns, hot oil and a line that does not end',
    summary: '<p>A covered market that opens when the lights go down and closes when somebody notices. Four quarters, one queue, and a stallkeeper at the head of it who will tell you which stalls to avoid in exchange for something she has already decided.</p>',
    pitch: '<p>You smell noodles before you see the lanterns. A hand-painted sign says the market is open all night. A second sign, lower down, says what that costs.</p>',
    vocabulary: ['faction.night-market-vendors', EXAMPLE_LANTERN_LIT_TAG.id],
    quarters: [
      { name: 'Noodle Row', note: '<p>The first row, and the longest queue. The stallkeeper has the cart at the head of it.</p>' },
      { name: 'Lantern Alley', note: '<p>Roofed with strung paper lanterns; a good place to be seen and a bad place to be followed.</p>' },
      { name: 'The Pawn Arcade', note: '<p>Booths that buy anything and sell it back at the price you were refused.</p>' },
      { name: 'Back Gate Yard', note: '<p>Where the stalls are stored at night, and where the Night Auditor does his counting.</p>' }
    ],
    scenes: [
      { name: 'Lantern Alley, lit', note: 'A roofed alley, lanterns overhead, stalls both sides.', quarter: 'q2' },
      { name: 'Back Gate Yard, after close', note: 'Stacked stall frames and one desk under a bare lamp.', quarter: 'q4' }
    ],
    mobs: {
      rows: [
        { uuid: QUEUE_JUMPER, approach: 'Can be bought off with a noodle voucher, or talked into fighting on the party\'s side if told someone cut the line ahead of it.', sway: { check: 'cha', difficulty: 12 } },
        { uuid: LANTERN_HAWKER, approach: 'Sells to anyone and fights anyone who will not buy. A lit lantern is a bribe; an unlit one is an insult.', sway: { check: 'cha', difficulty: 14 } }
      ]
    },
    npcs: [
      {
        uuid: STALLKEEPER, quarter: 'q1',
        note: '<p>The stallkeeper runs the noodle cart at the head of the queue and knows every stall by its smell.</p>',
        wants: 'Somebody to deal with the Queue Jumpers who are emptying her till one stall at a time.',
        offers: 'A word with the other stalls, and the way to the Night Auditor\'s desk after closing.',
        help: { check: 'cha', difficulty: 12 },
        boon: { buff: NIGHT_MARKET_BOON }
      }
    ],
    bosses: [
      {
        uuid: NIGHT_AUDITOR, quarter: 'q4',
        note: '<p>The Night Auditor counts the market every night from the Back Gate Yard and stops for nothing that is not written down.</p>',
        wants: 'Every stall accounted for, every tenant ledgered, and the party added to both.',
        clues: [
          '<p>He only counts what is written down, so a stall with no sign does not exist to him.</p>',
          '<p>The ledger has a ribbon that marks the page he is on. Without the ribbon he starts again from the front.</p>',
          '<p>The stallkeeper has the last page he has not seen, and she will give it up if she is asked nicely.</p>'
        ]
      }
    ],
    items: [
      { uuid: item(2), quarter: 'q2', role: 'found', note: 'Hung from a hook above the third stall. Free to anyone tall enough.' },
      { uuid: item(3), role: 'reward', note: 'Given by the stallkeeper once the Night Auditor stops counting.' }
    ],
    grind: { table: NIGHT_MARKET_GRIND },
    scenarios: [
      {
        name: 'The Count',
        text: 'The Night Auditor finishes the evening tally and finds the party missing from it. He corrects this at once, with two Queue Jumpers he has hired as witnesses.',
        quarter: 'q4', scene: 'v2', boss: true, startCombat: true, side: 'hostile',
        groups: [
          { uuid: NIGHT_AUDITOR, count: '1', zone: 'gate' },
          { uuid: QUEUE_JUMPER, count: '1d2', zone: 'gate' }
        ]
      },
      {
        name: 'Last Orders',
        text: 'Every stall in the alley runs out of stock at the same moment and the staff turn to face the customers. A draw from the market\'s own mobs, sized to the party.',
        quarter: 'q2', scene: 'v1', side: 'hostile',
        groups: [
          { roster: true, band: 'moderate' }
        ]
      }
    ]
  },
  {
    type: 'quest',
    _id: exampleId('nm', 'j', 2),
    key: 'lost-prop',
    name: 'The Lost Prop',
    floor: 3,
    theme: 'A claim tag, a closed counter and the one person who still has the key',
    summary: '<p>A prop has gone missing between two episodes and the show wants it back before the next one airs. The claim tag is in the Night Market, the counter is in the Back Gate Yard and the Night Auditor is standing in between.</p>',
    pitch: '<p>ATTENTION CONTESTANTS. A prop belonging to this production has been mislaid. Return it before the next episode airs and you will be thanked. Fail to return it and you will be thanked anyway, but later.</p>',
    stages: [
      { name: 'Find the claim tag', note: '<p>It is on a lantern in the market. The stallkeeper knows which.</p>' },
      { name: 'Get the counter open', note: '<p>The ticket taker has the key and wants a ticket she was never issued.</p>' },
      { name: 'Get past the Night Auditor', note: '<p>He is counting at the counter, and nothing leaves until he is done.</p>' }
    ],
    scenes: [
      { name: 'The Closed Counter', note: 'A shuttered window in the Back Gate Yard with a bell nobody rings.', stage: 't3' }
    ],
    mobs: {
      query: { all: [], any: [], none: [] },
      rows: [
        { uuid: QUEUE_JUMPER, approach: 'Shows up wherever there is a line, and the counter has one. Can be sent to the front of it to keep the Auditor busy.', sway: { check: 'cha', difficulty: 12 } }
      ]
    },
    npcs: [
      {
        uuid: STALLKEEPER, stage: 't1',
        note: '<p>She knows which lantern carries the claim tag and will say so once the party has stood in her queue.</p>',
        wants: 'The prop back where it belongs, because the market is blamed whenever something is missing.',
        offers: 'Which lantern carries the claim tag, and a favour with the other stalls while the party looks.',
        help: { check: 'cha', difficulty: 12 },
        boon: { buff: NIGHT_MARKET_BOON }
      },
      {
        name: 'Ticket Taker with No Ticket', stage: 't2',
        note: '<p>She guards the counter key and has never been issued a ticket of her own.</p>',
        wants: 'A ticket. Any ticket. Anything with a number on it will do.',
        offers: 'The key to the counter, once she has been given something to take.'
      }
    ],
    bosses: [
      {
        uuid: NIGHT_AUDITOR, stage: 't3',
        note: '<p>He stands between the party and the counter, mid-count, and will start over if interrupted.</p>',
        wants: 'The prop counted before it is collected, and the party counted after.',
        clues: ['<p>The counter will not open while he is mid-count; interrupt him and he starts over.</p>']
      }
    ],
    items: [
      { uuid: item(4), stage: 't1', role: 'key', note: 'Hangs from one lantern in Lantern Alley.' },
      { uuid: item(5), role: 'reward', note: 'Handed over with the prop, a little late.' }
    ],
    grind: { table: NIGHT_MARKET_GRIND },
    scenarios: [
      {
        name: 'Do Not Interrupt',
        text: 'The Night Auditor will not stop counting for the party, so the party has to stop him. The Queue Jumpers in the line behind the counter are on nobody\'s side and will say so loudly.',
        stage: 't3', scene: 'v1', boss: true, startCombat: true, side: 'hostile',
        groups: [
          { uuid: NIGHT_AUDITOR, count: '1' },
          { uuid: QUEUE_JUMPER, count: '1d4', side: 'neutral' }
        ]
      }
    ],
    quest: {
      scope: 'group',
      goal: 'Bring the claim tag to the closed counter and leave with the prop.',
      reward: 'A Lost Prop Voucher, and the thanks of a production that does not say it twice.'
    }
  }
]);
