/**
 * src/data/workbench/shapes/dummy.mjs
 * The contestant dummy (10.60 section 4.1): a crude wooden mannequin on a plinth, the buff and debuff Workbenches' fallback drawings.
 * Two unregistered shapes from one figure: `DUMMY_PROUD` (the buff kind's, upright, in a sash) and `DUMMY_SLUMPED` (the debuff kind's,
 * the torso tilted, the head dropped, a blank sign on its chest). What the draft changes is `dummyDrawOptions(system)`: stacked
 * copies, extra or missing arms and legs, a bandaged head and a crutch (a Major debuff), a bell on the plinth (a combat-only effect)
 * and a crack across the torso (an effect that ends when slots are lost).
 */
import { UNTIL_COMBAT_ENDS } from '../../../utils/time/timing.mjs';
import { round1, pointText } from '../geometry.mjs';

const HEAD = Object.freeze({ cx: 320, cy: 40, r: 34 });
const TORSO = Object.freeze([[280, 80], [360, 80], [360, 210], [280, 210]]);
/** The hips: the torso, its arms and its head turn about this point when the figure slumps. */
const HIPS = Object.freeze([320, 210]);
const LIMB_WIDTH = 12;
const PLINTH = Object.freeze({ x: 220, y: 300, w: 200, h: 40 });
/** Each limb as `[x1, y1, x2, y2]`: from the shoulder or hip to the hand or foot. */
const LEGS = Object.freeze([[295, 210, 285, 300], [345, 210, 355, 300]]);
const EXTRA_LEGS = Object.freeze([[290, 210, 262, 300], [350, 210, 378, 300]]);
/** The most limbs a draft adds or removes either way (a Stat's own range for `limbModifiers`). */
const LIMB_RANGE = 2;
/** The two faded copies behind a stacking effect: how far each sits from the figure, in drawing units. */
const STACK_OFFSETS = Object.freeze([-18, 18]);
/** How far the slumped figure's torso leans (degrees) and how far its head drops (drawing units; 10.60 section 4.1). */
const SLUMP_TILT_DEGREES = 15;
const SLUMP_HEAD_DROP = 20;

/** The two poses: the arms (left, right, then the extra pair) in the torso's own frame, before it turns. */
const PROUD = Object.freeze({
  tilt: 0, drop: 0,
  arms: [[280, 95, 210, 190], [360, 95, 430, 190]],
  extraArms: [[280, 125, 200, 225], [360, 125, 440, 225]]
});
/**
 * The slumped pose's arms turn only at the shoulder: each hand is a point of the page, so the arm swings out and hangs clear of the
 * leaning torso (a hand turned with the torso would hang over it).
 */
const SLUMPED = Object.freeze({
  tilt: SLUMP_TILT_DEGREES, drop: SLUMP_HEAD_DROP, handsFixed: true,
  arms: [[280, 95, 248, 215], [360, 95, 418, 225]],
  extraArms: [[280, 125, 232, 245], [360, 125, 436, 250]]
});

