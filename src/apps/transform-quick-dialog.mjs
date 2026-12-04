/**
 * The GM "Transform..." dialog: pick targets (selected tokens and the party), a form race, a cure window and Secret,
 * then `transformNow` builds, lands and changes each one. Opened from the Session Manager Secrets tab.
 */
import { COGToolApp } from './tool-app.mjs';
import { SYSTEM_PATH } from '../constants.mjs';
import { formRaceGroups } from '../sheets/item/context-transform.mjs';
import { CURE_WINDOWS } from '../utils/character/transform-rules.mjs';
import { transformNow, QUICK_CURE_WINDOW } from '../documents/actor/transform-quick.mjs';
import { transformText } from '../utils/character/transform-text.mjs';

const TPL = `${SYSTEM_PATH}/templates/apps/transform-quick`;

/** The actors the dialog can target: selected tokens first, then the party's crawlers (each once). */
function transformTargets() {
  const out = new Map();
  for (const token of globalThis.canvas?.tokens?.controlled ?? []) {
    if (token?.actor) out.set(token.actor.uuid, { actor: token.actor, selected: true });
  }
  for (const actor of globalThis.game?.actors ?? []) {
    if (actor?.type === 'crawler' && actor.hasPlayerOwner && !out.has(actor.uuid)) out.set(actor.uuid, { actor, selected: false });
  }
  return [...out.values()];
}

export class COGTransformDialog extends COGToolApp {
  static DEFAULT_OPTIONS = {
    id: 'cog-transform-quick',
    classes: ['cog-sheet-window', 'cog-transform-quick-window'],
    window: { title: 'COG.TransformQuick.Title', icon: 'fa-solid fa-masks-theater', resizable: false },
    position: { width: 440, height: 'auto' },
    actions: {
      toggleTarget: COGTransformDialog.#onToggleTarget,
      setRace: COGTransformDialog.#onSetRace,
      setCurable: COGTransformDialog.#onSetCurable,
      setSecret: COGTransformDialog.#onSetSecret,
      applyTransform: COGTransformDialog.#onApply,
      cancelTransform: COGTransformDialog.#onCancel
    }
  };

  static PARTS = { body: { template: `${TPL}/dialog.hbs`, scrollable: [''] } };

  /** The actors the dialog offers (selected tokens, then party crawlers). */
  static targets() { return transformTargets(); }

  constructor(options = {}) {
    super(options);
    this.onDone = options.onDone;
    this.targets = transformTargets();
    this.selectedUuids = new Set(this.targets.filter((t) => t.selected).map((t) => t.actor.uuid));
    this.race = '';
    this.curable = QUICK_CURE_WINDOW;
    this.secret = false;
  }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.targets = this.targets.map(({ actor }) => ({ uuid: actor.uuid, name: actor.name, checked: this.selectedUuids.has(actor.uuid) }));
    context.hasTargets = context.targets.length > 0;
    context.raceGroups = formRaceGroups().map((g) => ({ label: g.label, options: g.options.map((o) => ({ ...o, selected: o.value === this.race })) }));
    context.curableOptions = Object.values(CURE_WINDOWS).map((w) => ({ value: w.id, label: w.label, selected: w.id === this.curable }));
    context.secret = this.secret;
    context.canApply = Boolean(this.race) && this.selectedUuids.size > 0;
    return context;
  }

  static async #onToggleTarget(event, target) {
    const uuid = target.dataset.uuid;
    if (target.checked) this.selectedUuids.add(uuid);
    else this.selectedUuids.delete(uuid);
    await this.render();
  }

  static async #onSetRace(event, target) {
    this.race = target.value;
    await this.render();
  }

  static async #onSetCurable(event, target) {
    this.curable = target.value;
  }

  static async #onSetSecret(event, target) {
    this.secret = target.checked;
  }

  static async #onApply() {
    const actors = this.targets.map((t) => t.actor).filter((a) => this.selectedUuids.has(a.uuid));
    const results = await transformNow(actors, { race: this.race, curable: this.curable, secret: this.secret });
    const changed = results.filter((r) => r.changed).length;
    const held = results.filter((r) => r.held).length;
    globalThis.ui?.notifications?.info?.(transformText('COG.TransformQuick.Done', { changed, held }));
    await this.close();
    this.onDone?.();
  }

  static async #onCancel() {
    await this.close();
  }
}
