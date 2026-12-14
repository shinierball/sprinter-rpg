/**
 * Sprinter RPG: the base of a draft window that pages. A subclass lists its pages (`_pages()`); every page's parts
 * stay rendered once and only the active page's are shown, so each control exists once in the form. The window's own
 * parts (nav, footer) are drawn around the page parts and are never hidden. The paging lives here: the page list, the
 * part hiding, going to a page, and the steps shown in the nav and footer. This module imports only the draft base,
 * so it joins no import cycle.
 */
import { localiseKey as t } from '../../utils/lang-text.mjs';
import { COGDraftFormApp } from './draft-form-app.mjs';
import { addCreatorFooter, cancelCreator } from '../../utils/ui/creator-footer.mjs';

/**
 * The tab strip's `scrollLeft` that centres the active step in the strip, held inside the scrollable range. The step's
 * `offsetLeft` counts from its offset parent; when that is not the strip (the strip is not positioned, and sits after the
 * pinned kind chip and mode switch), the strip's own `offsetLeft` is taken off so the step is measured from the strip.
 */
function centeredScrollLeft(strip, active) {
  const max = Math.max(0, strip.scrollWidth - strip.clientWidth);
  const from = active.offsetParent === strip ? 0 : Number(strip.offsetLeft) || 0;
  const want = active.offsetLeft - from - (strip.clientWidth - active.offsetWidth) / 2;
  return Math.min(max, Math.max(0, want));
}

export class COGPagedDraftApp extends COGDraftFormApp {
  static DEFAULT_OPTIONS = {
    classes: ['cog-draft-pages'],
    actions: {
      setStep: COGPagedDraftApp.#onSetStep,
      back: COGPagedDraftApp.#onBack,
      next: COGPagedDraftApp.#onNext,
      cancelCreator
    }
  };

  /** Parts drawn on every page: never hidden. */
  static CHROME_PARTS = Object.freeze(['nav', 'footer']);

  /** @type {string|null} the active page id */
  page = null;

  /**
   * The page list: `[{ id, icon, parts, labelKey, hintKey }]`. A subclass hook; the parts a page names are rendered
   * through this class's `PARTS`.
   * @returns {object[]}
   */
  _pages() { return []; }

  /** The part ids rendered now: every page's parts once, in first-seen order, between nav and footer. A subclass may override. */
  _renderedParts() {
    const ids = [];
    for (const page of this._pages()) for (const id of page.parts) if (!ids.includes(id)) ids.push(id);
    return ['nav', ...ids, 'footer'];
  }

  /** @override */
  _configureRenderOptions(options) {
    super._configureRenderOptions(options);
    const requested = Array.isArray(options.parts) ? options.parts : null;
    options.parts = this._renderedParts().filter((id) => !requested || requested.includes(id));
  }

  /** The nav and footer context: the active page, the steps and the position among them. */
  _pageContext(context) {
    const pages = this._pages();
    const index = Math.max(0, pages.findIndex((page) => page.id === this.page));
    context.page = pages[index]?.id ?? null;
    context.steps = pages.map((page) => ({
      id: page.id, icon: page.icon, active: page.id === context.page, label: t(page.labelKey), hint: t(page.hintKey)
    }));
    context.isFirstStep = index === 0;
    context.isLastStep = index === pages.length - 1;
    context.stepCount = `${index + 1} / ${pages.length}`;
    return context;
  }

  /**
   * The creator footer of a draft window, from the page position and the `createAction` / `createLabel` (and
   * `secondaryAction` / `secondaryLabel`) its subclass put in the context. The primary button waits for the last page.
   */
  _addCreatorFooter(context) {
    return addCreatorFooter(context, () => ({
      back: context.isFirstStep ? undefined : { action: 'back' },
      next: context.isLastStep ? undefined : { action: 'next' },
      extras: context.isLastStep && context.secondaryAction
        ? [{ action: context.secondaryAction, label: t(context.secondaryLabel), icon: 'fa-solid fa-pen-to-square' }]
        : [],
      primary: context.isLastStep ? { action: context.createAction, label: t(context.createLabel), icon: 'fa-solid fa-check' } : undefined
    }));
  }

  /** @override Show only the active page's parts; drop parts a page change left behind. */
  async _onRender(context, options) {
    await super._onRender(context, options);
    const pages = this._pages();
    const rendered = new Set(this._renderedParts());
    const shown = new Set((pages.find((page) => page.id === this.page) ?? pages[0])?.parts ?? []);
    for (const root of [...(this.element?.querySelectorAll?.('[data-application-part]') ?? [])]) {
      const id = root.getAttribute('data-application-part');
      if (!rendered.has(id)) root.remove();
      else if (this.constructor.CHROME_PARTS.includes(id)) root.removeAttribute('hidden');
      else if (shown.has(id)) root.removeAttribute('hidden');
      else root.setAttribute('hidden', '');
    }
    const strip = this.element?.querySelector?.('.cog-ib-steps');
    const active = strip?.querySelector?.('.tab-btn.active');
    if (strip && active) strip.scrollLeft = centeredScrollLeft(strip, active);
  }

  async _goTo(id) {
    if (!this._pages().some((page) => page.id === id)) return;
    this.page = id;
    await this.render();
  }

  /** The id of the page `delta` steps from the active one, held at the first and last. */
  _step(delta) {
    const pages = this._pages();
    const index = Math.max(0, pages.findIndex((page) => page.id === this.page));
    return pages[Math.min(pages.length - 1, Math.max(0, index + delta))]?.id;
  }

  static async #onSetStep(event, target) {
    await this._goTo(String(target.dataset.step ?? ''));
  }

  static async #onBack() {
    await this._goTo(this._step(-1));
  }

  static async #onNext() {
    await this._goTo(this._step(1));
  }
}
