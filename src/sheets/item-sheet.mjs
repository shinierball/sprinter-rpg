/**
 * Sprinter RPG item sheet (ApplicationV2).
 *
 * One PART per area: `header`, one body part chosen by the item's type (`ITEM_TYPE_PART`), `modifiers`
 * (the generic row editor, when the schema has modifier arrays), `interrupt` and `tags`. Parts, context builders, actions,
 * drop routing, catalogs and submit transforms live in `src/sheets/item/`.
 */
import { COGItemSheetV2 } from './base/item-sheet-v2.mjs';
import { untouchedFieldNames } from './base/untouched-controls.mjs';
import { ITEM_TYPE_PART } from '../data/item-type-parts.mjs';
import { ITEM_FRAME_PARTS, ITEM_PART_TEMPLATES, MASKED_DEBUFF_PART, itemPartIds } from './item/parts.mjs';
import { debuffView } from '../utils/effects/debuff-mask.mjs';
import { ITEM_CONTEXT_BUILDERS, prepareItemContext } from './item/prepare-context.mjs';
import { ITEM_EDIT_ACTIONS } from './item/actions.mjs';
import { USE_ACTIONS } from './item/actions-use.mjs';
import { CONTAINER_ACTIONS } from './item/actions-container.mjs';
import { dropActorOnItem, dropDocumentOnItem, dropItemOnItem } from './item/drop-routing.mjs';
import { processItemFormData } from './item/form-data.mjs';
import { bindCustomEntryEnter } from './item/custom-entry.mjs';
import { bindTagEntry } from './item/actions-tags.mjs';
import { canManageTable } from './item/actions-blueprint.mjs';
import { dropOnRecipeBook, recipeDragData } from './item/actions-recipe-book.mjs';
import { isRecipeBookType } from '../models/items/loot-model.mjs';
import { watchRecipeReader } from '../apps/recipe-app/reader-watch.mjs';
import { setItemEquipped, takeEquipTurnedOn } from '../documents/item/enchantments.mjs';
import { noteRecipesSeen } from '../documents/item/recipe-seen.mjs';

export class COGItemSheet extends COGItemSheetV2 {
  #readerWatch = null;

  static DEFAULT_OPTIONS = {
    classes: ['item'],
    position: { width: 580, height: 640 },
    actions: { ...ITEM_EDIT_ACTIONS, ...USE_ACTIONS, ...CONTAINER_ACTIONS }
  };

  /** Body part for each item type (the `item.type` enum; sponsor has the traits part). */
  static TYPE_PART = ITEM_TYPE_PART;

  /** Parts every item renders around its body part (`modifiers` only when the item's schema has a modifier row array). */
  static FRAME_PARTS = ITEM_FRAME_PARTS;

  static PARTS = ITEM_PART_TEMPLATES;

  /** Type-specific context, keyed by `item.type`, run after the shared context. */
  static CONTEXT_BUILDERS = ITEM_CONTEXT_BUILDERS;

  /** The part ids this item renders, in order. */
  get itemParts() {
    return itemPartIds(this.item, globalThis.game?.user);
  }

