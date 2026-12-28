/**
 * src/content/specs/examples/scenes/backlot-tour.mjs
 * Unreleased set "The Backlot Tour", scenes (10.100c): "The Backlot" (64 x 40 squares, nine stations) and the small "Green Room" (16 x 12).
 * `buildPayload('scene', spec, { resolve })` input. Each station has a floor Drawing, a GM-only label, booth walls with doors, and a Note to
 * its guide page. Colours are content, kept in one frozen palette. The obstacle stations (Hazard Corridor, Prop Storage, Dead-Air Booth)
 * carry their traps, caches, locked and hidden doors and the zero zone; the shops, the stage and the Applause Corner carry actors, spawn zones and the engine.
 *
 * Layout (squares, west to east; the Applause Corner sits in the far east so its 20-square blast reach, 50 ft plus 50 ft of Splash, covers the
 * Sound Stage and neither shop nor the parking lot):
 *   north band  y 2..12:  Prop Storage x 11..25 | Dead-Air Booth x 27..35 | Control Room x 53..62
 *   middle band y 14..26: Crawler Entrance x 1..9 | Hazard Corridor x 11..35 (y 17..23) | Sound Stage B x 37..51 | The Applause Engine x 53..62
 *   south band  y 28..38: Gift Shop x 11..25 | Talent Parking x 27..35
 */
import { exampleId } from '../ids.mjs';
import { SOUL_CRYSTAL_REACH_FEET } from '../../../../data/rules/self-destruct-rules.mjs';
import { FEET_PER_SPACE } from '../../../../utils/area/area-geometry.mjs';
import { GUIDE_JOURNAL_ID, guidePageId, HUB_KEY, TAPING_OVERRUNS_ID, SPAWN_ZONE_KEYS } from '../guides/backlot-tour.mjs';

const itemId = (code, n) => exampleId(code, 'i', n);
const actorId = (code, n) => exampleId(code, 'a', n);
/** The actors the stations place: the four entrance crawlers and the Velvet Rope Troll (this set's and others'), the shops, the van and the green-room NPC (their sets own them). */
const ACTOR = Object.freeze({
  crawlers: [1, 2, 3, 4].map((n) => actorId('bt', n)),
  applauseEngine: actorId('wu', 2),
  giftShop: actorId('gs', 1), lateNightCart: actorId('gs', 2), grandPrizeVan: actorId('vh', 1), velvetRopeTroll: actorId('bp', 1), wendellOake: actorId('gr', 1)
});
/** The existing example items the obstacle stations place (their sets own them) and the four of this set. */
const ITEM = Object.freeze({
  streamerCharge: itemId('sd', 1), applauseLight: itemId('sd', 2), trapdoorCue: itemId('sd', 3), rehearsalLoop: itemId('sd', 4),
  propChest: itemId('sd', 5), dressingRoomKey: itemId('sd', 7), streamerMine: itemId('pb', 9), glitterBomb: itemId('pb', 10),
  giftBag: itemId('pb', 8), lostWristband: itemId('lc', 1),
  propCrate: itemId('bt', 1), strongboxKey: itemId('bt', 2), strongbox: itemId('bt', 3), closetStash: itemId('bt', 4)
});

/** The scene colours: the accent red of the label strips (`#c0392b`) and flat neutrals. */
export const BACKLOT_PALETTE = Object.freeze({
  background: '#2b2b2b',
  floor: '#5a4a42',
  floorStroke: '#962d22',
  label: '#c0392b',
  labelText: '#ffffff'
});

export const BACKLOT_SCENE_ID = exampleId('bt', 's', 1);
export const GREEN_ROOM_SCENE_ID = exampleId('bt', 's', 2);

/** A door is two squares wide. */
const DOOR_SPAN = 2;

/**
 * The four walls of a rectangle, as grid-square segments `[x0, y0, x1, y1, door?]`, with a two-square door in each named side.
 * @param {{ x: number, y: number, w: number, h: number }} rect
 * @param {Array<{ side: 'n'|'e'|'s'|'w', at: number, lock?: object, ref?: string }>} doors `at`: the first door square, as a scene coordinate along the side; `lock` locks it
 * @returns {number[][]}
 */
export function boothWalls({ x, y, w, h }, doors) {
  const sides = { n: [x, y, x + w, y], s: [x, y + h, x + w, y + h], w: [x, y, x, y + h], e: [x + w, y, x + w, y + h] };
  const out = [];
  for (const [side, [x0, y0, x1, y1]] of Object.entries(sides)) {
    const door = doors.find((d) => d.side === side);
    if (!door) { out.push([x0, y0, x1, y1]); continue; }
    const a = door.at;
    const b = a + DOOR_SPAN;
    const horizontal = y0 === y1;
    const span = horizontal ? [a, y0, b, y0] : [x0, a, x0, b];
    const gate = door.lock || door.ref ? { c: span, door: true, ...(door.lock ? { lock: door.lock } : {}), ...(door.ref ? { ref: door.ref } : {}) } : [...span, true];
    if (horizontal) out.push([x0, y0, a, y0], gate, [b, y0, x1, y1]);
    else out.push([x0, y0, x0, a], gate, [x0, b, x1, y1]);
  }
  return out;
}

