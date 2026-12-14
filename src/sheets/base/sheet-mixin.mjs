/**
 * Shared ApplicationV2 sheet behaviour for actor and item sheets.
 *
 * Targets Foundry v14 semantics (static TABS via COGWindowMixin, _onDropItem(event, item),
 * the editImage action).
 *
 * Controls are wired through three attributes, all resolved against the same `options.actions`
 * table with the `(event, target)` signature:
 *   data-action="x"         click   (dispatched by Foundry core)
 *   data-change-action="x"  change  (no form submit)
 *   data-input-action="x"   input   (live, DOM-only handlers)
 * Controls without a `name` never trigger a form submit (CONTRIBUTING §5).
 * Resize, focus and open-block behaviour comes from {@link COGWindowMixin}, shared with the tool apps.
 */
import { onEditImage } from './edit-image.mjs';
import { bindDocumentDrops, resolveDropDocument } from '../item/drop-routing.mjs';
import { buildItemProvenanceContext } from '../../utils/ui/item-provenance.mjs';
import { sourceBadge } from '../../utils/content-source.mjs';
import { noBookTextReason } from '../../sourcery/redacted.mjs';
import { COGWindowMixin } from '../../apps/window-mixin.mjs';
import { COGAuthorshipApp } from '../../apps/authorship-dialog.mjs';

/** Header control "Authorship…" (GM): opens the dialog that sets who wrote this document's words. */
function onEditAuthorship() {
  if (!globalThis.game?.user?.isGM) return undefined;
  return COGAuthorshipApp.open({ document: this.document });
}

/**
 * @param {typeof foundry.applications.api.DocumentSheetV2} Base HandlebarsApplicationMixin(ActorSheetV2 | ItemSheetV2)
 */
export const COGSheetMixin = (Base) => class COGSheet extends COGWindowMixin(Base) {
  static DEFAULT_OPTIONS = {
    // Arrays concatenate down the chain: subclasses add only their own.
    classes: ['cog-sheet-window', 'cog-sheet'],
    form: { submitOnChange: true, closeOnSubmit: false },
    window: {
      resizable: true,
      // 7.16e: "Authorship…" (GM only; `_getHeaderControls` drops it for anyone else)
      controls: [{ icon: 'fa-solid fa-feather', label: 'COG.Authorship.Control', action: 'editAuthorship' }]
    },
    actions: { editImage: onEditImage, editAuthorship: onEditAuthorship }
  };

  /**
   * Header controls with the GM-only "Authorship…" kept for a GM and dropped for a player. A sheet that declares its own
   * `window.controls` (the crawler's "Save to PDF") may replace this class's array on merge, so the control is added
   * when it is missing.
   * @override
   */
  _getHeaderControls() {
    const controls = (super._getHeaderControls?.() ?? []).filter((c) => c.action !== 'editAuthorship');
    if (globalThis.game?.user?.isGM) controls.push(...COGSheet.DEFAULT_OPTIONS.window.controls);
    return controls;
  }

  static DRAG_DROP = [{ dragSelector: '.draggable', dropSelector: null }];

  /** Overridden by each base: true when Foundry core binds DragDrop and calls our overridden methods. */
  get _coreHandlesDragDrop() { return false; }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.editable ??= this.isEditable;
    context.rootId ??= this.id;
    context.isGM = Boolean(globalThis.game?.user?.isGM);
    const reason = noBookTextReason(this.document);
    const i18n = globalThis.game?.i18n;
    const tooltipKey = { unresolved: 'Unresolved', partial: 'Partial', redacted: 'Redacted' }[reason];
    context.noBookText = reason
      ? { label: i18n?.localize(reason === 'partial' ? 'COG.NoBookText.PartialBadge' : 'COG.NoBookText.Badge') ?? (reason === 'partial' ? '[PART BOOK TEXT]' : '[NO BOOK TEXT]'), tooltip: i18n?.localize(`COG.NoBookText.${tooltipKey}`) ?? reason }
      : null;
    buildItemProvenanceContext(context, this.document);
    context.sourceBadge = this.document?.documentName === 'Actor' ? sourceBadge(this.document) : null;
    return context;
  }

  /** @override */
  async _preparePartContext(partId, context, options) {
    context = await super._preparePartContext(partId, context, options);
    context.tab = context.tabs?.[partId] ?? null;
    return context;
  }

  /* -------------------------------------------- */
  /*  Click / change / input dispatch             */
  /* -------------------------------------------- */

  /** @override */
  _onChangeForm(formConfig, event) {
    const target = event?.target;
    const actionEl = target?.closest?.('[data-change-action]');
    if (actionEl) return this._dispatchAction(actionEl.dataset.changeAction, event, actionEl);
    // Unnamed controls never submit the form.
    if (!target?.name) return;
    return super._onChangeForm(formConfig, event);
  }

  /** @override */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    this.element.addEventListener('input', (event) => this._onDelegatedInput(event));
  }

  /** Route an `input` event from a `[data-input-action]` control. */
  _onDelegatedInput(event) {
    const actionEl = event?.target?.closest?.('[data-input-action]');
    if (actionEl) this._dispatchAction(actionEl.dataset.inputAction, event, actionEl);
  }

  /**
   * Run a named entry of `options.actions` with `this` bound to the sheet.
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

  /* -------------------------------------------- */
  /*  Drag and drop                               */
  /* -------------------------------------------- */

  /** @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    if (this._coreHandlesDragDrop) return;
    // The root element persists across renders; bound once per element.
    bindDocumentDrops(this);
  }

  _canDragStart(selector) { return this.isEditable; }

  _canDragDrop(selector) { return this.isEditable; }

  _onDragOver(event) {}

  async _onDragStart(event) {}

  /** Return false to abort a drop. */
  _preDropData(event, data) { return true; }

  /**
   * Handle dropped data on the sheet.
   * @override
   */
  async _onDrop(event) {
    const doc = await resolveDropDocument(event, (data) => this._preDropData(event, data));
    if (doc === undefined) return undefined;
    if (!doc) return null;
    return this._onDropDocument(event, doc);
  }

  async _onDropDocument(event, doc) {
    switch (doc.documentName) {
      case 'Item': return this._onDropItem(event, doc);
      case 'Actor': return this._onDropActor(event, doc);
      case 'ActiveEffect': return this._onDropActiveEffect(event, doc);
      case 'Folder': return this._onDropFolder(event, doc);
      default: return null;
    }
  }

  async _onDropItem(event, item) { return null; }

  async _onDropActor(event, actor) { return null; }

  async _onDropActiveEffect(event, effect) { return null; }

  async _onDropFolder(event, folder) { return null; }
};
