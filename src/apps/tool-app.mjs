/**
 * Sprinter RPG: shared base for tool windows (managers, builders, creators, HUDs).
 *
 * A thin ApplicationV2 + Handlebars base, no V1 compatibility. It provides the three-attribute
 * delegation contract the Phase 2 sheets use (`data-action`, `data-change-action`,
 * `data-input-action`, all resolved in `options.actions` with `this === app`), a one-window
 * `open()` for fixed-id apps, and `refreshOpen()` to re-render every open instance of a class. Resize and
 * focus behaviour comes from {@link COGWindowMixin}, shared with the document sheets.
 */
import { HandlebarsApplicationMixin, openApplications } from '../compat.mjs';
import { COGWindowMixin } from './window-mixin.mjs';

const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};

/** The names of the options a request carries: own keys whose value is not undefined, null, '' or an empty plain object. */
export function requestKeys(options) {
  return Object.keys(options ?? {}).filter((key) => {
    const value = options[key];
    if (value === undefined || value === null || value === '') return false;
    const plain = Object.getPrototypeOf(value) === Object.prototype;
    return !(plain && !Object.keys(value).length);
  });
}

export class COGToolApp extends COGWindowMixin(HandlebarsApplicationMixin(ApplicationV2)) {
  /** The window's launcher registry entry (`src/data/launchers.mjs`), or null for a window with no outside launcher. */
  static LAUNCHER = null;

  static DEFAULT_OPTIONS = {
    classes: ['cog-app'],
    tag: 'div',
    window: { resizable: true, minimizable: true },
    position: { width: 'auto', height: 'auto' },
    actions: {}
  };

  constructor(options = {}) {
    super(options);
    /** The names of the options this window was opened for; empty = a plain, unbound window. */
    this.openedFor = requestKeys(options);
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.rootId = this.id;
    context.isGM = Boolean(globalThis.game?.user?.isGM);
    return context;
  }

  /** @override */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    // A form root already routes change events to _onChangeForm; other roots need the listener.
    if (this.options.tag !== 'form') {
      this.element.addEventListener('change', (event) => this._onChangeForm(this.options.form, event));
    }
    this.element.addEventListener('input', (event) => this._onDelegatedInput(event));
  }

  /**
   * Route a `change` event from a `[data-change-action]` control. Never submits anything.
   * @param {object} formConfig
   * @param {Event} event
   */
  _onChangeForm(formConfig, event) {
    const actionEl = event?.target?.closest?.('[data-change-action]');
    if (actionEl) return this._dispatchAction(actionEl.dataset.changeAction, event, actionEl);
  }

  /** Route an `input` event from a `[data-input-action]` control. */
  _onDelegatedInput(event) {
    const actionEl = event?.target?.closest?.('[data-input-action]');
    if (actionEl) return this._dispatchAction(actionEl.dataset.inputAction, event, actionEl);
  }

  /**
   * Run a named entry of `options.actions` with `this` bound to the app.
   * @throws {Error} when no such action exists
   */
  _dispatchAction(name, event, target) {
    const action = this.options.actions?.[name];
    const handler = typeof action === 'function' ? action : action?.handler;
    if (typeof handler !== 'function') {
      throw new Error(`${this.constructor.name}: no action registered for "${name}"`);
    }
    return handler.call(this, event, target);
  }

  /**
   * Open the single window on what was asked for: an open instance is moved to the request (`retarget`), or closed and
   * replaced when it cannot serve it.
   * @param {object} [options] constructor options for a new instance
   * @returns {Promise<COGToolApp>}
   */
  static async open(options = {}) {
    if (!this.mayOpen(options)) return null;
    const existing = foundry.applications.instances.get(this.DEFAULT_OPTIONS.id);
    if (existing && existing instanceof this) {
      if (existing.retarget(options)) {
        await existing.render({ force: true });
        await existing.focusWindow();
        return existing;
      }
      await existing.close();
    }
    return new this(options).render({ force: true });
  }

  /** Whether opening this window for this request is for the GM only (its registry entry says so). */
  static requiresGM(options = {}) {
    return this.LAUNCHER?.gmOnly === true;
  }

  /**
   * A player asking for a GM-only window is told why and nothing opens; the GM always passes.
   * @returns {boolean}
   */
  static mayOpen(options = {}) {
    if (globalThis.game?.user?.isGM || !this.requiresGM(options)) return true;
    const title = globalThis.game.i18n.localize(this.LAUNCHER.titleKey);
    globalThis.ui.notifications.warn(globalThis.game.i18n.format('COG.Launcher.GmOnly', { title }));
    return false;
  }

  /**
   * A window serves a request only when it and the request are both plain (no binding options).
   * @param {object} [options]
   */
  retargetPlain(options = {}) {
    return !this.openedFor.length && !requestKeys(options).length;
  }

  /**
   * Fit an open window to a new request. A window bound to nothing keeps what it has.
   * @param {object} [options] the options `open` was given
   * @returns {boolean} false when the window cannot serve the request and must be replaced
   */
  retarget(options = {}) {
    return true;
  }

  /**
   * Make this window the active one: restore it if minimized, raise it, and move keyboard focus
   * into it (the `[autofocus]` control if there is one, else the window itself).
   */
  async focusWindow() {
    if (this.minimized) await this.maximize?.();
    this.bringToFront?.();
    const element = this.element;
    if (!element?.focus) return this;
    const target = element.querySelector?.('[autofocus]') ?? element;
    if (target === element && !element.hasAttribute?.('tabindex')) element.setAttribute?.('tabindex', '-1');
    target.focus({ preventScroll: true });
    return this;
  }

  /**
   * Re-render every open instance of this class.
   * @param {string[]} [parts] limit the re-render to these parts
   */
  static refreshOpen(parts) {
    for (const app of openApplications()) {
      if (app instanceof this) app.render(parts ? { parts } : {});
    }
  }
}

/**
 * A Configure Settings menu type for a window. Foundry makes a new instance of a menu type on every click and renders it;
 * this one renders nothing itself and hands over to the window's single open instance.
 * @param {typeof COGToolApp} AppClass
 * @returns {typeof COGToolApp}
 */
export function menuLauncher(AppClass) {
  return class COGMenuLauncher extends COGToolApp {
    /** @override */
    async render() {
      await AppClass.open();
      return this;
    }
  };
}
