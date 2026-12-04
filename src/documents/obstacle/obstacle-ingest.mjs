/**
 * Obstacle checks: a skill, stat or Evade card that carries an `obstacle` reference (a search, an avoid, a pick, a bash, a
 * disarm) is settled by the active GM's client, the way the pet check is. The player's card names no hidden thing and no
 * Difficulty but the plain one it was rolled against; the GM's client reads the documents, works out each result and writes
 * it back, so nothing a player's client holds gives a trap away. Each kind of check registers its own settle in
 * `OBSTACLE_CHECK_KINDS`; with none registered this does nothing.
 *
 * A card's degree can change after it is posted (a Luck reroll, a degree shift, a Help die): the settle runs again on every
 * update with the best degree already settled as `prior`, so a kind applies only what the new degree adds. Anything that
 * hurts is a GM button that reads the card's degree when pressed, never an automatic write.
 */
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { isActiveGM } from '../../utils/gm-relay.mjs';
import { runKeyed } from '../../utils/keyed-queue.mjs';
import { readCheckRecord, effectiveCheck } from '../../utils/roll/check-assists.mjs';
import { COG_ROLL_OUTCOMES, degreeRank } from '../session/roll-outcomes.mjs';
import { OBSTACLE_CHECK_KINDS } from '../../data/rules/obstacle-rules.mjs';
import { readObstacleResult, obstacleResultPatch, withObstacleResult } from '../../utils/obstacle/obstacle-result.mjs';
import { isTrustedAssist } from '../../chat/actions/use-assist.mjs';
import { isMigrationWrite } from '../migrations/world-migration.mjs';
import { gmWhisper } from '../../utils/owner-recipients.mjs';

/** The update option the settle's own write carries, so the update hook does not settle the card again for it. */
const SETTLE_WRITE_OPTION = 'cogObstacleSettle';

const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** The better of two degrees on the ladder; '' when neither is one. */
function bestDegree(a, b) {
  return degreeRank(b) > degreeRank(a) ? b : (degreeRank(a) >= 0 ? a : '');
}

/** The queue a card runs on: its kind's key for the reference, else the obstacle it names, else the token that rolled it. */
function queueKeyOf(kind, ref) {
  return kind.queueKey?.(ref) ?? `obstacle:${ref.targetUuid || ref.tokenUuid}`;
}

/** Post the GM's copy as a whisper to the GMs, or update the one already posted. @returns {Promise<string>} the copy's message id */
async function syncGmCopy(message, ref, gmCopy, existingId) {
  const result = { ...gmCopy, sourceMessageId: message.id, kind: ref.kind };
  const existing = existingId ? globalThis.game?.messages?.get?.(existingId) : null;
  if (existing) {
    if (!sameJson(readObstacleResult(existing), readObstacleResult(withObstacleResult({}, result)))) await existing.update(obstacleResultPatch(result), { [SETTLE_WRITE_OPTION]: true });
    return existing.id;
  }
  const whisper = gmWhisper();
  const posted = await globalThis.ChatMessage.create(withObstacleResult({ content: '', whisper, speaker: message.speaker }, result));
  return posted?.id ?? '';
}

/**
 * Read an obstacle check card and settle what its kind settles. The degree is `effectiveCheck(readCheckRecord(message))` from
 * the GM's own copy of the card (after the shifts and assists recorded on it), and nothing numeric comes from the reference.
 * Runs on the GM, holding the kind's queue.
 * @param {object} message the roll card
 * @returns {Promise<{ ingested?: boolean, skipped?: string, changed?: boolean, outcome?: string }>}
 */
async function ingestNow(message) {
  const record = readCheckRecord(message);
  const ref = record?.obstacle;
  if (!ref) return { skipped: 'no-reference' };
  const kind = OBSTACLE_CHECK_KINDS[ref.kind];
  if (!kind) return { skipped: 'unknown-kind' };
  const roller = resolveActorByUuid(record.rollerUuid);
  if (!roller) return { skipped: 'no-roller' };
  if (!isTrustedAssist(message, roller)) return { skipped: 'untrusted' };
  const outcome = effectiveCheck(record)?.outcome;
  if (!outcome || outcome === COG_ROLL_OUTCOMES.PENDING) return { skipped: 'pending' };
  const before = readObstacleResult(message);
  const prior = before?.prior || null;
  const settled = await kind.settle(message, { record, ref, prior, outcome });
  if (!settled?.result) return { skipped: 'no-result' };
  const gmCopyId = settled.gmCopy ? await syncGmCopy(message, ref, settled.gmCopy, before?.gmCopyId) : (before?.gmCopyId ?? '');
  const shown = { ...settled.result, prior: bestDegree(prior, outcome), gmCopyId };
  const changed = !sameJson(before, readObstacleResult(withObstacleResult({}, shown)));
  if (changed) await message.update(obstacleResultPatch(shown), { [SETTLE_WRITE_OPTION]: true });
  return { ingested: true, changed, outcome };
}

/**
 * Take an obstacle check card into its obstacle (active GM only), one card at a time per queue key.
 * @param {object} message
 */
function ingestObstacleCheck(message) {
  const ref = readCheckRecord(message)?.obstacle;
  if (!ref) return Promise.resolve({ skipped: 'no-reference' });
  if (!isActiveGM()) return Promise.resolve({ skipped: 'not-active-gm' });
  const kind = OBSTACLE_CHECK_KINDS[ref.kind];
  if (!kind) return Promise.resolve({ skipped: 'unknown-kind' });
  return runKeyed(queueKeyOf(kind, ref), () => ingestNow(message));
}

let hooksRegistered = false;

/** Register the ingest hooks (once). Called from the ready hook. */
export function registerObstacleCheckHooks() {
  if (hooksRegistered) return;
  hooksRegistered = true;
  const onMessage = (message) => ingestObstacleCheck(message).catch((err) => console.warn('Sprinter RPG | Obstacle check ingest failed', err));
  globalThis.Hooks?.on?.('createChatMessage', onMessage);
  globalThis.Hooks?.on?.('updateChatMessage', (message, _changes, options) => (isMigrationWrite(options) || options?.[SETTLE_WRITE_OPTION] ? undefined : onMessage(message)));
}
