/**
 * src/data/workbench/marks.mjs
 * Where each copy of a mark sits and how it is turned: a small deterministic scatter (the same draft always draws the same
 * picture) over the points a slot gave. Numbers only; the template prints them escaped.
 */
import { SYSTEM_PATH } from '../../constants.mjs';
import { round1 } from './geometry.mjs';

/** A repeatable pseudo-random number in [0, 1) for a position (no state, so a re-render does not shuffle the drawing). */
const scatter = (i) => {
  const x = Math.sin((i + 1) * 12.9898) * 43758.5453;
  return x - Math.floor(x);
};

/** How far a shard may tilt either way, in degrees. */
const SHARD_TILT = 25;

/** Marks drawn at one fixed size (they carry meaning in their shape; the rest are scattered at slightly different sizes). */
const FIXED_SIZE_KINDS = Object.freeze(['gem', 'fan', 'blast', 'bar', 'burst', 'tag', 'tagNone', 'medal', 'medalCracked', 'arrowUp', 'arrowDown', 'bulb', 'moon', 'key', 'tally', 'ward', 'wardFull', 'bullseye', 'rivets', 'gift', 'bell', 'hourglass', 'pips', 'balloon', 'sign',
  'stitch', 'lens', 'mirror', 'swirl', 'button', 'sticker', 'star', 'dots', 'shield', 'crate', 'bed', 'bunk', 'dumbbell', 'anvil', 'easel', 'till', 'door', 'poster', 'crown']);

/**
 * @param {Array<[number, number]>} points where the slot puts marks
 * @param {string} kind a mark kind from the elements family (`flame`, `shard`, `drip`, `bolt`, `bubble`, `impact`, `ring`, `rays`, `wisp`, `spike`, `eye`, `slash`, `wave`, `ember`), `motes`, `gem` or a shape mark (`fan`, `blast`, `bar`, `burst`, `tag`, `tagNone`)
 * @returns {Array<{ transform: string, delay: number }>} one per point; `transform` is `translate(x,y) rotate(r) scale(s)` and
 *   `delay` the (negative, seconds) animation offset that keeps neighbouring marks out of step
 */
export function placeMarks(points, kind) {
  return points.map(([x, y], i) => {
    const scale = FIXED_SIZE_KINDS.includes(kind) ? 1 : round1(0.7 + 0.6 * scatter(i));
    const rotate = kind === 'shard' ? round1(scatter(i + 3) * SHARD_TILT * 2 - SHARD_TILT) : 0;
    return { transform: `translate(${round1(x)},${round1(y)}) rotate(${rotate}) scale(${scale})`, delay: round1(scatter(i + 7) * 1.6) };
  });
}

/** Mark kinds that have a drawing of their own, `templates/apps/workbench/marks/<kind>.hbs` (a kind not listed draws `motes`). */
const MARK_KINDS = Object.freeze(['flame', 'shard', 'drip', 'bolt', 'gem', 'bubble', 'impact', 'ring', 'rays', 'wisp', 'spike', 'eye', 'slash', 'wave', 'ember', 'fan', 'blast', 'bar', 'burst', 'tag', 'tagNone',
  'medal', 'medalCracked', 'arrowUp', 'arrowDown', 'heart', 'sparkle', 'bulb', 'moon', 'key', 'tally', 'ward', 'wardFull', 'bullseye', 'feather', 'rivets', 'gift', 'coin', 'bell', 'hourglass', 'pips', 'balloon', 'sign',
  'stitch', 'lens', 'mirror', 'swirl', 'button', 'sticker', 'star', 'dots', 'shield', 'crate', 'bed', 'bunk', 'dumbbell', 'anvil', 'easel', 'till', 'door', 'poster', 'crown']);

/** The shared drawing of a mark whose kind has none of its own. */
const FALLBACK_KIND = 'motes';

const markPath = (kind) => `${SYSTEM_PATH}/templates/apps/workbench/marks/${kind}.hbs`;

/** Every mark partial's template path, for the window's PARTS to preload. */
export const MARK_TEMPLATES = Object.freeze([...MARK_KINDS, FALLBACK_KIND].map(markPath));

/** @param {string} kind a mark kind @returns {string} the template path of the partial that draws one copy of it */
export const markPartial = (kind) => markPath(MARK_KINDS.includes(kind) ? kind : FALLBACK_KIND);
