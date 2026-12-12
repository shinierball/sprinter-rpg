/**
 * Thin Rail 1 hook wiring for the Session Listener public API facade on `game.cog`.
 * Delegates all mechanics to `src/documents/session/session-listener-facade.mjs`.
 */
import { createFromSpec } from '../apps/item-create.mjs';
import { createSessionListenerFacade } from '../documents/session/session-listener-facade.mjs';

export function buildSessionListenerApi() {
  return createSessionListenerFacade({ createFromSpec });
}
