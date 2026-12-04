/**
 * The advanced item builder's draft: an item-shaped host (the contract of `src/sheets/item/row-host.mjs`) over an
 * unsaved Item with no parent, so the sheet's partials and actions run against it unchanged. Nothing is created from
 * here: the window turns the draft into a spec and hands it to `createFromSpec`.
 *
 * The draft is a real Item, not a standalone model: a DataModel's parent must be a DataModel, and a model prepared in
 * place keeps stale derived values (a spell's `modifiedRank`). `update` writes the source and calls the document's
 * `reset()`, which rebuilds `system` from source and runs the full preparation, so derived state is computed afresh.
 */
import { startItemDraft } from '../../data/builders/item-builder-pages.mjs';
import { DEFAULT_NAMES, payloadDocumentType } from '../../data/builders/item-payload.mjs';
import { RUNTIME_ONLY_SYSTEM_KEYS } from '../../models/items/base-item-model.mjs';

export class ItemDraftHost {
  /**
   * @param {string} createType a document type, or the `weapon` pseudo-type
   * @param {object} [seed] a partial spec (`{ name, img, system, folder, flags }`)
   * @param {{ onChange?: Function }} [options] `onChange` runs after every update (the window re-renders)
   */
  constructor(createType, seed = {}, { onChange = null } = {}) {
    const draft = startItemDraft(createType, seed);
    const docType = payloadDocumentType(createType);
    const { name, img, system, type, ...rest } = draft;
    /** An unsaved Item's name may not be blank, so the document carries this until the creator types one. */
    this.placeholder = DEFAULT_NAMES[createType] ?? DEFAULT_NAMES[docType] ?? 'New Item';
    this.name = String(name ?? '');
    this._rest = rest;
    this.createType = createType;
    this.document = new globalThis.CONFIG.Item.documentClass({
      name: this.name.trim() ? this.name : this.placeholder,
      type: docType,
      ...(img ? { img: String(img) } : {}),
      system
    });
    this.id = 'item-draft';
    this.uuid = '';
    this.documentName = 'Item';
    this.actor = null;
    this.parent = null;
    this.pack = null;
    this.isOwner = true;
    this._onChange = onChange;
  }

  get type() { return this.document.type; }
  get img() { return this.document.img; }
  get system() { return this.document.system; }
  get flags() { return this.document.flags; }
  get allTags() { return this.document.allTags; }

  /** The draft as a document-shaped object; `name` is the typed one (possibly blank). */
  toObject() {
    return { ...this.document.toObject(), _id: this.id, name: this.name };
  }

  /**
   * The draft as the spec `createFromSpec(createType, spec)` takes: the seed's other keys (`folder`, `flags`), a name
   * only when one was typed, the picture when set, and `system` in full without its runtime-only keys.
   */
  toSpec() {
    const { img, system, flags } = this.document.toObject();
    const source = { ...system };
    for (const key of RUNTIME_ONLY_SYSTEM_KEYS) delete source[key];
    const keptFlags = { ...(this._rest.flags ?? {}), ...(flags ?? {}) };
    return {
      ...this._rest,
      ...(Object.keys(keptFlags).length ? { flags: keptFlags } : {}),
      ...(this.name.trim() ? { name: this.name } : {}),
      ...(img ? { img } : {}),
      system: source
    };
  }

  /**
   * Apply changes the way `Document#update` takes them: dotted paths (`system.tags`, `name`) or a nested `system`.
   * @param {object} changes
   * @returns {Promise<ItemDraftHost>}
   */
  async update(changes = {}) {
    const next = { ...changes };
    if (Object.hasOwn(next, 'name')) {
      this.name = String(next.name ?? '');
      next.name = this.name.trim() ? this.name : this.placeholder;
    }
    this.document.updateSource(next);
    this.document.reset();
    await this._onChange?.(this);
    return this;
  }
}
