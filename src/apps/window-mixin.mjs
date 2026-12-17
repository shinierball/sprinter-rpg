/**
 * Sprinter RPG: window behaviour shared by every system ApplicationV2 (tool apps and document sheets).
 *
 * - Resizing grows as well as shrinks. Core only captures the pointer on the first `pointermove` that reaches the
 *   window; a quick outward drag of the corner handle leaves the window first and the resize never starts.
 *   Capturing on `pointerdown` keeps every move on the handle.
 * - A re-render keeps the focused control: focus, caret, and text typed but not yet committed. Core restores focus
 *   only for controls with an id or name; our action-delegate controls have neither (CONTRIBUTING §5). The browser fires
 *   `change` on a half-typed box the moment a render removes it; that one is stopped, or each key typed while a save is
 *   under way would save and render again, over the keys after it. The text is committed when the user leaves the box.
 * - Open collapsible blocks stay open across a re-render.
 * - Keyboard: Tab, Enter and Space on a control inside the window keep their browser meaning. Core's keyboard manager
 *   listens on `window` and, unless a text field is focused, runs the bound action (Tab cycles the view, Space pauses)
 *   and cancels the event, so Tab never reached the next control and Space never pressed a button. A clickable
 *   non-button (`role="button"` with `data-action`, e.g. an image) is pressed by Enter or Space.
 * - Tabs: every window with a `static TABS` gets its tab data, hidden tabs, nav markup and ARIA wiring here.
 *
 * ## Tabs
 * Declare tabs the way Foundry core does, and add `templates/shared/tab-nav.hbs` as a part:
 *
 *   static TABS = { primary: { initial: 'party', tabs: [{ id: 'party', label: 'Party', icon: 'fa-solid fa-id-card-clip' }] } };
 *   static PARTS = { tabs: { template: `${SYSTEM_PATH}/templates/shared/tab-nav.hbs` }, body: { ... } };
 *
 * - The group `primary` is prepared into `context.tabs` (`{ [id]: { id, group, active, cssClass, label, icon, ... } }`) and
 *   the nav settings into `context.tabNav`. The active tab is `this.tabGroups.primary` (core's field); `options.tab`
 *   opens a tab. A tab entry may carry `tooltip` (its title text) and any other key a template reads.
 * - A tab's click is core's own `data-action="tab"` (`_onClickTab` -> `changeTab()`); a window declares no `setTab` action.
 *   `changeTab` moves `.active` and `aria-selected` on the nav buttons and `.tab[data-group][data-tab]` panels in place.
 *   A window whose panels cannot all be in the page at once (heavy or state-dependent) sets `static TABS_RERENDER = true`:
 *   `changeTab` then records the tab and re-renders, and the template draws only the active panel (`tabs.<id>.active`).
 * - Hooks a window overrides: `_omittedTabs(group)` (ids hidden this render; default `static OMIT_TABS[group]`; a hidden
 *   tab's part is dropped too), `_badgeTabs(tabs, { [id]: count or text })` (call it on
 *   `context.tabs` once the counts are known; shown after the label as "(n)"), and `static TAB_NAV` (`{ group, cssClass, itemClass }`: the nav's group and classes; default the sheet strip).
 * - ARIA: the nav is `role="tablist"`, each button `role="tab"` with `aria-selected`; on render every
 *   `.tab[data-group][data-tab]` panel gets `role="tabpanel"` and `aria-labelledby` its button. A re-render-mode window
 *   puts `role="tabpanel"` on its panel by hand (the button's id is `<app id>-tab-<group>-<tab>`).
 *
 * A mixin rather than a base class: sheets must extend core's ActorSheetV2/ItemSheetV2.
 */
import { captureFocus, findByFocusKey, restoreFocus, openBlockKeys, restoreOpenBlocks } from '../utils/ui/focus-restore.mjs';

/** The class every system window root carries; styles/sheets.css keys the shared checkbox rule on it. */
export const WINDOW_CLASS = 'cog-window';

/**
 * Fire `change` on blur, or on Enter in a one-line box, for a control whose draft a re-render carried over: the browser
 * compares against the value at focus time, which the carried-over draft already is, so it would never commit on its own.
 * @param {HTMLElement} target
 */
function commitCarriedDraft(target) {
  let committed = false;
  target.addEventListener('change', () => { committed = true; }, { once: true });
  const commit = () => {
    if (committed || !target.isConnected || target.value === target.defaultValue) return;
    const EventClass = target.ownerDocument?.defaultView?.Event ?? globalThis.Event;
    target.dispatchEvent(new EventClass('change', { bubbles: true }));
  };
  target.addEventListener('focusout', commit, { once: true });
  // After the key's own handling: the browser fires `change` itself when more was typed since the render
  target.addEventListener('keydown', (event) => { if (event.key === 'Enter' && target.tagName === 'INPUT') setTimeout(commit, 0); });
}

