/**
 * Pressing Enter in a typed-entry box (`[data-custom-entry] input`: a custom Skill, a debuff identifier, ...) does what the
 * "+ Add" button beside it does, instead of nothing. The button is pressed, so the action it names runs as a click would run it.
 */

/**
 * @param {HTMLElement} root the part's (or window's) element; one listener serves every entry box under it
 */
export function bindCustomEntryEnter(root) {
  if (!root?.addEventListener || root.dataset?.customEntryEnter) return;
  if (root.dataset) root.dataset.customEntryEnter = '1';
  root.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    const box = event.target;
    if (!box?.matches?.('[data-custom-entry] input')) return;
    event.preventDefault();
    box.closest('[data-custom-entry]').querySelector('button[data-action]')?.click();
  });
}
