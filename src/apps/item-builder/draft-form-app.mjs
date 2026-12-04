/**
 * Sprinter RPG: the base of a window that edits a draft host (`ItemDraftHost`) with the item sheet's own parts and
 * edit actions: the sheet-shaped handles, document drops anywhere on the form, and the submit-on-change trio. The
 * subclass sets `this.host`, supplies its edit actions and tag entry, and owns its parts, pages and what the draft
 * becomes. This module imports no item sheet action module, so it joins no import cycle. It is a class, not a mixin
 * object, so `_onChangeForm` can call `super`.
 */
import { COGToolApp } from '../tool-app.mjs';
import { processItemFormData } from '../../sheets/item/form-data.mjs';
import { bindCustomEntryEnter } from '../../sheets/item/custom-entry.mjs';
import { dropActorOnItem, dropDocumentOnItem, dropItemOnItem, bindDocumentDrops, resolveDropDocument } from '../../sheets/item/drop-routing.mjs';

export class COGDraftFormApp extends COGToolApp {
  /** Drops land anywhere on the form (`bindDocumentDrops` reads this). */
  static DRAG_DROP = [{ dragSelector: null, dropSelector: null }];

  /** The draft being edited; the subclass sets it. @type {object|null} */
  host = null;

  /** The sheet-shaped handles the shared actions read. */
  get item() { return this.host; }

  get document() { return this.host; }

  get isEditable() { return true; }

  /** @override Enter in a typed-entry box (a custom Skill) presses its "+ Add". */
  async _attachPartListeners(partId, htmlElement, options) {
    await super._attachPartListeners(partId, htmlElement, options);
    bindCustomEntryEnter(htmlElement);
  }

  /** @override Document drops land anywhere on the form. */
  async _onRender(context, options) {
    await super._onRender(context, options);
    bindDocumentDrops(this);
  }

  _canDragStart() { return false; }

  _canDragDrop() { return Boolean(this.host); }

  _onDragOver() {}

  _onDragStart() {}

  /** A dropped document is routed as the item sheet routes it, over the draft. */
  async _onDrop(event) {
    if (!this.host) return undefined;
    const doc = await resolveDropDocument(event);
    if (doc === undefined) return undefined;
    if (!doc) return null;
    return this._onDropDocument(event, doc);
  }

  async _onDropDocument(event, doc) {
    const handled = await dropDocumentOnItem(this.host, doc, { editable: true });
    if (handled !== undefined) return handled;
    if (doc.documentName === 'Item') return this._onDropItem(event, doc);
    if (doc.documentName === 'Actor') return this._onDropActor(event, doc);
    return null;
  }

  async _onDropItem(event, item) {
    return dropItemOnItem(this.host, item, { editable: true, zone: event?.target?.closest?.('[data-deity-drop]')?.dataset?.deityDrop });
  }

  async _onDropActor(event, actor) {
    return dropActorOnItem(this.host, actor, { editable: true });
  }

  /** @override A named control edits the draft, as the item sheet's submit-on-change does; the rest are change actions. */
  async _onChangeForm(formConfig, event) {
    const target = event?.target;
    if (target?.closest?.('[data-change-action]')) return super._onChangeForm(formConfig, event);
    if (!target?.getAttribute?.('name') || !this.host) return undefined;
    const object = {};
    for (const el of this.element.querySelectorAll('[name]')) {
      if (el.hasAttribute('disabled')) continue;
      const type = (el.getAttribute('type') ?? '').toLowerCase();
      const name = el.getAttribute('name');
      if (type === 'radio') { if (el.checked) object[name] = el.value; continue; }
      if (type === 'checkbox') { object[name] = Boolean(el.checked); continue; }
      object[name] = type === 'number' ? (el.value === '' ? null : Number(el.value)) : el.value;
    }
    const data = await this._prepareSubmitData(event, this.element, { object });
    return this._processSubmitData(event, this.element, data);
  }

  /** The submitted controls as an update of the draft (rows merged and lists split as the item sheet does). */
  async _prepareSubmitData(event, form, formData) {
    const data = globalThis.foundry.utils.expandObject(formData?.object ?? {});
    return processItemFormData(this.host, data, { isGM: Boolean(globalThis.game?.user?.isGM) });
  }

  /** Write the submitted controls into the draft. */
  async _processSubmitData(event, form, submitData) {
    await this.host.update(submitData);
  }
}
