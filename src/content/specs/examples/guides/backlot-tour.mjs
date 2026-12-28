/**
 * src/content/specs/examples/guides/backlot-tour.mjs
 * Unreleased set "The Backlot Tour", the guide (10.100c, the `guides` kind: journals that ship only inside an Adventure): one page per station of the Backlot and one for the Green Room, the
 * pages the scenes' Notes link. It ships only inside the "Example Backlot" Adventure (its links exist only there), so it is a
 * `guides` kind, not an `examples-journals` document. Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';
import { exampleUuid } from '../refs.mjs';

/** The guide's `_id`. */
export const GUIDE_JOURNAL_ID = exampleId('bt', 'j', 1);

/** The "The Backlot" hub's `_id` and its key (its membership tag is `neighborhood.backlot`, the tag of the Backlot scene). */
export const HUB_JOURNAL_ID = exampleId('bt', 'j', 2);
export const HUB_KEY = 'backlot';
/** The hub page's `_id`: the hub's first ten characters, `p`, a five-digit counter (the id the pack build would give its first page). */
export const HUB_PAGE_ID = `${HUB_JOURNAL_ID.slice(0, 10)}p00001`;
/** The one scenario's row id, and the two spawn zone keys the Sound Stage's Regions and the scenario's groups share. */
export const TAPING_OVERRUNS_ID = 's1';
export const SPAWN_ZONE_KEYS = Object.freeze({ left: 'stage-left', right: 'stage-right' });

/** Page keys in reading order. A page's `_id` is `guidePageId(key)`; the scenes' Notes link it by that id. */
export const GUIDE_PAGE_KEYS = Object.freeze([
  'welcome', 'hazard-corridor', 'prop-storage', 'gift-shop', 'talent-parking',
  'dead-air-booth', 'sound-stage', 'applause-engine', 'control-room', 'green-room'
]);

/**
 * @param {string} key one of `GUIDE_PAGE_KEYS`
 * @returns {string} the page's `_id`: the guide's first ten characters, `p`, a five-digit counter (the id the pack build would give it)
 */
export function guidePageId(key) {
  const n = GUIDE_PAGE_KEYS.indexOf(key);
  if (n < 0) throw new Error(`guidePageId: unknown page "${key}"`);
  return `${GUIDE_JOURNAL_ID.slice(0, 10)}p${String(n + 1).padStart(5, '0')}`;
}