/**
 * Keep the browser's keyboard behaviour for a control inside a window: stop the event before core's `window` listener
 * sees it, and press a `role="button"` element that is not a native button on Enter or Space. The combat tracker, a sidebar
 * tab rather than a system window, attaches it to its own root.
 * @param {KeyboardEvent} event
 */
export function onWindowKeydown(event) {
  const target = event.target;
  if (!target?.closest) return;
  if (event.key === 'Tab') {
    event.stopPropagation();
    return;
  }
  if (event.key !== 'Enter' && event.key !== ' ') return;
  const pressable = target.closest('button, summary, a[href], [role="button"]');
  if (!pressable) return;
  event.stopPropagation();
  if (!pressable.matches('[role="button"][data-action]:not(button)') || pressable !== target) return;
  event.preventDefault();
  pressable.click();
}

/** The typed-entry groups: a box (with or without a pick list) beside the button that adds what is in it. */
const ENTRY_GROUPS = '[data-custom-entry], [data-tag-entry], .cog-applies-query-row, [data-quest-form], [data-feed-form], .cog-hub-query';

/** The buttons that add what is typed in their group. */
const ENTRY_BUTTONS = 'button[data-action^="add"], button[data-action="hubAddQueryTag"]';

/**
 * An add button pressed with nothing typed or picked has nothing to add: the box it reads takes the focus, so the press
 * shows where to type instead of doing nothing. The button's own action still runs (and ignores the empty entry).
 * @param {MouseEvent} event
 */
export function focusEmptyEntry(event) {
  const button = event.target?.closest?.(ENTRY_BUTTONS);
  const group = button?.closest(ENTRY_GROUPS);
  const box = group?.querySelector('input[type="text"], input:not([type])');
  if (!box || box.value.trim() || group.querySelector('select.cog-query-tag')?.value) return;
  box.focus();
}

/**
 * @param {typeof foundry.applications.api.ApplicationV2} Base
 */
