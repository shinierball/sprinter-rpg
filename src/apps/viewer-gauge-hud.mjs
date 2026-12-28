/**
 * Sprinter RPG: the viewer gauge, a frameless dial in the lower right of the screen. More viewers = the needle
 * further right. Players see it only while the GM has it Live; the GM always sees it, dimmed "Off air" otherwise.
 * Open with `COGViewerGaugeHUD.get().render({ force: true })`; it re-renders on `cogViewerGaugeChanged`.
 */
import { COGToolApp } from './tool-app.mjs';
import { replaceOrAppend } from './hud-mount.mjs';
import { getSingleton } from './singleton.mjs';
import { gaugeRaise } from '../utils/viewer-gauge/gauge-layout.mjs';
import { SYSTEM_PATH } from '../constants.mjs';
import { HIDEABLE_HUD_CLASS } from '../utils/effects/hud-visibility.mjs';
import { getViewerGauge, setViewerGauge, setViewerGaugeLive } from '../utils/viewer-gauge/gauge-state.mjs';
import {
  VIEWER_GAUGE_MIN,
  VIEWER_GAUGE_MAX,
  VIEWER_GAUGE_STEP,
  bandOf,
  isBuried,
  isSpike,
  needleDegrees,
  levelFromPoint,
  clampLevel,
  arcPath,
  viewerCountParts
} from '../utils/viewer-gauge/gauge-scale.mjs';

/** Elements the gauge must not cover; it rises above them when core's column runs under them on a narrow window. */
const AVOID_IDS = Object.freeze(['hotbar', 'cog-crawler-hotbar-hud']);
/** Milliseconds a resize or hotbar re-render settles before the gauge is re-fitted. */
const REFIT_DEBOUNCE_MS = 150;
/** Milliseconds the sidebar's collapse animation takes to move the hotbar, before the second fit. */
const SIDEBAR_SETTLE_MS = 400;

const DIAL = Object.freeze({ cx: 100, cy: 100, r: 80 });
/** The four coloured arcs, cold (left) to hot (right); the 95+ band shows as the needle's shake, not a fifth arc. */
const ARCS = Object.freeze([
  { from: 0, to: 25, cls: 'cog-vg-band-cold' },
  { from: 25, to: 50, cls: 'cog-vg-band-mid' },
  { from: 50, to: 75, cls: 'cog-vg-band-warm' },
  { from: 75, to: VIEWER_GAUGE_MAX, cls: 'cog-vg-band-hot' }
]);

const localize = (key) => globalThis.game?.i18n?.localize?.(key) ?? key;

/** The count as text: grouped digits, "31.6 billion", or the GM's "a bajillion". */
function countText(level, top) {
  const parts = viewerCountParts(level, top);
  if (parts.word) return localize('COG.ViewerGauge.Bajillion');
  if (parts.grouped !== undefined) return new Intl.NumberFormat(globalThis.game?.i18n?.lang || undefined).format(parts.grouped);
  return `${parts.mantissa} ${localize(`COG.ViewerGauge.Unit.${parts.unit}`)}`;
}

/** The band label and the count line for a level: what the HUD prints and what a drag previews. */
function describeLevel(level, top) {
  const band = bandOf(level);
  const bandLabel = localize(`COG.ViewerGauge.Band.${band.id}`);
  const count = globalThis.game?.i18n?.format?.('COG.ViewerGauge.Count', { count: countText(level, top) }) ?? countText(level, top);
  return { band, bandLabel, count };
}

/** Arrow keys move by one step (right and up = more viewers, the slider convention); Home and End jump to the ends. */
const KEY_LEVELS = Object.freeze({
  ArrowRight: (level) => level + VIEWER_GAUGE_STEP,
  ArrowUp: (level) => level + VIEWER_GAUGE_STEP,
  ArrowLeft: (level) => level - VIEWER_GAUGE_STEP,
  ArrowDown: (level) => level - VIEWER_GAUGE_STEP,
  Home: () => VIEWER_GAUGE_MIN,
  End: () => VIEWER_GAUGE_MAX
});