/** One station: the floor, its walls (a door on each of `doors`, plus `extra.walls`), a Note to the guide page, and any `extra` traps, caches and zones. */
function station(id, index, label, floor, doors, page, extra = {}) {
  const { walls = [], ...rest } = extra;
  return { id, index, label, floor, walls: [...boothWalls(floor, doors), ...walls], note: { journal: GUIDE_JOURNAL_ID, page: guidePageId(page) }, ...rest };
}

/** The Hazard Corridor (x 11..34, y 17..22; doors at y 19..20): one of each kind of trap down the middle, the loop's exit by the west door. */
const HAZARD_TRAPS = Object.freeze([
  { item: ITEM.streamerCharge, at: [14, 19] },
  { item: ITEM.applauseLight, at: [17, 20] },
  { item: ITEM.trapdoorCue, at: [20, 19] },
  { item: ITEM.rehearsalLoop, at: [23, 20], teleport: { to: [12, 21] } },
  { item: ITEM.glitterBomb, at: [29, 19], springsOnMobs: true }
]);

/**
 * Prop Storage (x 11..24, y 2..11; the way in is a door locked to the Dressing Room Key). A closet in the north-east corner (x 22..24, y 2..5) has a
 * hidden door in its west wall and a concealed stash. Out in the room: a plain chest, a crate holding the strongbox key, the locked strongbox, a
 * found item on the floor, and a gift bag wired to a mine.
 */
const PROP_STORAGE = Object.freeze({
  walls: [
    [22, 2, 22, 3], { c: [22, 3, 22, 5], door: true, hidden: { concealment: 'trap.concealment.hidden', foundText: 'A costume rack has been dragged across a door and the floor shows it.' }, ref: 'closet-door' },
    [22, 5, 22, 6], [22, 6, 25, 6]
  ],
  traps: [{ item: ITEM.streamerMine, at: [19, 6], ref: 'mine' }],
  caches: [
    { item: ITEM.propChest, at: [22, 9] },
    { item: ITEM.propCrate, at: [16, 3] },
    { item: ITEM.strongbox, at: [13, 3], lock: { keyItem: ITEM.strongboxKey } },
    { item: ITEM.lostWristband, at: [14, 8] },
    { item: ITEM.giftBag, at: [19, 5], trapRef: 'mine' },
    { item: ITEM.closetStash, at: [24, 3], hidden: true }
  ]
});

/** The generator key the engine, its lever and its spawn zone share (the Applause Engine's `system.generator.key`). */
export const APPLAUSE_KEY = 'applause';
/** The Sound Stage's column the engine's blast just reaches on the west (the stage runs x 37..50). */
const BLAST_WEST_COL = 38;
/** The engine's square: its blast reach (the Self Destruct's radius and Splash, the same at every Rank) east of that column, in the corner's middle row, so the shops and the lot lie outside it. */
export const APPLAUSE_ENGINE_AT = Object.freeze([BLAST_WEST_COL + SOUL_CRYSTAL_REACH_FEET / FEET_PER_SPACE, 20]);

/**
 * The Applause Corner (x 53..61, y 14..25; the way in is the west door at y 19..20): the Applause Engine, the Cut to Commercial lever three
 * squares east of it (a `switch` Region carrying the engine's key) and the zone the engine's spawns land in (named by its `produce.zone`).
 */
const APPLAUSE_CORNER = Object.freeze({
  tokens: [{ actor: ACTOR.applauseEngine, at: APPLAUSE_ENGINE_AT, disposition: 'hostile' }],
  zones: [
    { behavior: 'generatorLink', name: 'Cut to Commercial', visibility: 'always', system: { key: APPLAUSE_KEY, role: 'switch' }, rect: { x: APPLAUSE_ENGINE_AT[0] + 3, y: APPLAUSE_ENGINE_AT[1], w: 1, h: 1 } },
    { behavior: 'spawnZone', name: APPLAUSE_KEY, system: { key: APPLAUSE_KEY }, rect: { x: 55, y: 22, w: 4, h: 3 } }
  ]
});

/** The four example crawlers stand in a 2 x 2 block just inside the entrance's east door (x 9, y 19..20), facing east. */
const CRAWLER_SPOTS = Object.freeze([[6, 19], [7, 19], [6, 20], [7, 20]]);

