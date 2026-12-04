/**
 * Display-only index of the forced moves made from a damage card's Move buttons (the line's "Moved 10 ft" and its Rule Break
 * badge). Nothing reads authority from it: the token's own position is the truth. Entries are written with dotted updates, and
 * only the GM or the card's author can update a message, so a move made with no GM connected by someone else gets no row.
 */
import { flagPath, readFlag } from '../utils/flags.mjs';
import { FORCED_MOVE_KINDS } from '../utils/row-kinds/forced-move.mjs';
import { canModifyMessage } from './damage-applications.mjs';

const FORCED_MOVES_FLAG = 'forcedMoves';
const MAX_REASONS = 3;
const MAX_REASON_TEXT = 120;
const WALLS_TESTED = Object.freeze(['here', 'gm', 'player', 'no']);
const KINDS = Object.values(FORCED_MOVE_KINDS);

/** The key of one line's record: the token's own id and the way it moved. */
export const forcedMoveKey = (tokenUuid, kind) => `${String(tokenUuid ?? '').split('.').pop()}-${kind}`;

/** At most three reasons of at most 120 characters, strings only. */
export function sanitizeReasons(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.filter((r) => typeof r === 'string' && r).slice(0, MAX_REASONS).map((r) => r.slice(0, MAX_REASON_TEXT));
}

/** Sanitised records of a card, by key. */
export function getForcedMoves(message) {
  const raw = readFlag(message, FORCED_MOVES_FLAG);
  if (!raw || typeof raw !== 'object') return {};
  const out = {};
  for (const [key, e] of Object.entries(raw)) {
    if (!e || typeof e !== 'object' || typeof e.tokenUuid !== 'string' || !e.tokenUuid || !KINDS.includes(e.kind)) continue;
    out[key] = {
      tokenUuid: e.tokenUuid,
      targetName: String(e.targetName ?? ''),
      kind: e.kind,
      feet: Math.max(0, Math.floor(Number(e.feet) || 0)),
      ruleBreak: e.ruleBreak === true,
      reasons: sanitizeReasons(e.reasons),
      wallsTested: WALLS_TESTED.includes(e.wallsTested) ? e.wallsTested : 'no',
      userId: typeof e.userId === 'string' ? e.userId : '',
      at: Number(e.at) || 0
    };
  }
  return out;
}

/**
 * Write one move's record. A no-op returning false without a message id or permission.
 * @param {ChatMessage} message the damage card
 * @param {{ tokenUuid: string, targetName?: string, kind: string, feet: number, ruleBreak?: boolean, reasons?: string[], wallsTested?: string, userId?: string }} entry
 * @returns {Promise<boolean>}
 */
export async function recordForcedMove(message, entry) {
  if (!message?.id || !canModifyMessage(message) || !KINDS.includes(entry?.kind) || !entry.tokenUuid) return false;
  try {
    await message.update({
      [flagPath(`${FORCED_MOVES_FLAG}.${forcedMoveKey(entry.tokenUuid, entry.kind)}`)]: {
        tokenUuid: entry.tokenUuid,
        targetName: String(entry.targetName ?? ''),
        kind: entry.kind,
        feet: Math.max(0, Math.floor(Number(entry.feet) || 0)),
        ruleBreak: entry.ruleBreak === true,
        reasons: sanitizeReasons(entry.reasons),
        wallsTested: WALLS_TESTED.includes(entry.wallsTested) ? entry.wallsTested : 'no',
        userId: String(entry.userId ?? ''),
        at: Date.now()
      }
    });
    return true;
  } catch (err) {
    console.error('Sprinter RPG | Could not record the forced move:', err);
    return false;
  }
}