export const COGWindowMixin = (Base) => class COGWindow extends Base {
  /** `cog-window` marks every system window for the shared control styles (the one checkbox rule); classes concatenate down the chain. */
  static DEFAULT_OPTIONS = { classes: [WINDOW_CLASS] };

  /** @type {Record<string, {initial: string, tabs: {id: string, label: string, icon?: string, cssClass?: string, tooltip?: string}[]}>} */
  static TABS = {};

  /** Tab ids hidden for every instance, by group: `{ primary: ['story'] }`. A subclass replaces it. */
  static OMIT_TABS = {};

  /** The nav's group and classes; the default is the sheet strip. A window with its own look replaces it. */
  static TAB_NAV = { group: 'primary', cssClass: 'sheet-tabs tabs', itemClass: 'item' };

  /** True: `changeTab` re-renders instead of toggling panels in place (the template draws only the active panel). */
  static TABS_RERENDER = false;

  /** The tab ids hidden in this render of `group`. @returns {string[]} */
  _omittedTabs(group) {
    return this.constructor.OMIT_TABS?.[group] ?? [];
  }

  /** Set the badge (a count or short text, shown after the label as "(n)") on prepared tabs, by tab id; returns `tabs`. */
  _badgeTabs(tabs, badges) {
    for (const [id, badge] of Object.entries(badges)) if (tabs[id]) tabs[id].badge = String(badge);
    return tabs;
  }

  /** The TABS config for a group with the omitted tabs removed, or null when the group is not configured. */
  _getTabsConfig(group) {
    const config = this.constructor.TABS?.[group];
    if (!config) return null;
    const omit = this._omittedTabs(group);
    return { ...config, tabs: config.tabs.filter((t) => !omit.includes(t.id)) };
  }

  /** v13-shaped tab data: `{ [id]: { id, group, active, cssClass, label, icon, badge? } }`; a stale current tab resets to `initial`. */
  _prepareTabs(group) {
    const config = this._getTabsConfig(group);
    if (!config) return {};
    const visible = config.tabs.map((t) => t.id);
    let current = this.tabGroups[group];
    if (!visible.includes(current)) {
      current = visible.includes(config.initial) ? config.initial : visible[0];
      this.tabGroups[group] = current;
    }
    const tabs = {};
    for (const { id, cssClass, ...rest } of config.tabs) {
      const active = id === current;
      tabs[id] = { ...rest, id, group, active, cssClass: [cssClass, active ? 'active' : ''].filter(Boolean).join(' ') };
    }
    return tabs;
  }

  /** Drop the parts of hidden tabs. @override */
  _configureRenderOptions(options) {
    super._configureRenderOptions(options);
    const all = new Set();
    const visible = new Set();
    for (const group of Object.keys(this.constructor.TABS ?? {})) {
      for (const tab of this.constructor.TABS[group].tabs) all.add(tab.id);
      for (const tab of this._getTabsConfig(group).tabs) visible.add(tab.id);
    }
    if (Array.isArray(options.parts)) {
      options.parts = options.parts.filter((id) => !all.has(id) || visible.has(id));
    }
  }

  /** `context.tabs` and `context.tabNav` for the nav group, when the window declares tabs. @override */
  async _prepareContext(options) {
    const context = (await super._prepareContext?.(options)) ?? {};
    const nav = { ...COGWindow.TAB_NAV, ...this.constructor.TAB_NAV };
    if (this.constructor.TABS?.[nav.group]) {
      context.tabs = this._prepareTabs(nav.group);
      context.tabNav = nav;
    }
    return context;
  }

  /**
   * Core's `changeTab`, plus `aria-selected` on the buttons; in re-render mode (`TABS_RERENDER`) it records the tab and renders.
   * @override
   */
  changeTab(tab, group, options = {}) {
    if (this.constructor.TABS_RERENDER) {
      if (!tab || !group) throw new Error('You must pass both the tab and tab group identifier');
      if (this.tabGroups[group] === tab && !options.force) return undefined;
      this.tabGroups[group] = tab;
      return this.render();
    }
    const result = super.changeTab(tab, group, options);
    for (const button of this.element?.querySelectorAll?.(`[role="tab"][data-group="${group}"]`) ?? []) {
      button.setAttribute('aria-selected', String(button.dataset.tab === tab));
      button.removeAttribute('aria-pressed'); // core sets it on every <button>; a tab is selected, not pressed
    }
    return result;
  }

  /** Give each panel `role="tabpanel"` and point it at its tab button. */
  _wireTabPanels(root) {
    for (const panel of root.querySelectorAll?.('.tab[data-group][data-tab]') ?? []) {
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', `${this.id}-tab-${panel.dataset.group}-${panel.dataset.tab}`);
    }
  }

  /** @override */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    const root = this.element;
    root.addEventListener('focusin', (event) => { this._lastFocused = event.target; });
    // Focus left for something outside the window (canvas click, another app): a later render must not pull it back.
    // A focused node removed by a render is disconnected, so that loss is kept.
    root.addEventListener('focusout', (event) => {
      if (event.target === this._lastFocused && event.target.isConnected && !root.contains(event.relatedTarget)) {
        this._lastFocused = null;
      }
    });
    root.addEventListener('change', (event) => {
      if (event.target === this._replacing) event.stopImmediatePropagation();
      else this._committed = { el: event.target, value: event.target?.value };
    }, { capture: true });
    root.addEventListener('keydown', onWindowKeydown);
    root.addEventListener('click', focusEmptyEntry);
    const handle = [...(root.children ?? [])].find((el) => el.classList?.contains('window-resize-handle'));
    handle?.addEventListener('pointerdown', (event) => handle.setPointerCapture?.(event.pointerId));
  }

  /** Note open blocks and the focused control before the DOM is replaced, so {@link _onRender} can put them back. @override */
  async _preRender(context, options) {
    await super._preRender?.(context, options);
    const root = this.element;
    if (!root) return;
    this._openBlockKeys = openBlockKeys(root);
    // `change` fires before the browser moves focus on Tab; wait one task so the record names the NEW focus target.
    await new Promise((resolve) => setTimeout(resolve, 0));
    const doc = root.ownerDocument;
    const active = doc?.activeElement;
    const focused = (active && active !== doc.body && root.contains(active)) ? active : this._lastFocused;
    this._noteFocus(focused);
  }

  /** Record `el` as the control the render must give back its focus, caret and half-typed text. */
  _noteFocus(el) {
    const snapshot = el ? captureFocus(this.element, el) : null;
    if (snapshot && this._committed?.el === el) snapshot.committed = this._committed.value;
    this._focusSnapshot = snapshot;
  }

  /** Note the focused control again, with the keys typed since `_preRender`, and stop the `change` its removal fires. @override */
  _replaceHTML(result, content, options) {
    const active = this.element?.ownerDocument?.activeElement;
    if (active && active !== this.element && this.element.contains(active)) this._noteFocus(active);
    this._replacing = this._focusSnapshot?.draft === undefined ? null : active;
    try {
      return super._replaceHTML(result, content, options);
    } finally {
      this._replacing = null;
    }
  }

  /** Re-open blocks and refocus the control, unless the user is somewhere else by now. @override */
  async _onRender(context, options) {
    await super._onRender?.(context, options);
    const root = this.element;
    if (!root) return;
    restoreOpenBlocks(root, this._openBlockKeys);
    this._openBlockKeys = null;
    this._wireTabPanels(root);
    const snapshot = this._focusSnapshot;
    this._focusSnapshot = null;
    const doc = root.ownerDocument;
    if (!snapshot || !doc) return;
    const active = doc.activeElement;
    // Core may already have refocused a named control; anything else focused means the user moved on.
    if (active && active !== doc.body && active !== findByFocusKey(root, snapshot.key)) return;
    const restored = restoreFocus(root, snapshot);
    if (restored?.draft) commitCarriedDraft(restored.target);
  }
};