/**
 * The Gift Shop (x 11..24, y 28..37; the way in is the north door): two merchants at their counters, a Velvet Rope Troll standing guard at the
 * queue (Neutral: it keeps order and attacks no one until a fight starts), and the Dressing Room Key lying on the counter, which opens Prop Storage.
 */
const GIFT_SHOP = Object.freeze({
  tokens: [
    { actor: ACTOR.giftShop, at: [14, 32] },
    { actor: ACTOR.lateNightCart, at: [21, 32] },
    { actor: ACTOR.velvetRopeTroll, at: [17, 31], disposition: 'neutral' }
  ],
  caches: [{ item: ITEM.dressingRoomKey, at: [12, 36] }]
});

/**
 * Sound Stage B (x 37..50, y 14..25; doors on the west and east walls at y 19..20): a spawn zone on each side of the stage, named for the keys the
 * hub's scenario places its groups in, and the doorway Region just inside the west door that offers the scenario to the Game Master.
 */
const SOUND_STAGE = Object.freeze({
  zones: [
    { behavior: 'spawnZone', name: 'Stage left', system: { key: SPAWN_ZONE_KEYS.left }, rect: { x: 40, y: 16, w: 4, h: 3 } },
    { behavior: 'spawnZone', name: 'Stage right', system: { key: SPAWN_ZONE_KEYS.right }, rect: { x: 45, y: 21, w: 4, h: 3 } },
    { behavior: 'encounter', name: 'Taping Overruns', system: { hub: `neighborhood.${HUB_KEY}`, scenario: TAPING_OVERRUNS_ID, once: true }, rect: { x: 38, y: 19, w: 1, h: 2 } }
  ]
});

const BACKLOT_STATIONS = Object.freeze([
  station('entrance', 0, 'Crawler Entrance', { x: 1, y: 15, w: 8, h: 10 }, [{ side: 'e', at: 19 }], 'welcome', { tokens: CRAWLER_SPOTS.map((at, i) => ({ actor: ACTOR.crawlers[i], at })) }),
  station('trap-alley', 1, 'Hazard Corridor', { x: 11, y: 17, w: 24, h: 6 }, [{ side: 'w', at: 19 }, { side: 'e', at: 19 }], 'hazard-corridor', { traps: HAZARD_TRAPS }),
  station('prop-storage', 2, 'Prop Storage', { x: 11, y: 2, w: 14, h: 10 }, [{ side: 's', at: 17, lock: { keyItem: ITEM.dressingRoomKey } }], 'prop-storage', PROP_STORAGE),
  station('gift-shop', 3, 'Gift Shop', { x: 11, y: 28, w: 14, h: 10 }, [{ side: 'n', at: 17 }], 'gift-shop', GIFT_SHOP),
  station('parking-lot', 4, 'Talent Parking', { x: 27, y: 28, w: 8, h: 10 }, [{ side: 'n', at: 30 }], 'talent-parking', { tokens: [{ actor: ACTOR.grandPrizeVan, at: [28, 31] }] }),
  station('dead-air-booth', 5, 'Dead-Air Booth', { x: 27, y: 2, w: 8, h: 10 }, [{ side: 's', at: 30 }], 'dead-air-booth', { zones: [{ behavior: 'zeroZone', name: 'Dead Air', rect: { x: 29, y: 4, w: 4, h: 4 } }] }),
  station('sound-stage', 6, 'Sound Stage B', { x: 37, y: 14, w: 14, h: 12 }, [{ side: 'w', at: 19 }, { side: 'e', at: 19 }], 'sound-stage', SOUND_STAGE),
  station('applause-corner', 7, 'The Applause Engine', { x: 53, y: 14, w: 9, h: 12 }, [{ side: 'w', at: 19 }], 'applause-engine', APPLAUSE_CORNER),
  station('control-room', 8, 'Control Room', { x: 53, y: 2, w: 9, h: 10 }, [{ side: 's', at: 56 }], 'control-room')
]);

const GREEN_ROOM_STATIONS = Object.freeze([
  station('green-room', 0, 'Green Room', { x: 1, y: 1, w: 14, h: 10 }, [{ side: 's', at: 7 }], 'green-room', { tokens: [{ actor: ACTOR.wendellOake, at: [7, 4] }] })
]);

export const SPECS = Object.freeze([
  {
    type: 'scene',
    _id: BACKLOT_SCENE_ID,
    name: 'The Backlot',
    size: { across: 64, down: 40 },
    palette: BACKLOT_PALETTE,
    tags: ['neighborhood.backlot'],
    stations: BACKLOT_STATIONS
  },
  {
    type: 'scene',
    _id: GREEN_ROOM_SCENE_ID,
    name: 'The Green Room',
    size: { across: 16, down: 12 },
    palette: BACKLOT_PALETTE,
    tags: ['scene.safe_room'],
    stations: GREEN_ROOM_STATIONS
  }
]);
