/**
 * Shared by the handlers that add a control to Foundry's core Token HUD (`light-hud.mjs`, `situation-hud.mjs`).
 */
import { escapeAttr } from '../utils/escape-attr.mjs';

/** The root element of a `renderTokenHUD` call: v14 passes the HUD element itself (its `[0]` is the first control, not a wrapper); jQuery (v13) wraps it in `[0]`. */
export const hudRoot = (html) => (html?.querySelector ? html : html?.[0]);

/** Append a button to the HUD's right column (or the root) and run `onClick` when it is clicked. */
export function addControl(root, { cls, label, icon, onClick }) {
  const button = root.ownerDocument.createElement('button');
  button.type = 'button';
  button.className = `control-icon ${cls}`;
  button.dataset.tooltip = escapeAttr(label); // Foundry parses a tooltip as HTML
  button.setAttribute('aria-label', label);
  button.innerHTML = `<i class="fa-solid ${escapeAttr(icon)}"></i>`;
  button.addEventListener('click', async (ev) => {
    ev.preventDefault();
    await onClick();
  });
  (root.querySelector('.col.right') ?? root).appendChild(button);
  return button;
}