const PAGES = Object.freeze({
  welcome: ['Welcome to the Backlot', `<p>Welcome to the Backlot. Please keep your hands inside the production at all times.</p>
<p>This is a lot of nine stations and one door that leads to a tenth. Each station shows one thing the system can do, and each has a Note on the map that opens its page here. The labels on the map and these pages are for the Game Master. Players see the floors and the walls, which is all the production wants them to see.</p>
<p>Four example crawlers stand at the Crawler Entrance: a Boom Pole, a Prop Letter Opener, a bow and a spell, one for each way to fight. Every player owns all four, so anyone can pick one up and walk it at once. In a campaign world that means players see four extra crawlers they can move, and whose vision they share; take one back from Foundry's ownership dialog on the actor. Everything else is play-ready: traps are armed, caches are shut and the hidden door is hidden. You learn each feature by watching it work.</p>`],
  'hazard-corridor': ['Hazard Corridor', `<p>Hazard Corridor. Every hazard here has been inspected. None of them passed.</p>
<p>A long hall between the Crawler Entrance and Sound Stage B. Traps are one-square Regions only the Game Master can see, and a crawler who steps on one sets it off. Open the Obstacles window to list, arm, disarm and move them.</p>`],
  'prop-storage': ['Prop Storage', `<p>Prop Storage. Everything here was signed out by someone who no longer works here.</p>
<p>Chests, a locked door and a closet behind a hidden one. Caches are Regions that hold prizes; some are concealed, one is locked and one is wired to a trap. Press the Search button to look for what is hidden.</p>`],
  'gift-shop': ['Gift Shop', `<p>Gift Shop. The line moves at the speed of the line.</p>
<p>Two merchants, a queue and a guard who has been asked to keep it orderly. Open the Trade window beside a merchant to buy and sell. The guard is a Velvet Rope Troll, a mob standing Neutral: it keeps the line and attacks no one until a fight starts. The Dressing Room Key lies on the counter by the south-west corner; it opens the door of Prop Storage.</p>`],
  'talent-parking': ['Talent Parking', `<p>Talent Parking. Spaces are reserved for talent. You are not talent.</p>
<p>One vehicle, parked. Crawlers board a vehicle the way they take a mount; its sheet says how many fit, how fast it goes and what it carries.</p>`],
  'dead-air-booth': ['Dead-Air Booth', `<p>Dead-Air Booth. Nothing is broadcast from here. Nothing is meant to be.</p>
<p>A Zero Zone. A crawler inside has every enhancement offline until they step back out.</p>`],
  'sound-stage': ['Sound Stage B', `<p>Sound Stage B. Live studio audience. The audience is not optional.</p>
<p>A wide stage with a spawn zone on each side (stage left and stage right) and a doorway just inside the west door that offers to run a fight. Walk a crawler in, and the Game Master is whispered a card for the scenario Taping Overruns on the hub page The Backlot; Run places the groups in the two zones, the boss, a trap and an item exactly as written. The doorway fires once. A second run skips the trap it already placed.</p>`],
  'applause-engine': ['The Applause Engine', `<p>The Applause Engine. It runs on applause and has never once stopped.</p>
<p>A machine that makes more of the audience, one Foam Audience Member at a time, from the second round of a fight on and whenever two creatures die. They arrive in a zone south of the engine. It can be shut off two ways: two successful skill checks on it, or the lever three squares east of it, Cut to Commercial, thrown from the Search window by a crawler standing close enough.</p>
<p>It is built to blow up when destroyed: a Self Destruct skill, 50 feet and a further 50 feet of Splash, with the Floor's damage, and a Contingency that sets it off. That is 100 feet, 20 squares. The room is in the far east so that the blast reaches all of Sound Stage B, through its open east doors, and cannot reach the shops or the parking lot. The first 50 feet, the core, only gets as far as the east end of the stage. Do not stand in the corner to find out.</p>`],
  'control-room': ['Control Room', `<p>Control Room. Everything is monitored. Nothing is monitored well.</p>
<p>Most of what the system does is not a thing you can place on a map, so it has no station. The Mercenary Guild is hired from its own window. Personal spaces, their storefronts, stashes and crafting open from the space's sheet. Pets belong to a crawler. A held loot box is opened from its crawler (try the Green Room). Light sources are lit by igniting a carried item, and spell areas, zones and auras are made by using an item. Attack situations are marked from their own window, because a mark lapses when it is used. The Floor clock, the crawler count and harsh conditions are settings and HUDs for the whole world. This room is where you are told that.</p>`],
  'green-room': ['Green Room', `<p>Green Room. Please wait here. You will be called.</p>
<p>A safe room: the scene carries the safe-room tag. Loot boxes open here without asking anyone's permission. Give a crawler a box and open it in this room to see it. Wendell Oake, who has learned every part in the building, will talk to anyone who will listen.</p>`]
});

const HUB_ACTOR = (code, n) => exampleUuid('examples-actors', 'Actor', exampleId(code, 'a', n));
const HUB_ITEM = (code, n) => exampleUuid('examples-items', 'Item', exampleId(code, 'i', n));

/**
 * "The Backlot", the floor-1 hub (a `buildPayload('neighborhood', spec)` input) the Sound Stage's encounter Region names. One local roster of two
 * kinds, the Wendell Oake of the Green Room, the Closing Manager as the boss, one found item and one trap (an Applause Light), and one scenario,
 * Taping Overruns, whose groups stand in the stage's two spawn zones. The scene row names the Backlot by its `Scene.<id>` uuid, which resolves
 * once the Adventure is imported with its ids. Row ids `q1`, `v1`, `m1`, `m2`, `n1`, `b1`, `i1`, `r1`, `s1`.
 */
