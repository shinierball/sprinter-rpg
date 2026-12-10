/**
 * src/data/workbench/shapes/haft.mjs
 * The hafted weapons: one drawing function (a haft ending in a head, centred in the box), nine sets of dimensions and head
 * outlines (warhammer, club, quarterstaff, polearm, lance, javelin, herding weapon, herding tools, improvised). Reach
 * lengthens the haft, a two-handed grip lengthens the haft and the bound grip, a heavier head scales the head.
 * A head is a polygon of points relative to the end of the haft (x forward, y down), so it scales about that point.
 */
import { AXIS_Y, gripWraps, round1, pointText } from '../geometry.mjs';
import { registerWorkbenchShape } from '../registry.mjs';

const BOX_WIDTH = 640;
const GRIP_HEIGHT = 24;
const GRIP_INSET = 6;

/**
 * Per weapon: `one` / `two` the haft with one and two hands, `reachExtra` what reach adds, `thick` the haft's thickness,
 * `grip` / `grip2` the bound length, `heavyScale` the head's scale when heavy, `poly` the head outline, `edge` / `drip` the
 * lines marks run along, `socket` and `tip` the two points, `headCls` the head's material, `extra` optional more primitives.
 */
const WARHAMMER = Object.freeze({
  one: 330, two: 360, reachExtra: 70, thick: 12, grip: 80, grip2: 170, heavyScale: 1.3,
  poly: [[-16, -36], [30, -36], [52, -8], [52, 8], [30, 36], [-16, 36]],
  edge: [[-16, -36], [30, -36], [52, -6]], drip: [[30, 36], [-16, 36]], socket: [6, 0], tip: [80, 0]
});
const CLUB = Object.freeze({
  one: 260, two: 300, reachExtra: 60, thick: 14, grip: 80, grip2: 150, heavyScale: 1.3, headCls: 'wood',
  poly: [[-90, -9], [20, -18], [46, -12], [52, 0], [46, 12], [20, 18], [-90, 9]],
  edge: [[-20, -14], [20, -18], [46, -11]], drip: [[-20, 14], [20, 18], [44, 11]], socket: [-40, 0], tip: [80, 0]
});
const QUARTERSTAFF = Object.freeze({
  one: 400, two: 440, reachExtra: 70, thick: 10, grip: 90, grip2: 180, heavyScale: 1.5,
  poly: [[-6, -9], [20, -9], [26, 0], [20, 9], [-6, 9]],
  edge: [[-6, -9], [20, -9], [25, -2]], drip: [[-6, 9], [20, 9]], socket: [-30, 0], tip: [54, 0]
});
const POLEARM = Object.freeze({
  one: 360, two: 390, reachExtra: 50, thick: 11, grip: 80, grip2: 170, heavyScale: 1.35,
  poly: [[-12, -8], [-12, -56], [18, -70], [40, -52], [40, -6], [96, 0], [40, 6], [40, 16], [-12, 16]],
  edge: [[-12, -56], [18, -70], [40, -52]], drip: [[40, 6], [96, 0]], socket: [-24, 0], tip: [124, 0]
});
const LANCE = Object.freeze({
  one: 340, two: 370, reachExtra: 50, thick: 14, grip: 90, grip2: 180, heavyScale: 1.25,
  poly: [[-6, -14], [40, -14], [112, 0], [40, 14], [-6, 14]],
  edge: [[-6, -14], [40, -14], [108, -1]], drip: [[-6, 14], [40, 14], [108, 1]], socket: [-30, 0], tip: [140, 0],
  extra: ({ hx, at }) => ({
    body: [{ el: 'circle', cls: 'goldfill', cx: round1(hx - 110), cy: AXIS_Y, r: 22 }],
    over: [{ el: 'line', cls: 'fuller', x1: at(2, 0)[0], y1: AXIS_Y, x2: at(88, 0)[0], y2: AXIS_Y }]
  })
});
const JAVELIN = Object.freeze({
  one: 380, two: 410, reachExtra: 60, thick: 7, grip: 70, grip2: 120, heavyScale: 1.35,
  poly: [[-6, -7], [24, -11], [56, 0], [24, 11], [-6, 7]],
  edge: [[-6, -7], [24, -11], [52, -1]], drip: [[-6, 7], [24, 11], [52, 1]], socket: [-20, 0], tip: [84, 0]
});
const HERDING_WEAPON = Object.freeze({
  one: 360, two: 390, reachExtra: 60, thick: 11, grip: 80, grip2: 160, heavyScale: 1.35,
  poly: [[-10, -10], [26, -10], [26, -26], [60, -26], [60, -16], [38, -16], [38, 16], [60, 16], [60, 26], [26, 26], [26, 10], [-10, 10]],
  edge: [[26, -26], [60, -26], [60, -16]], drip: [[26, 26], [60, 26], [60, 16]], socket: [8, 0], tip: [90, 0]
});
const HERDING_TOOLS = Object.freeze({
  one: 360, two: 390, reachExtra: 60, thick: 10, grip: 80, grip2: 160, heavyScale: 1.35,
  poly: [[-6, -5], [22, -8], [40, -28], [36, -54], [14, -64], [-6, -52], [2, -46], [14, -40], [22, -30], [14, -20], [-6, 5]],
  edge: [[22, -8], [40, -28], [36, -54], [14, -64]], drip: [[-6, -52], [2, -46], [14, -40]], socket: [-18, 0], tip: [66, -20]
});
/** The nails driven through the improvised club: each is a line from a point on the head to the point of the nail. */
const NAILS = Object.freeze([[0, -22, 8, -34], [20, -16, 32, -26], [34, 12, 46, 20]]);
const IMPROVISED = Object.freeze({
  one: 240, two: 290, reachExtra: 60, thick: 20, grip: 70, grip2: 140, heavyScale: 1.3, headCls: 'stonefill',
  poly: [[-30, -14], [10, -22], [40, -8], [44, 10], [10, 22], [-30, 14]],
  edge: [[-30, -14], [10, -22], [40, -8]], drip: [[-30, 14], [10, 22], [44, 10]], socket: [-44, 0], tip: [72, 0],
  extra: ({ at }) => ({
    body: [],
    over: NAILS.map(([x1, y1, x2, y2]) => ({ el: 'line', cls: 'wrapline', x1: at(x1, y1)[0], y1: at(x1, y1)[1], x2: at(x2, y2)[0], y2: at(x2, y2)[1] }))
  })
});