/** The dial's viewBox, to turn a pointer's screen position into dial coordinates. */
const VIEW_BOX = Object.freeze({ width: 200, height: 118 });

export class COGViewerGaugeHUD extends COGToolApp {
  static instance = null;

  static DEFAULT_OPTIONS = {
    id: 'cog-viewer-gauge',
    classes: ['cog-hud-overlay', HIDEABLE_HUD_CLASS, 'cog-viewer-gauge'],
    window: { frame: false, positioned: false, resizable: false, minimizable: false },
    actions: {
      toggleLive: COGViewerGaugeHUD.#onToggleLive
    }
  };

  static PARTS = {
    content: { template: `${SYSTEM_PATH}/templates/apps/viewer-gauge-hud.hbs` }
  };

  /** @returns {COGViewerGaugeHUD} */
  static get() {
    return getSingleton(COGViewerGaugeHUD);
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const { level, live, top } = getViewerGauge();
    const { band, bandLabel, count } = describeLevel(level, top);
    return Object.assign(context, {
      live,
      visible: context.isGM || live,
      level,
      degrees: needleDegrees(level),
      band: { id: band.id, label: bandLabel },
      count,
      buried: isBuried(level),
      arcs: ARCS.map(({ from, to, cls }) => ({ cls, d: arcPath(from, to, DIAL) })),
      endLabels: { left: localize('COG.ViewerGauge.EndLeft'), right: localize('COG.ViewerGauge.EndRight') },
      title: localize('COG.ViewerGauge.Title'),
      liveLabel: localize(live ? 'COG.ViewerGauge.Live' : 'COG.ViewerGauge.OffAir'),
      hint: context.isGM ? localize('COG.ViewerGauge.GmHint') : '',
      countHint: localize('COG.ViewerGauge.CountHint'),
      ariaText: `${bandLabel}, ${count}`
    });
  }

  /** Mount in core's right column (so it never covers the sidebar or chat pop-ups), else the interface layer. @override */
  async _insertElement(element, options = {}) {
    replaceOrAppend(element, (doc) => doc.getElementById('ui-right-column-1') || doc.getElementById('interface') || doc.body);
  }

  /** Raise the gauge (a bottom margin in core's column, so chat pop-ups ride up with it) until it clears the hotbar. */
  fitToLayout() {
    const element = this.element;
    const doc = globalThis.document;
    if (!element?.style || !doc) return;
    element.style.marginBottom = '';
    const box = element.getBoundingClientRect();
    const avoid = AVOID_IDS.map((id) => doc.getElementById(id)?.getBoundingClientRect?.());
    const raise = gaugeRaise({ gauge: box, avoid });
    if (raise > 0) element.style.marginBottom = `${raise}px`;
  }

  /**
   * Keep the gauge clear of the hotbar as the layout changes: window resize, the sidebar collapsing or opening (the
   * hotbar moves once its animation ends), and the hotbar re-rendering. Also brings the gauge back if core rebuilt its
   * column and dropped the element.
   */
  static watchLayout() {
    const refit = foundry.utils.debounce(() => {
      const hud = COGViewerGaugeHUD.get();
      if (hud.element?.isConnected === false) hud.render({ force: true });
      else hud.fitToLayout();
    }, REFIT_DEBOUNCE_MS);
    globalThis.addEventListener?.('resize', refit);
    Hooks.on('renderHotbar', refit);
    Hooks.on('collapseSidebar', () => {
      refit();
      globalThis.setTimeout?.(refit, SIDEBAR_SETTLE_MS);
    });
  }

  /** The level last drawn (for the spike flash), a drag in progress, and whether a key press should get focus back after the re-render. */
  #lastLevel = null;
  #drag = null;
  #refocus = false;

