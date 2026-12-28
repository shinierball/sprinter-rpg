/**
 * The system flags of the Mob Stream (house rule), read and written only here (rail 12).
 *   `mobStreams` on a Scene: the streams running on it, one record each
 *   `mobStreamCard` on a stream's chat card: which stream the card is about
 */
import { readFlag, withFlags, writeFlag } from '../flags.mjs';
import { firstScalar } from '../first-scalar.mjs';

const MOB_STREAMS_FLAG = 'mobStreams';
const MOB_STREAM_CARD_FLAG = 'mobStreamCard';

const text = (value) => String(firstScalar(value, '') ?? '').trim();
const whole = (value) => Math.max(0, Math.trunc(Number(firstScalar(value, 0))) || 0);

/**
 * @typedef {object} MobStream
 * @property {string} id the stream's key: each token it spawns carries it in its spawn mark
 * @property {string} actorUuid the mob kind
 * @property {string} name the mob's name, for cards
 * @property {string} band a Table 49 band id
 * @property {string} generator the token uuid of a visible generator the stream rides, or ''
 * @property {string} zone a spawn zone's key on the scene, or ''
 * @property {{ x: number, y: number }|null} at where a stream with no zone stands its arrivals
 * @property {boolean} stopWithCombat the stream ends when the scene's combat does
 * @property {number} totalCap the most mobs the stream may ever spawn (0 = unending)
 * @property {number} spawned how many it has spawned so far
 * @property {boolean} ruleBreak the stream was started as a Rule Break
 */

/** One stored record read defensively; null when it names no stream or mob. */
function streamOf(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const id = text(raw.id);
  const actorUuid = text(raw.actorUuid);
  if (!id || !actorUuid) return null;
  const at = raw.at && Number.isFinite(Number(raw.at.x)) && Number.isFinite(Number(raw.at.y)) ? { x: Number(raw.at.x), y: Number(raw.at.y) } : null;
  return {
    id, actorUuid, name: text(raw.name), band: text(raw.band), generator: text(raw.generator), zone: text(raw.zone), at,
    stopWithCombat: raw.stopWithCombat !== false, totalCap: whole(raw.totalCap), spawned: whole(raw.spawned), ruleBreak: raw.ruleBreak === true
  };
}

/** The streams running on a scene. @param {object} scene @returns {MobStream[]} */
export function streamsOf(scene) {
  const raw = readFlag(scene, MOB_STREAMS_FLAG);
  return (Array.isArray(raw) ? raw : []).map(streamOf).filter(Boolean);
}

/** Store the scene's streams (the whole list). @param {object} scene @param {MobStream[]} streams */
export function saveStreams(scene, streams) {
  return writeFlag(scene, MOB_STREAMS_FLAG, streams.map(streamOf).filter(Boolean));
}

/** Chat message data stamped with the stream its card is about. A copy. */
export function withStreamCard(data, { stream, scene, ruleBreak }) {
  return withFlags(data, { [MOB_STREAM_CARD_FLAG]: { stream: text(stream), scene: text(scene), ruleBreak: ruleBreak === true } });
}