  /** What this viewer is shown of a debuff the GM hid (`masked: true`), else the item's own values. */
  get #debuffView() {
    return this.item?.type === 'debuff' ? debuffView(this.item, globalThis.game?.user) : null;
  }

  /** @override A debuff hidden from this viewer is titled with its stand-in name. */
  get title() {
    const view = this.#debuffView;
    return view?.masked ? view.name : super.title;
  }

  /** @override Render only the frame parts and the body part for this item's type. */
  _configureRenderOptions(options) {
    super._configureRenderOptions(options);
    const allowed = this.itemParts;
    // When the debuff has just been hidden or shown, the part set changes: draw every part of the new set
    const masked = allowed[0] === MASKED_DEBUFF_PART;
    const flipped = this._maskedWhenRendered !== undefined && this._maskedWhenRendered !== masked;
    this._maskedWhenRendered = masked;
    const requested = !flipped && Array.isArray(options.parts) ? options.parts : allowed;
    options.parts = allowed.filter((id) => requested.includes(id));
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const view = this.#debuffView;
    if (view?.masked) return { ...context, maskedView: view };
    return prepareItemContext(context, this.item, { rowPreview: this._rowPreview, requirementsOpen: this._requirementsOpen, rankBreaksOpen: this._rankBreaksOpen });
  }

  /** @override A space's occupant cannot edit its table, but can still buy a tier or apply a coupon with their own crawler. */
  async _onRender(context, options) {
    await super._onRender(context, options);
    this.#watchReader(context?.recipeBook?.watchReader === true);
    noteRecipesSeen(this.item, context?.recipeBook?.recordSeen, globalThis.game?.user?.character);
    // A part left over from before the debuff was hidden (or shown) is not part of this view any more
    const shown = new Set(this.itemParts);
    for (const el of this.element?.querySelectorAll?.('[data-application-part]') ?? []) {
      if (!shown.has(el.dataset.applicationPart)) el.remove();
    }
    if (this.isEditable || !canManageTable(this.item)) return;
    for (const action of ['buyTableTier', 'applyTableCoupon']) {
      for (const button of this.element?.querySelectorAll?.(`[data-action="${action}"]`) ?? []) button.disabled = false;
    }
  }

  /** A recipe book with a Skill-gated recipe redraws when its reader's Skills change; any other render stops the watch. */
  #watchReader(wanted) {
    if (!wanted) { this.#stopReaderWatch(); return; }
    this.#readerWatch ??= watchRecipeReader({ reader: () => globalThis.game?.user?.character ?? null, onChange: () => this.render() });
  }

  #stopReaderWatch() {
    this.#readerWatch?.();
    this.#readerWatch = null;
  }

  /** @override */
  async _onClose(options) {
    this.#stopReaderWatch();
    return super._onClose?.(options);
  }

  /** @override Pressing Enter in the new-tag input adds the tag, and in a typed-entry box presses its "+ Add". */
  async _attachPartListeners(partId, htmlElement, options) {
    await super._attachPartListeners(partId, htmlElement, options);
    bindCustomEntryEnter(htmlElement);
    if (partId === 'tags') bindTagEntry(htmlElement, () => this.item, () => this.isEditable);
  }

  /** @override Only fields the user changed are saved; row tables, comma lists and rank breaks are normalised; players cannot set `system.value`. */
  _processFormData(event, form, formData, ...rest) {
    const object = { ...formData.object };
    for (const name of untouchedFieldNames(form, event)) delete object[name];
    const data = super._processFormData(event, form, { ...formData, object }, ...rest);
    return processItemFormData(this.item, data, {
      isGM: Boolean(globalThis.game?.user?.isGM)
    });
  }

  /** @override Ticking Equipped on an owned item asks the equip gates (broken, rival, body fit) after the rest of the form is saved. */
  async _processSubmitData(event, form, submitData, options) {
    const equipAfter = takeEquipTurnedOn(this.item, submitData);
    const result = await super._processSubmitData(event, form, submitData, options);
    if (equipAfter && !(await setItemEquipped(this.item, true))) this.render();
    return result;
  }

  /** @override A recipe row dragged by its picture carries `{ sprinterRecipe: { bookUuid, recipeId } }`; any other drag is the base's. */
  async _onDragStart(event) {
    const data = recipeDragData(this.item, event);
    if (!data) return super._onDragStart(event);
    event.dataTransfer.setData('text/plain', JSON.stringify(data));
    return undefined;
  }

  /** @override A recipe or a loose blueprint dropped on a recipe book is copied in; every other drop takes the usual routing. */
  async _onDrop(event) {
    if (this.item.type === 'loot' && isRecipeBookType(this.item.system?.lootType)) {
      const handled = await dropOnRecipeBook(this.item, event, { editable: this.isEditable });
      if (handled !== undefined) return handled;
    }
    return super._onDrop(event);
  }

  /** @override An Item dropped on this item (gear bonus rows, loot box rows, reward boxes, deity gifts, blueprint output). */
  async _onDropItem(event, item) {
    return dropItemOnItem(this.item, item, { editable: this.isEditable, zone: event?.target?.closest?.('[data-deity-drop]')?.dataset?.deityDrop });
  }

  /** @override An Actor dropped on a patron item is the person the patron is (`system.actorUuid`). */
  async _onDropActor(event, actor) {
    return dropActorOnItem(this.item, actor, { editable: this.isEditable });
  }

  /** @override A RollTable dropped on a loot box becomes a `table` row; everything else keeps the base routing. */
  async _onDropDocument(event, doc) {
    const handled = await dropDocumentOnItem(this.item, doc, { editable: this.isEditable });
    return handled === undefined ? super._onDropDocument(event, doc) : handled;
  }
}