  /** A player's gauge while the GM is not Live takes no room at all. The GM's dial gets its controls. @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    this.element.hidden = !context.visible;
    this.fitToLayout();
    const frame = this.element.querySelector?.('.cog-vg');
    if (frame && this.#lastLevel !== null && isSpike(this.#lastLevel, context.level)) {
      frame.classList.add('is-spike');
      frame.addEventListener('animationend', () => frame.classList.remove('is-spike'), { once: true });
    }
    this.#lastLevel = context.level;
    this.#drag = null;
    const dial = frame?.querySelector('svg');
    if (!dial || !context.isGM) return;
    dial.addEventListener('pointerdown', (event) => this.#onPointerDown(event, dial));
    dial.addEventListener('pointermove', (event) => this.#onPointerMove(event, dial));
    dial.addEventListener('pointerup', (event) => this.#onPointerUp(event, dial));
    dial.addEventListener('pointercancel', () => this.#cancelDrag());
    dial.addEventListener('wheel', (event) => this.#onWheel(event));
    dial.addEventListener('keydown', (event) => this.#onKeyDown(event));
    if (this.#refocus) dial.focus?.();
    this.#refocus = false;
  }

  /** The level a pointer means: its screen position to dial coordinates, then the angle above the hub. */
  #levelAt(event, dial) {
    const rect = dial.getBoundingClientRect();
    const x = ((event.clientX - rect.left) * VIEW_BOX.width) / (rect.width || VIEW_BOX.width);
    const y = ((event.clientY - rect.top) * VIEW_BOX.height) / (rect.height || VIEW_BOX.height);
    return levelFromPoint({ x, y }, DIAL);
  }

  /** Show a level on the open dial without writing it: needle, ARIA values, band word and count. */
  #preview(level) {
    const frame = this.element.querySelector('.cog-vg');
    const { bandLabel, count } = describeLevel(level, getViewerGauge().top);
    frame.classList.add('is-dragging');
    frame.classList.toggle('is-buried', isBuried(level));
    frame.style.setProperty('--cog-vg-level', String(level));
    const dial = frame.querySelector('svg');
    dial.setAttribute('aria-valuenow', String(level));
    dial.setAttribute('aria-valuetext', `${bandLabel}, ${count}`);
    frame.querySelector('.cog-vg-band-label').textContent = bandLabel;
    frame.querySelector('.cog-vg-count').textContent = count;
  }

  #onPointerDown(event, dial) {
    if (event.button !== undefined && event.button !== 0) return;
    dial.setPointerCapture?.(event.pointerId);
    this.#drag = { level: this.#levelAt(event, dial) };
    this.#preview(this.#drag.level);
  }

  #onPointerMove(event, dial) {
    if (!this.#drag) return;
    this.#drag.level = this.#levelAt(event, dial);
    this.#preview(this.#drag.level);
  }

  /** One write per gesture: the level the pointer was released at. */
  async #onPointerUp(event, dial) {
    if (!this.#drag) return;
    const { level } = this.#drag;
    this.#drag = null;
    dial.releasePointerCapture?.(event.pointerId);
    const before = getViewerGauge().level;
    await setViewerGauge(level);
    // Released where it already was: no setting changed, so nothing re-rendered; drop the preview.
    if (before === clampLevel(level)) await this.render({ force: true });
  }

  #cancelDrag() {
    if (!this.#drag) return;
    this.#drag = null;
    this.render({ force: true });
  }

  async #step(level) {
    this.#refocus = true;
    await setViewerGauge(clampLevel(level));
  }

  /** Wheel up = more viewers, one step a notch. */
  #onWheel(event) {
    event.preventDefault?.();
    if (!event.deltaY) return;
    const { level } = getViewerGauge();
    return this.#step(level + (event.deltaY < 0 ? VIEWER_GAUGE_STEP : -VIEWER_GAUGE_STEP));
  }

  #onKeyDown(event) {
    const next = KEY_LEVELS[event.key];
    if (!next) return;
    event.preventDefault?.();
    return this.#step(next(getViewerGauge().level));
  }

  static async #onToggleLive() {
    await setViewerGaugeLive(!getViewerGauge().live);
  }
}
