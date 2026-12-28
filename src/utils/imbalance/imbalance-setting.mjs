/**
 * The AI Imbalance dial (house rule): one world setting holding a stage id and the drift mode. GM-written
 * (a world setting); everyone's client reads it. A change of stage posts one card, whispered to the GMs.
 */
import { SYSTEM_ID } from '../../constants.mjs';
import { DEFAULT_IMBALANCE_STAGE, imbalanceStageDef } from './stages.mjs';
import { langText } from '../lang-text.mjs';
import { postImbalanceCard } from '../../chat/imbalance-card.mjs';
import { imbalanceStageLabel } from './stage-text.mjs';

/** World setting: `{ stage: <stage id>, drift: 'off' | 'per-floor' }`. */
export const AI_IMBALANCE_SETTING = 'aiImbalance';
export const IMBALANCE_DRIFT = Object.freeze({ off: 'off', perFloor: 'per-floor' });
/** The setting's default value (a new key with a default: no migration). */
export const DEFAULT_IMBALANCE = Object.freeze({ stage: DEFAULT_IMBALANCE_STAGE, drift: IMBALANCE_DRIFT.off });

const refusalText = langText({ 'COG.Imbalance.GmOnly': 'Only the GM can change the AI Imbalance.' });

const driftOf = (raw) => (raw === IMBALANCE_DRIFT.perFloor ? IMBALANCE_DRIFT.perFloor : IMBALANCE_DRIFT.off);

/**
 * The dial as it stands: `{ stage: <normalized stage def>, drift }`. An unknown or missing stage reads as the lowest-ranked
 * stage; a missing or unreadable setting reads as the default. Never throws.
 */
export function currentImbalance() {
  let raw;
  try {
    raw = globalThis.game?.settings?.get?.(SYSTEM_ID, AI_IMBALANCE_SETTING);
  } catch (_) {
    raw = null;
  }
  const value = raw !== null && typeof raw === 'object' ? raw : {};
  return { stage: imbalanceStageDef(value.stage), drift: driftOf(value.drift) };
}

/**
 * Move the dial. GM only: any other user gets one warning and nothing is written. A field left out keeps its value.
 * @param {{ stage?: string, drift?: string }} change
 * @param {{ by?: object, onFloor?: number }} [opts] the user acting (default the current user); `onFloor` marks a drift on
 *   that floor, so the one card a stage change posts is the drift card with its Undo button
 * @returns {Promise<{ stage: string, drift: string }|null>} what the setting now holds, null when refused
 */
export async function setImbalance({ stage, drift } = {}, { by = globalThis.game?.user, onFloor } = {}) {
  if (!by?.isGM) {
    globalThis.ui?.notifications?.warn?.(refusalText('COG.Imbalance.GmOnly'));
    return null;
  }
  const now = currentImbalance();
  const next = {
    stage: stage === undefined ? now.stage.id : imbalanceStageDef(stage).id,
    drift: drift === undefined ? now.drift : driftOf(drift)
  };
  await globalThis.game.settings.set(SYSTEM_ID, AI_IMBALANCE_SETTING, next);
  if (next.stage !== now.stage.id) {
    const to = imbalanceStageDef(next.stage);
    await postImbalanceCard({
      who: by.name ?? '',
      from: imbalanceStageLabel(now.stage),
      to: imbalanceStageLabel(to),
      ...(onFloor === undefined ? {} : { drift: { floor: onFloor, fromId: now.stage.id, toId: to.id } })
    });
  }
  return next;
}
