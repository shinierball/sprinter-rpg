/**
 * Sidebar directory buttons (native DOM; the directory tabs are ApplicationV2 and pass an HTMLElement).
 * `renderItemDirectory` / `renderActorDirectory` fire on every render, popped-out windows included, so no
 * V1 `renderSidebarTab` or `getApplicationHeaderButtons` hook is needed.
 */
import { COGItemSetupApp } from '../apps/item-setup-app.mjs';
import { isMarkerActor } from '../utils/area/marker.mjs';
import { escapeAttr } from '../utils/escape-attr.mjs';
import { launcherCells, sidebarLaunchers } from '../data/launchers.mjs';
import { openLauncher } from '../apps/launcher-apps.mjs';

const CREATE_BUTTONS = '.create-document, .create-entry, [data-action="createEntry"], [data-action="createDocument"]';
const HEADER_ACTIONS = '.header-actions, .action-buttons, header.directory-header .action-buttons';

/** The element a directory hook should work on: the hook's `html`, else the app's own element. */
function directoryRoot(app, html) {
  const root = html?.[0] ?? html ?? app?.element;
  return root?.querySelector ? root : null;
}

/** Parse a single-element HTML snippet with the root's own document. */
function createElement(root, html) {
  const holder = root.ownerDocument.createElement('div');
  holder.innerHTML = html; // leading whitespace is a text node: `firstElementChild` skips it
  return holder.firstElementChild;
}

/** Call `handler` on click, after cancelling the default action. */
function onClick(element, handler, { stop = false } = {}) {
  element.addEventListener('click', (ev) => {
    ev.preventDefault();
    if (stop) ev.stopPropagation();
    handler(ev);
  });
}

/**
 * Non-GM players: hide the generic "+ Create Actor" buttons so they use the dedicated "New Crawler" Induction Terminal.
 * @param {HTMLElement} root the directory element
 */
function hidePlayerCreateButtons(root) {
  for (const createBtn of root.querySelectorAll('.create-document, [data-action="createDocument"], [data-action="createEntry"]')) {
    if (!createBtn.classList.contains('cog-launcher-create')) createBtn.style.display = 'none';
  }
}

/**
 * The Actors directory: the registry's create cells as buttons in the header actions. Once per element.
 * @param {HTMLElement} root the directory element
 */
function injectCreateButtons(root) {
  if (root.querySelector('.cog-launcher-create')) return;
  const isGM = globalThis.game?.user?.isGM === true;
  if (!isGM) hidePlayerCreateButtons(root);
  const cells = launcherCells(sidebarLaunchers(), { isGM });
  if (!cells.length) return;
  const headerActions = root.querySelector(HEADER_ACTIONS);
  const holder = headerActions ?? createElement(root, '<div class="header-actions action-buttons flexrow cog-sidebar-actions-row"></div>');
  for (const cell of cells) {
    const btn = createElement(root, `
      <button type="button" class="create-entry cog-launcher-create" data-launcher="${escapeAttr(cell.id)}" data-tooltip-text="${escapeAttr(cell.tooltip)}">
        <i class="${escapeAttr(cell.icon)}" aria-hidden="true"></i> ${escapeAttr(cell.label)}
      </button>
    `);
    onClick(btn, () => openLauncher(cell.id), { stop: true });
    holder.append(btn);
  }
  if (!headerActions) root.querySelector('.directory-header')?.prepend(holder);
}

/** Items Directory: the Item Builder on the create buttons. */
export function injectItemDirectoryButtons(app, html) {
  const root = directoryRoot(app, html);
  if (!root) return;

  // Intercept the right global nav Create Item buttons to use the unified Item Builder
  for (const createBtn of root.querySelectorAll(CREATE_BUTTONS)) {
    if (createBtn.dataset.cogItemBuilder) continue;
    createBtn.dataset.cogItemBuilder = 'true';
    onClick(createBtn, () => COGItemSetupApp.open(), { stop: true });
  }
}

/**
 * Light markers are plumbing for light tokens: players never see them in the actor directory.
 * @param {HTMLElement} root the directory element
 */
export function hideMarkerEntries(root) {
  if (globalThis.game?.user?.isGM) return;
  for (const entry of root.querySelectorAll('[data-entry-id]')) {
    if (isMarkerActor(globalThis.game?.actors?.get?.(entry.dataset.entryId))) entry.remove();
  }
}

/** Actors Directory: the registry's create buttons; markers hidden from players. */
export function injectActorDirectoryButtons(app, html) {
  const root = directoryRoot(app, html);
  if (!root) return;
  hideMarkerEntries(root);
  injectCreateButtons(root);
}

export function registerDirectoryHooks() {
  // The Items Directory: the Item Builder on its create buttons
  Hooks.on('renderItemDirectory', (app, html) => {
    injectItemDirectoryButtons(app, html);
  });

  // The Actors Directory: the create buttons
  Hooks.on('renderActorDirectory', (app, html) => {
    injectActorDirectoryButtons(app, html);
  });
}
