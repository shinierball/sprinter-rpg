/**
 * The chat cards on screen now: in the chat log, its popout, the notification pane or a message popout.
 * @returns {HTMLElement[]} their `[data-message-id]` elements, each once
 */
export function renderedCards() {
  const chat = globalThis.ui?.chat;
  const roots = [chat?.element, chat?.popout?.element, chat?.notification?.element, globalThis.document?.body];
  return [...new Set(roots.flatMap((root) => Array.from(root?.querySelectorAll?.('[data-message-id]') ?? [])))];
}
