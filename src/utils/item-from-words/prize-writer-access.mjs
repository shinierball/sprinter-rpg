/**
 * Who may reach the Prize Writer: the GM, with the live flag on. The one place that asks the flag; the window and both
 * entry points read this.
 */
import { liveFlag } from '../live-flags.mjs';

/** @returns {boolean} true for a GM while the Prize Writer is being tested */
export function prizeWriterAvailable() {
  return Boolean(globalThis.game?.user?.isGM) && liveFlag('prize-writer');
}
