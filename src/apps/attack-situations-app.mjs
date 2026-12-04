/**
 * Attack Situations window (GM): set cover, weather, ground, high ground, Unseen and a Light band on the scene or on the
 * selected tokens, and see and clear what is in force. Every write goes through `situation-marks.mjs`; the data the
 * window shows is `situation-panel.mjs`. Opened from the Token HUD, the scene controls and `game.cog.situations.open`.
 */
import { COGToolApp } from './tool-app.mjs';
import { SYSTEM_PATH } from '../constants.mjs';
import { MARK_KINDS } from '../data/rules/attack-situation-rules.mjs';
import { setMark, clearMark, clearMarks } from '../utils/attack/situation-marks.mjs';
import { situationPanel, markFor, lineKey } from '../utils/attack/situation-panel.mjs';
import { attackText } from '../utils/attack/attack-text.mjs';

const SCENE = 'scene';

export class COGAttackSituationsApp extends COGToolApp {
  static DEFAULT_OPTIONS = {
    id: 'cog-attack-situations',
    classes: ['cog-sheet-window', 'cog-attack-situations-window'],
    window: { title: 'COG.AttackSituation.Window.Title', icon: 'fa-solid fa-shield-halved', resizable: true },
    position: { width: 420, height: 'auto' },
    actions: {
      toggleLine: COGAttackSituationsApp.#onToggleLine,
      setLifetime: COGAttackSituationsApp.#onSetLifetime,
      setLight: COGAttackSituationsApp.#onSetLight,
      clearOne: COGAttackSituationsApp.#onClearOne,
      clearAll: COGAttackSituationsApp.#onClearAll
    }
  };

  static PARTS = {
    body: { template: `${SYSTEM_PATH}/templates/apps/attack-situations.hbs`, scrollable: [''] }
  };

  /**
   * Open the window for a scene and tokens, replacing an open one so it never shows stale tokens. GM only: a player's call warns and opens nothing.
   * @param {{ scene?: object, tokens?: object[] }} [options] the scene (default: the viewed one) and TokenDocuments (default: the controlled tokens)
   * @returns {Promise<COGAttackSituationsApp|null>}
   */
  static async open(options = {}) {
    if (!globalThis.game?.user?.isGM) {
      globalThis.ui?.notifications?.warn?.(attackText('COG.AttackSituation.GmOnly'));
      return null;
    }
    const existing = foundry.applications.instances.get(this.DEFAULT_OPTIONS.id);
    if (existing instanceof this) await existing.close();
    return new this(options).render({ force: true });
  }

  constructor(options = {}) {
    super(options);
    const controlled = (globalThis.canvas?.tokens?.controlled ?? []).map((t) => t.document ?? t);
    this.tokens = (options.tokens ?? controlled).map((t) => t?.document ?? t).filter(Boolean);
    this.scene = options.scene ?? this.tokens[0]?.parent ?? globalThis.canvas?.scene ?? globalThis.game?.scenes?.viewed ?? null;
    /** The lifetimes the GM picked, by `<scope>:<lineKey>`; a line with none uses its marks' lifetime or the default. */
    this.picked = {};
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const panel = situationPanel({ scene: this.scene, tokens: this.tokens, picked: this.picked });
    context.hasScene = Boolean(panel.scene);
    context.scene = panel.scene;
    context.sceneHeading = panel.scene ? attackText('COG.AttackSituation.Window.SceneHeading', { name: panel.scene.name }) : '';
    context.tokens = panel.tokens;
    context.tokensHeading = panel.tokens ? attackText('COG.AttackSituation.Window.TokensHeading', { count: panel.tokens.count }) : '';
    context.inForce = panel.inForce;
    context.hasInForce = panel.inForce.length > 0;
    context.text = Object.fromEntries(['NoScene', 'NoTokens', 'InForce', 'NothingInForce', 'ClearAll', 'Clear', 'LightHeading', 'Lasts']
      .map((key) => [key, attackText(`COG.AttackSituation.Window.${key}`)]));
    return context;
  }

  /** @override */
  async _onRender(context, options) {
    await super._onRender?.(context, options);
    // The mixed state of a tick across several tokens: HTML has no attribute for it
    for (const box of this.element?.querySelectorAll?.('input[data-mixed]') ?? []) box.indeterminate = true;
  }

  /** The documents a scope writes to. */
  #docs(scope) {
    return scope === SCENE ? [this.scene].filter(Boolean) : this.tokens;
  }

  /** The lifetime to write: the GM's pick, or undefined so `setMark` applies its default. */
  #until(scope, kind, tag) {
    return this.picked[`${scope}:${lineKey(kind, tag)}`];
  }

  static async #onToggleLine(event, target) {
    const { scope, kind, tag } = target.dataset;
    for (const doc of this.#docs(scope)) {
      if (target.checked) await setMark(doc, { kind, tag, until: this.#until(scope, kind, tag) });
      else await clearMark(doc, { kind, tag });
    }
    await this.render();
  }

  static async #onSetLifetime(event, target) {
    const { scope, kind, tag } = target.dataset;
    this.picked[`${scope}:${lineKey(kind, tag)}`] = target.value;
    // A line already set takes the new lifetime at once
    for (const doc of this.#docs(scope)) {
      const mark = markFor(doc, kind, tag);
      if (mark) await setMark(doc, { kind, tag, band: mark.band, until: target.value });
    }
    await this.render();
  }

  static async #onSetLight(event, target) {
    const scope = target.dataset.scope;
    const band = target.value;
    if (band === 'mixed') return;
    for (const doc of this.#docs(scope)) {
      if (band) await setMark(doc, { kind: MARK_KINDS.light, band, until: this.#until(scope, MARK_KINDS.light) });
      else await clearMark(doc, { kind: MARK_KINDS.light });
    }
    await this.render();
  }

  /** The scene, or one of its tokens, by the id the in-force list carries. */
  #docById(id) {
    return id === SCENE ? this.scene : this.scene?.tokens?.get?.(id) ?? null;
  }

  static async #onClearOne(event, target) {
    const doc = this.#docById(target.dataset.docId);
    if (doc) await clearMark(doc, { kind: target.dataset.kind, tag: target.dataset.tag || undefined });
    await this.render();
  }

  static async #onClearAll() {
    const ids = new Set(situationPanel({ scene: this.scene }).inForce.map((row) => row.docId));
    for (const id of ids) {
      const doc = this.#docById(id);
      if (doc) await clearMarks(doc);
    }
    await this.render();
  }
}
