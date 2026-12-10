/**
 * src/data/workbench/shapes/room.mjs
 * The personal-space room (10.61 section 4.3): a cut-away room with a back wall, a floor and a door at the right. The space upgrade
 * Workbench's fallback drawing (not registered: the space upgrade kind names it as its `fallbackShape`); the outline only, with the
 * final anchors, until the furniture and the wallpaper are drawn. Furniture and comforts stand on the floor's places (`lanes[0]`: rows of places, front to back; `drip` stays the back edge), posters hang along `edge` (the wall's shelf line), the door's plates at `socket`, and the sign above the door
 * (`tip`) and the doormat (`grip`) are unused by parts. `options.tier` draws that many wallpaper stripes (at most `WALLPAPER_STRIPE_MAX`)
 * on the back wall; no option moves an anchor.
 */
const WALL = Object.freeze({ x: 60, y: -10, width: 480, height: 290 });
const FLOOR = 'M40 280 L560 280 L600 330 L0 330 Z';
const DOOR_FRAME = Object.freeze({ x: 540, y: 110, width: 70, height: 170 });

/** One piece of furniture per this many drawing units along the floor line (its 430 units hold eleven pieces), and one poster per this many along the wall's line. */
export const FURNITURE_SPACING = 40;
export const POSTER_SPACING = 40;

/**
 * The floor's furniture places, front row first (so the first piece stands at the front and later ones behind it): each row's
 * columns are `FURNITURE_COLUMN_SPACING` apart (wider than a piece), every second row shifted by half that so a piece never stands
 * behind another, and the rows `FURNITURE_ROW_SPACING` apart (a piece rises about 30 units above its point, so rows two apart do
 * not touch). Eighteen places; past them the framework staggers the last one. Pieces keep their size however many there are.
 */
const FURNITURE_COLUMN_SPACING = 80;
const FURNITURE_ROW_SPACING = 17;
const FURNITURE_FRONT_Y = 322;
const FURNITURE_ROWS = Object.freeze([0, 1, 2].map((row) => FURNITURE_FRONT_Y - row * FURNITURE_ROW_SPACING));
const FURNITURE_FIRST_X = 60;
const FURNITURE_COLUMNS = 6;
const FURNITURE_LANE = Object.freeze(FURNITURE_ROWS.flatMap((y, row) => Array.from({ length: FURNITURE_COLUMNS }, (_, column) => Object.freeze([
  FURNITURE_FIRST_X + (row % 2) * (FURNITURE_COLUMN_SPACING / 2) + column * FURNITURE_COLUMN_SPACING, y
]))));

/** The wallpaper stripes: one per tier up to this many, each this wide, spread evenly across the back wall. */
const WALLPAPER_STRIPE_MAX = 5;
const STRIPE_WIDTH = 14;

/** @param {number} [tier] @returns {Array<object>} the wall's stripes, `min(tier, WALLPAPER_STRIPE_MAX)` of them */
function stripes(tier) {
  const count = Math.min(Math.max(Math.trunc(Number(tier)) || 0, 0), WALLPAPER_STRIPE_MAX);
  return Array.from({ length: count }, (_, i) => ({
    el: 'rect', cls: 'cloth', x: WALL.x + (WALL.width * (i + 1)) / (count + 1) - STRIPE_WIDTH / 2, y: WALL.y, width: STRIPE_WIDTH, height: WALL.height
  }));
}

export const ROOM_SHAPE = Object.freeze({
  id: 'room',
  tags: Object.freeze([]),
  /** @param {{ tier?: number }} [options] the tier reads as wallpaper stripes in the full drawing */
  draw(options = {}) {
    return {
      body: [
        { el: 'rect', cls: 'linen', ...WALL },
        ...stripes(options.tier),
        { el: 'path', cls: 'wood', d: FLOOR },
        { el: 'rect', cls: 'wood', ...DOOR_FRAME }
      ],
      strike: FLOOR,
      strikeCls: 'wood',
      over: [],
      edge: [[90, 70], [500, 70]],
      drip: [[90, 290], [520, 290]],
      lanes: [FURNITURE_LANE],
      socket: [575, 200],
      grip: { x: 250, y: 300, w: 140, h: 24 },
      tip: [575, 90]
    };
  }
});
