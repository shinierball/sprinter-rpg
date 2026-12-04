/**
 * The result flag of an obstacle check card, written by the active GM's client once it has settled the card: on the
 * player's own card what the roller may read (lines such as "You notice a pressure plate", and the degree already settled so a
 * reroll applies only what it adds), and on the GM's whispered copy what the GM needs (each obstacle in range with its
 * Difficulty, the degree it needed and the margin, notes, and the buttons). A button is the GM's unless it says `forPlayers`
 * (the avoid button a victim's owners press). A leaf: the card render and the ingest read it.
 * The flag key is spelled only here (rail 12). Everything read back is sanitised, so a hand-edited flag cannot reach HTML.
 */
import { MAX_OBSTACLE_RESULT_TARGETS } from '../../data/rules/obstacle-rules.mjs';
import { readFlag, flagPath, withFlags } from '../flags.mjs';
import { firstScalar, proseText } from '../first-scalar.mjs';

const OBSTACLE_RESULT_FLAG = 'obstacleResult';

const TONES = Object.freeze(['good', 'neutral', 'bad']);
const MAX_LINES = 20;
const MAX_NOTES = 40;
const MAX_BUTTONS = 20;
const MAX_TEXT = 400;
const ID = /^[a-z][a-z0-9_.-]*$/;

const isBag = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
/** Prose (a line, a note, a label, a name): a comma is text here, never a list delimiter. */
const text = (raw, max = MAX_TEXT) => proseText(raw, '').slice(0, max);
/** An id, a uuid or a short value that may arrive as an array or a comma list. */
const idText = (raw, max) => String(firstScalar(raw, '') ?? '').trim().slice(0, max);
const idOrEmpty = (raw) => { const t = idText(raw, 80); return ID.test(t) ? t : ''; };
const whole = (raw) => { const n = Number(firstScalar(raw, null)); return Number.isFinite(n) ? Math.trunc(n) : 0; };
const wholeOrNull = (raw) => {
  const first = firstScalar(raw, null);
  if (first === null || first === '' || typeof first === 'boolean') return null;
  const n = Number(first);
  return Number.isFinite(n) ? Math.trunc(n) : null;
};

/** The fields `difficultyLineText` reads, nothing else. */
function sanitizeDifficultyView(raw) {
  if (!isBag(raw)) return null;
  const mode = idText(raw.mode, 20);
  if (!['typed', 'unopposed', 'stat', 'opposed'].includes(mode)) return null;
  return { mode, value: whole(raw.value), floor: whole(raw.floor), mod: whole(raw.mod), stat: idText(raw.stat, 10), foeName: text(raw.foeName, 80), shift: whole(raw.shift), flat: whole(raw.flat) };
}

function sanitizeTarget(raw) {
  if (!isBag(raw)) return null;
  const uuid = idText(raw.uuid, 200);
  if (!uuid) return null;
  return {
    uuid,
    kind: idOrEmpty(raw.kind),
    name: text(raw.name, 120),
    difficulty: sanitizeDifficultyView(raw.difficulty),
    needed: idOrEmpty(raw.needed),
    margin: wholeOrNull(raw.margin),
    found: raw.found === true,
    penalties: (Array.isArray(raw.penalties) ? raw.penalties : []).map((p) => text(p, 120)).filter(Boolean).slice(0, 8),
    light: text(raw.light, 120)
  };
}

function sanitizeButton(raw) {
  if (!isBag(raw)) return null;
  const kind = idOrEmpty(raw.kind);
  const button = idOrEmpty(raw.button);
  if (!kind || !button) return null;
  const data = {};
  if (isBag(raw.data)) for (const [k, v] of Object.entries(raw.data).slice(0, 8)) if (/^[A-Za-z][A-Za-z0-9]*$/.test(k)) data[k] = idText(v, 200);
  return { kind, button, label: text(raw.label, 80), data, forPlayers: raw.forPlayers === true };
}

/**
 * Sanitise an obstacle result (the player's card's or the GM copy's). Every key is always present.
 * @param {*} raw
 * @returns {{
 *   prior: string, lines: { text: string, tone: string }[], gmCopyId: string,
 *   sourceMessageId: string, kind: string, targets: object[], notes: string[],
 *   buttons: { kind: string, button: string, label: string, data: Record<string, string>, forPlayers: boolean }[]
 * }|null} null when `raw` is not an object
 */
function sanitizeObstacleResult(raw) {
  if (!isBag(raw)) return null;
  return {
    prior: idOrEmpty(raw.prior),
    lines: (Array.isArray(raw.lines) ? raw.lines : [])
      .filter(isBag)
      .map((line) => ({ text: text(line.text), tone: TONES.includes(line.tone) ? line.tone : 'neutral' }))
      .filter((line) => line.text)
      .slice(0, MAX_LINES),
    gmCopyId: idText(raw.gmCopyId, 40),
    sourceMessageId: idText(raw.sourceMessageId, 40),
    kind: idOrEmpty(raw.kind),
    targets: (Array.isArray(raw.targets) ? raw.targets : []).map(sanitizeTarget).filter(Boolean).slice(0, MAX_OBSTACLE_RESULT_TARGETS),
    notes: (Array.isArray(raw.notes) ? raw.notes : []).map((n) => text(n)).filter(Boolean).slice(0, MAX_NOTES),
    buttons: (Array.isArray(raw.buttons) ? raw.buttons : []).map(sanitizeButton).filter(Boolean).slice(0, MAX_BUTTONS)
  };
}

/**
 * The result a card carries, sanitised; null when it has none.
 * @param {object} message a chat message (or plain message data)
 */
export function readObstacleResult(message) {
  return sanitizeObstacleResult(readFlag(message, OBSTACLE_RESULT_FLAG));
}

/**
 * The update data that writes a result on an existing card: `message.update(obstacleResultPatch(result))`.
 * @param {object} result
 */
export function obstacleResultPatch(result) {
  return { [flagPath(OBSTACLE_RESULT_FLAG)]: sanitizeObstacleResult(result) };
}

/**
 * Message creation data with a result on it (the GM's copy is posted with one).
 * @param {object} data
 * @param {object} result
 */
export function withObstacleResult(data, result) {
  return withFlags(data, { [OBSTACLE_RESULT_FLAG]: sanitizeObstacleResult(result) });
}