/** @param {number} tilt degrees @returns {([x, y]: number[]) => number[]} turns a point about the hips (clockwise on the page) */
function turner(tilt) {
  const radians = (tilt * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return ([x, y]) => {
    const dx = x - HIPS[0];
    const dy = y - HIPS[1];
    return [HIPS[0] + dx * cos - dy * sin, HIPS[1] + dx * sin + dy * cos];
  };
}

const shift = ([x, y], dx = 0, dy = 0) => [x + dx, y + dy];

/** The point half way from a hand to its shoulder: the forearm's elbow end. */
const halfway = ([x1, y1], [x2, y2]) => [(x1 + x2) / 2, (y1 + y2) / 2];

/**
 * A closed polygon of points as a path, always wound the way `circlePath` is (anticlockwise on the page), so the figure's
 * overlapping shapes join into one fill and never cut a hole where they cross.
 */
function polygon(points) {
  const twiceArea = points.reduce((sum, [x, y], i) => sum + x * points[(i + 1) % points.length][1] - points[(i + 1) % points.length][0] * y, 0);
  const wound = twiceArea > 0 ? [...points].reverse() : points;
  return `M${wound.map(pointText).join(' L')}Z`;
}

/** A limb as a closed quadrilateral of `LIMB_WIDTH` about the line from (x1, y1) to (x2, y2). */
function limbPath([x1, y1], [x2, y2]) {
  const length = Math.hypot(x2 - x1, y2 - y1) || 1;
  const nx = (-(y2 - y1) / length) * (LIMB_WIDTH / 2);
  const ny = ((x2 - x1) / length) * (LIMB_WIDTH / 2);
  return polygon([[x1 + nx, y1 + ny], [x2 + nx, y2 + ny], [x2 - nx, y2 - ny], [x1 - nx, y1 - ny]]);
}

/** A circle drawn with two arcs (a path, so the tinted striking part is one shape). */
const circlePath = ([cx, cy], r) => `M${round1(cx - r)},${round1(cy)} a${r},${r} 0 1,0 ${r * 2},0 a${r},${r} 0 1,0 ${-r * 2},0Z`;

/** A whole number of limbs, clamped to the range a draft may change. */
const limbCount = (value) => Math.max(-LIMB_RANGE, Math.min(LIMB_RANGE, Math.trunc(Number(value)) || 0));

/**
 * The limbs a draft draws. A positive count adds that many from the extra list; a negative one takes them off from the right.
 * @param {number[][]} base left then right @param {number[][]} extra left then right @param {number} count
 */
function limbsFor(base, extra, count) {
  if (count >= 0) return { base, extra: extra.slice(0, count) };
  return { base: base.slice(0, Math.max(0, base.length + count)), extra: [] };
}

/** @param {object} pose PROUD or SLUMPED @param {{ arms?: number, legs?: number }} options */
function figure(pose, options) {
  const turn = turner(pose.tilt);
  const dropped = (point) => shift(turn(point), 0, pose.drop);
  const head = dropped([HEAD.cx, HEAD.cy]);
  const arms = limbsFor(pose.arms, pose.extraArms, limbCount(options.arms));
  const legs = limbsFor(LEGS, EXTRA_LEGS, limbCount(options.legs));
  const armLines = [...arms.base, ...arms.extra].map(([x1, y1, x2, y2]) => [turn([x1, y1]), pose.handsFixed ? [x2, y2] : turn([x2, y2])]);
  const legLines = [...legs.base, ...legs.extra].map(([x1, y1, x2, y2]) => [[x1, y1], [x2, y2]]);
  const torso = TORSO.map(turn);
  /** The figure's whole outline as one path, moved sideways by `dx` (the stacked copies reuse it). */
  const outline = (dx = 0) => [
    circlePath(shift(head, dx), HEAD.r),
    polygon(torso.map((p) => shift(p, dx))),
    ...armLines.map(([a, b]) => limbPath(shift(a, dx), shift(b, dx))),
    ...legLines.map(([a, b]) => limbPath(shift(a, dx), shift(b, dx)))
  ].join(' ');
  // The left arm is the first, the right the second; a missing one stands at its shoulder.
  const shoulders = [turn(pose.arms[0].slice(0, 2)), turn(pose.arms[1].slice(0, 2))];
  const hands = [limbCount(options.arms) > -2 ? armLines[0][1] : shoulders[0], limbCount(options.arms) > -1 ? armLines[1][1] : shoulders[1]];
  // The right arms are the odd lines (base then extra); the crutch's hand is the last of them, the one that reaches furthest out.
  const rightHands = armLines.filter((_, i) => i % 2 === 1).map(([, hand]) => hand);
  const crutchHand = rightHands.length ? rightHands[rightHands.length - 1] : hands[1];
  const neck = [shift(turn([300, 70]), 0, pose.drop), shift(turn([340, 70]), 0, pose.drop)];
  const top = shift(head, 0, -HEAD.r);
  return { head, torso, turn, outline, shoulders, hands, crutchHand, neck, top };
}

/** The sash across the proud dummy's chest: a band from the left shoulder to the right hip. */
const SASH = 'M280,92 L280,80 L298,80 L360,170 L360,190Z';

/** The bell of a combat-only effect, standing on the plinth's right end. */
const BELL = Object.freeze({
  dome: 'M388,300 C388,280 412,280 412,300Z',
  knob: { cx: 400, cy: 277, r: 4 }
});

/** A bandage round the head: a band across the forehead and a knot. */
function bandage(head) {
  const [x, y] = head;
  return [
    { el: 'path', cls: 'linen', d: polygon([[x - HEAD.r, y - 14], [x + HEAD.r, y - 14], [x + HEAD.r - 2, y - 2], [x - HEAD.r + 2, y - 2]]) },
    { el: 'path', cls: 'linen', d: polygon([[x + HEAD.r - 4, y - 14], [x + HEAD.r + 14, y - 22], [x + HEAD.r + 10, y - 6]]) }
  ];
}

/** The crack across the torso of a fragile effect, a zigzag in the torso's own frame. */
const crack = (turn) => `M${[[282, 118], [306, 134], [296, 156], [330, 170], [318, 192], [358, 204]].map((p) => pointText(turn(p))).join(' L')}`;

/** A blank sign hung from the slumped dummy's neck. */
function sign(turn) {
  const corners = [[296, 128], [344, 128], [344, 168], [296, 168]].map(turn);
  const [leftNeck, rightNeck] = [[304, 84], [336, 84]].map(turn);
  return [
    { el: 'line', cls: 'wrapline', x1: round1(leftNeck[0]), y1: round1(leftNeck[1]), x2: round1(corners[0][0]), y2: round1(corners[0][1]) },
    { el: 'line', cls: 'wrapline', x1: round1(rightNeck[0]), y1: round1(rightNeck[1]), x2: round1(corners[1][0]), y2: round1(corners[1][1]) },
    { el: 'path', cls: 'wood', d: polygon(corners) }
  ];
}

/** A crutch under the slumped dummy's right-most hand: its crossbar sits at the hand's tip, its foot on the plinth. */
function crutch([hx, hy]) {
  return [
    { el: 'line', cls: 'woodline', x1: round1(hx), y1: round1(hy), x2: round1(hx + 8), y2: PLINTH.y, strokeWidth: 7 },
    { el: 'line', cls: 'woodline', x1: round1(hx - 12), y1: round1(hy), x2: round1(hx + 12), y2: round1(hy), strokeWidth: 6 }
  ];
}

/** @param {object} pose @param {{ proud: boolean }} look */
function drawDummy(pose, { proud }, options = {}) {
  const f = figure(pose, options);
  const ghosts = options.stacks ? STACK_OFFSETS.map((dx) => ({ el: 'path', cls: 'ghost', d: f.outline(dx) })) : [];
  const body = [
    ...ghosts,
    { el: 'rect', cls: 'wood', x: PLINTH.x, y: PLINTH.y, width: PLINTH.w, height: PLINTH.h, rx: 4 },
    ...(options.combatOnly
      ? [{ el: 'path', cls: 'goldfill', d: BELL.dome }, { el: 'circle', cls: 'goldfill', cx: BELL.knob.cx, cy: BELL.knob.cy, r: BELL.knob.r }]
      : [])
  ];
  const over = [
    ...(proud ? [{ el: 'path', cls: 'goldfill', d: SASH }] : sign(f.turn)),
    ...(options.major && !proud ? [...bandage(f.head), ...crutch(f.crutchHand)] : []),
    ...(options.fragile ? [{ el: 'path', cls: 'ember-crack', d: crack(f.turn) }] : [])
  ];
  return {
    body,
    // The whole figure is the striking part: a fire effect tints the dummy.
    strike: f.outline(),
    strikeCls: 'wood',
    over,
    // Head, shoulders and arms as one polyline; the drip is another: left forearm, across the chest, right forearm (Question 5025 b).
    edge: [f.hands[0], f.shoulders[0], f.neck[0], f.top, f.neck[1], f.shoulders[1], f.hands[1]].map(([x, y]) => [round1(x), round1(y)]),
    drip: [f.hands[0], halfway(f.hands[0], f.shoulders[0]), halfway(f.hands[1], f.shoulders[1]), f.hands[1]].map(([x, y]) => [round1(x), round1(y)]),
    socket: f.turn([320, 130]).map(round1),
    grip: { ...PLINTH },
    tip: [round1(f.top[0]), round1(f.top[1] - 20)]
  };
}

/**
 * What a draft says that changes the dummy (10.60 section 4.1), read from the draft's `system` and nothing else. A buff has no
 * `severity`, so `major` is false for it.
 * @param {object} system
 * @returns {{ stacks: boolean, arms: number, legs: number, major: boolean, combatOnly: boolean, fragile: boolean }}
 */
export function dummyDrawOptions(system) {
  const duration = system?.durationConfig ?? {};
  return {
    stacks: system?.repeat?.mode === 'stack',
    arms: limbCount(system?.limbModifiers?.arms),
    legs: limbCount(system?.limbModifiers?.legs),
    major: system?.severity === 'Major',
    combatOnly: duration.endsWithCombat === true || duration.type === UNTIL_COMBAT_ENDS,
    fragile: Number(duration.endsOnSlotsLost) > 0
  };
}

export const DUMMY_PROUD = Object.freeze({
  id: 'dummy-proud',
  tags: Object.freeze([]),
  /** @param {object} [options] `dummyDrawOptions` */
  draw: (options = {}) => drawDummy(PROUD, { proud: true }, options)
});

export const DUMMY_SLUMPED = Object.freeze({
  id: 'dummy-slumped',
  tags: Object.freeze([]),
  /** @param {object} [options] `dummyDrawOptions` */
  draw: (options = {}) => drawDummy(SLUMPED, { proud: false }, options)
});