function drawHaft(options, d) {
  const haft = (options.twoHanded ? d.two : d.one) + (options.reach ? d.reachExtra : 0);
  const grip = options.twoHanded ? d.grip2 : d.grip;
  const scale = options.heavy ? d.heavyScale : 1;
  const x0 = (BOX_WIDTH - (haft + d.tip[0] * scale)) / 2;
  const hx = x0 + haft;
  const at = (dx, dy) => [round1(hx + dx * scale), round1(AXIS_Y + dy * scale)];
  const top = AXIS_Y - d.thick / 2;
  const extra = d.extra?.({ x0, hx, at }) ?? { body: [], over: [] };
  return {
    body: [
      { el: 'rect', cls: 'wood', x: round1(x0), y: top, width: haft, height: d.thick, rx: 4 },
      ...gripWraps(x0 + GRIP_INSET, x0 + grip, top, top + d.thick),
      ...extra.body
    ],
    strike: `M${d.poly.map((p) => pointText(at(...p))).join(' L')}Z`,
    ...(d.headCls ? { strikeCls: d.headCls } : {}),
    over: extra.over,
    edge: d.edge.map((p) => at(...p)),
    drip: d.drip.map((p) => at(...p)),
    socket: at(...d.socket),
    grip: { x: round1(x0), y: AXIS_Y - GRIP_HEIGHT / 2, w: grip, h: GRIP_HEIGHT },
    tip: at(...d.tip)
  };
}

for (const [id, dims] of [
  ['warhammer', WARHAMMER], ['club', CLUB], ['quarterstaff', QUARTERSTAFF], ['polearm', POLEARM], ['lance', LANCE],
  ['javelin', JAVELIN], ['herding_weapon', HERDING_WEAPON], ['herding_tools', HERDING_TOOLS], ['improvised', IMPROVISED]
]) {
  registerWorkbenchShape({ id, labelKey: `COG.Workbench.Shape.${id}`, createTypes: ['weapon', 'attack'], tags: [`weapon.${id}`], draw: (options = {}) => drawHaft(options, dims) });
}
