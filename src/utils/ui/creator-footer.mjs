/**
 * The creator footer: one button row for every creator window (Cancel and Back on the left; extras, Next and the
 * primary button on the right), and the busy guard that stops a second click on a commit while the first is running.
 * The row is drawn by `templates/shared/creator-footer.hbs` from the object `buildCreatorFooter` returns.
 * Cancel never blocks anything: it closes the window.
 */
import { localiseKey } from '../lang-text.mjs';

/** The `data-action` of the Cancel button; `COGToolApp` handles it for every creator. */
const CANCEL_ACTION = 'cancelCreator';

/** The attribute the primary button carries so the busy guard can find it. */
const COMMIT_ATTRIBUTE = 'data-commit';

const withDefaults = (button, defaults) => (button ? { ...defaults, ...button, disabled: Boolean(button.disabled) } : null);

/**
 * @typedef {{ action: string, label?: string, icon?: string, disabled?: boolean, title?: string, classes?: string }} FooterButton
 */

/**
 * @param {object} spec
 * @param {boolean} [spec.cancel=true] show Cancel
 * @param {FooterButton} [spec.back] `label` defaults to `COG.UI.Back`
 * @param {FooterButton} [spec.next] `label` defaults to `COG.UI.Next`
 * @param {FooterButton[]} [spec.extras] other buttons, drawn right, before Next
 * @param {FooterButton} [spec.primary] the commit button, drawn last on the right; carries the busy-guard attribute
 */
function buildCreatorFooter({ cancel = true, back, next, extras = [], primary } = {}) {
  return {
    cancel: cancel ? { action: CANCEL_ACTION, label: localiseKey('COG.UI.Cancel') } : null,
    back: withDefaults(back, { label: localiseKey('COG.UI.Back'), icon: 'fa-solid fa-chevron-left' }),
    next: withDefaults(next, { label: localiseKey('COG.UI.Next'), icon: 'fa-solid fa-chevron-right' }),
    extras: extras.map((button) => withDefaults(button, {})),
    primary: withDefaults(primary, {})
  };
}

/** The Cancel action every creator lists in its `actions`: closes the window, never asks. `this` is the window. */
export function cancelCreator() {
  return this.close();
}

/**
 * Put the footer in a window's context.
 * @param {object} context
 * @param {() => object} spec the arguments of {@link buildCreatorFooter}
 */
export function addCreatorFooter(context, spec) {
  context.creatorFooter = buildCreatorFooter(spec());
  return context;
}

const commitButtons = (app) => [...(app?.element?.querySelectorAll?.(`[${COMMIT_ATTRIBUTE}]`) ?? [])];

/**
 * Run one commit at a time for a window. A second call while the first is in flight does nothing; the commit
 * buttons are disabled meanwhile and enabled again when it ends, whether it returned or threw.
 * @param {object} app the window
 * @param {() => Promise<*>|*} run
 */
async function guardedCommit(app, run) {
  if (app.commitBusy) return undefined;
  app.commitBusy = true;
  const buttons = commitButtons(app);
  for (const button of buttons) button.disabled = true;
  try {
    return await run();
  } finally {
    app.commitBusy = false;
    for (const button of buttons) if (button.isConnected) button.disabled = false;
  }
}

/**
 * Wrap a creator's commit action.
 * @param {(this: object, event: Event, target: HTMLElement) => *} handler
 */
export function committing(handler) {
  return function guarded(event, target) {
    return guardedCommit(this, () => handler.call(this, event, target));
  };
}