const HUB = Object.freeze({
  type: 'neighborhood',
  _id: HUB_JOURNAL_ID,
  hubPageId: HUB_PAGE_ID,
  key: HUB_KEY,
  name: 'The Backlot',
  floor: 1,
  theme: 'A studio lot where the show is always taping and never finishes',
  summary: '<p>Nine stations behind one gate. Everything is on a schedule, and the schedule is not shared with the people on the lot.</p>',
  pitch: '<p>A sign at the gate says TAPING IN PROGRESS. A second sign under it says it has been taping in progress for some time.</p>',
  quarters: [
    { name: 'Sound Stage B', note: '<p>Live studio audience. The audience is not optional.</p>' },
    { name: 'The Green Room', note: '<p>A room to wait in, and a man who will wait with you.</p>' }
  ],
  scenes: [
    { id: 'v1', name: 'The Backlot', uuid: `Scene.${exampleId('bt', 's', 1)}`, note: 'The whole lot, west to east: the entrance, the hazards, the shops, the stage and the engine.', quarter: 'q1' }
  ],
  mobs: {
    rows: [
      { id: 'm1', uuid: HUB_ACTOR('bt', 5), approach: 'Will stop and check a name against the list, and will keep checking it for as long as the party lets them.', sway: { check: 'cha', difficulty: 12 } },
      { id: 'm2', uuid: HUB_ACTOR('bt', 6), approach: 'Holds up whichever card the party asks for, as long as it is the wrong one.', sway: { check: 'int', difficulty: 12 } }
    ]
  },
  npcs: [
    {
      id: 'n1', uuid: HUB_ACTOR('gr', 1), quarter: 'q2',
      note: '<p>Has learned every part in the building and plays all of them in the wings, under his breath.</p>',
      wants: 'Someone to run lines with.',
      offers: 'A rehearsal of whatever the party is about to walk into.'
    }
  ],
  bosses: [
    {
      id: 'b1', uuid: HUB_ACTOR('lc', 2), quarter: 'q1',
      note: '<p>Calls a wrap at the end of every take and then calls another take.</p>',
      wants: 'The scene finished, by any means that does not require a second camera.',
      clues: ['<p>He leaves the stage only when the applause light is dark.</p>']
    }
  ],
  items: [
    { id: 'i1', uuid: HUB_ITEM('gs', 1), quarter: 'q1', role: 'found', note: 'Left on the front row. Whoever sits there sees it.' }
  ],
  traps: [
    { id: 'r1', uuid: HUB_ITEM('sd', 2), quarter: 'q1', note: 'The applause light over the stage left steps. It has been lit for some time.' }
  ],
  scenarios: [
    {
      id: TAPING_OVERRUNS_ID,
      name: 'Taping Overruns',
      text: 'The audience is seated, the manager has called another take and the ushers are not letting anyone leave. Sized for a Moderate fight.',
      quarter: 'q1', scene: 'v1', band: 'moderate', boss: true, startCombat: true, side: 'hostile',
      groups: [
        { roster: true, zone: SPAWN_ZONE_KEYS.left },
        { uuid: HUB_ACTOR('bt', 5), count: '2', zone: SPAWN_ZONE_KEYS.right },
        { entry: 'bosses:b1', zone: SPAWN_ZONE_KEYS.right },
        { entry: 'items:i1', zone: SPAWN_ZONE_KEYS.left },
        { entry: 'traps:r1', zone: SPAWN_ZONE_KEYS.left }
      ]
    }
  ]
});

export const SPECS = Object.freeze([
  {
    type: 'journal',
    _id: GUIDE_JOURNAL_ID,
    key: 'backlot-guide',
    name: 'The Backlot Guide',
    pages: GUIDE_PAGE_KEYS.map((key) => ({ _id: guidePageId(key), name: PAGES[key][0], html: PAGES[key][1], level: key === 'welcome' ? 1 : 2 }))
  },
  HUB
]);
