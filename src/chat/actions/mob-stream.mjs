/**
 * The two buttons of a Mob Stream card: Stop ends the stream; Next wave sends one wave by hand (past the field's cap it asks a
 * Rule Break first). Both are the GM's, on a card a GM wrote.
 */
import { sendStreamWave, stopMobStream } from '../../documents/imbalance/mob-stream.mjs';
import { streamsOf } from '../../utils/imbalance/stream-flags.mjs';
import { sceneOf } from '../../documents/generator/generator-scene.mjs';
import { isGmAuthored } from '../chat-relay.mjs';

const MANUAL_REASON = 'manual';

/** The scene and stream a pressed button names, or null when the user is no GM, the card is not a GM's or the stream is over. */
function streamOfButton(button, message) {
  if (!globalThis.game?.user?.isGM || !isGmAuthored(message)) return null;
  const scene = sceneOf(button.dataset?.sceneId);
  const stream = streamsOf(scene).find((s) => s.id === button.dataset?.streamId);
  return scene && stream ? { scene, stream } : null;
}

/** "Stop": the stream ends. */
export async function handleMobStreamStop(event, button, message) {
  const found = streamOfButton(button, message);
  if (found) await stopMobStream(found.scene, found.stream.id);
}

/** "Next wave": one wave now. */
export async function handleMobStreamNext(event, button, message) {
  const found = streamOfButton(button, message);
  if (found) await sendStreamWave(found.scene, found.stream, { reason: MANUAL_REASON, manual: true });
}
