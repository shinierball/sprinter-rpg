/**
 * The wall flag `hidden`: what makes a secret door findable (core book pp. 191, 269). Core's secret door type is the hidden
 * door; this flag says how well it is hidden, who built it (Escape Plan reads that), what the finder reads and which Perception
 * penalties the GM set. The flag key is spelled only here (rail 12). Everything read back is sanitised.
 */
import { readFlag, flagPath, withFlags } from '../flags.mjs';
import { firstScalar } from '../first-scalar.mjs';
import { TRAP_TAGS } from '../../data/tag-vocabulary.mjs';

const HIDDEN_FLAG = 'hiddenDoor';

/** The concealment a new hidden door has: the registry's default, `off` (a Standard Success finds it). */
const DEFAULT_CONCEALMENT = `${TRAP_TAGS.concealmentPrefix}off`;

const isBag = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const text = (raw, max = 400) => String(firstScalar(raw, '') ?? '').trim().slice(0, max);
const wholeOrNull = (raw) => {
  const first = firstScalar(raw, null);
  if (first === null || first === '' || typeof first === 'boolean') return null;
  const n = Number(first);
  return Number.isFinite(n) ? Math.trunc(n) : null;
};
const whole = (raw) => wholeOrNull(raw) ?? 0;

/** Core's wall door types, read at call time so a Node run without Foundry's constants still answers. */
const DOOR_TYPES = () => ({ none: globalThis.CONST?.WALL_DOOR_TYPES?.NONE ?? 0, door: globalThis.CONST?.WALL_DOOR_TYPES?.DOOR ?? 1, secret: globalThis.CONST?.WALL_DOOR_TYPES?.SECRET ?? 2 });

/**
 * Sanitise a hidden-door flag. Every key is always present.
 * @param {*} raw
 * @returns {{
 *   concealment: string, dc: number|null, maker: { name: string, intMod: number|null }, craftRank: number|null, natural: boolean,
 *   foundText: string, obviousBonus: number, notice: { light: number, clutter: number, window: number, range: number }
 * }}
 */
function sanitizeHidden(raw) {
  const bag = isBag(raw) ? raw : {};
  const maker = isBag(bag.maker) ? bag.maker : {};
  const notice = isBag(bag.notice) ? bag.notice : {};
  const concealment = text(bag.concealment, 80);
  const craftRank = wholeOrNull(bag.craftRank);
  return {
    concealment: concealment || DEFAULT_CONCEALMENT,
    dc: wholeOrNull(bag.dc),
    maker: { name: text(maker.name, 120), intMod: wholeOrNull(maker.intMod) },
    craftRank: craftRank === null ? null : Math.max(0, craftRank),
    natural: bag.natural === true,
    foundText: text(bag.foundText),
    obviousBonus: whole(bag.obviousBonus),
    notice: { light: whole(notice.light), clutter: whole(notice.clutter), window: whole(notice.window), range: whole(notice.range) }
  };
}

/**
 * The hidden-door flag of a wall, sanitised (the defaults when it has none).
 * @param {object} wallDoc a WallDocument
 */
export function hiddenOf(wallDoc) {
  return sanitizeHidden(readFlag(wallDoc, HIDDEN_FLAG));
}

/** Plain wall data with the hidden flag written in (a build step's wall, not a live update): a copy of `data`. @param {object} data @param {object} hidden */
export const withWallHidden = (data, hidden) => withFlags(data, { [HIDDEN_FLAG]: sanitizeHidden(hidden) });

/**
 * The update data that writes a wall's hidden flag: `wall.update(hiddenPatch(hidden), { render: false })`.
 * @param {object} hidden
 */
export function hiddenPatch(hidden) {
  return { [flagPath(HIDDEN_FLAG)]: sanitizeHidden(hidden) };
}

/** Whether the GM has configured a wall as a hidden door (it carries the hidden flag, whether the door is found yet or not). */
export const hasHiddenFlag = (wallDoc) => isBag(readFlag(wallDoc, HIDDEN_FLAG));

/** Whether a wall is a secret door: core's hidden door type. */
export const isSecretDoor = (wallDoc) => Number(wallDoc?.door) === DOOR_TYPES().secret;

/** The update data that turns a wall into an ordinary door (a found secret door; the hidden flag is kept). */
export const revealedDoorUpdate = () => ({ door: DOOR_TYPES().door });
