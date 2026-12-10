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
import { setPath } from '../../utils/set-path.mjs';

export class ItemDraftHost {
  /**
   * @param {string} createType a document type, or the `weapon` pseudo-type
   * @param {object} [seed] a partial spec (`{ name, img, system, folder, flags }`)
   * @param {{ onChange?: Function, placeholder?: string }} [options] `onChange` runs after every update (the window re-renders);
   *   `placeholder` is the name the draft carries until one is typed (the suggestion a window handed over; the type's default when absent)
   */
  constructor(createType, seed = {}, { onChange = null, placeholder = '' } = {}) {
    const draft = startItemDraft(createType, seed);
    const docType = payloadDocumentType(createType);
    const { name, img, system, type, ...rest } = draft;
    /** An unsaved Item's name may not be blank, so the document carries this until the creator types one. */
    this.placeholder = String(placeholder ?? '').trim() || (DEFAULT_NAMES[createType] ?? DEFAULT_NAMES[docType] ?? 'New Item');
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
    /** An unsaved draft: whoever drafts it may fill it (a loot box's prizes), as the GM may fill a stored one. */
    this.isDraft = true;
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
    this.document.updateSource(this.#wholeArrays(next));
    this.document.reset();
    await this._onChange?.(this);
    return this;
  }

  /**
   * Foundry's `ArrayField` replaces a whole array when a change steps into it by index (`system.rows.1.dice` leaves only the
   * entry it names), so a change on one row is turned into the array with that row changed: every other row, and the rest of
   * this one, stay as they are. The one place a draft's index path becomes a whole-array write.
   * @param {object} changes dotted paths or nested keys, as `update` takes them
   * @returns {object} the changes, each indexed path folded into its array
   */
  #wholeArrays(changes) {
    const source = this.document.toObject();
    const out = {};
    const arrays = new Map();
    for (const [key, value] of Object.entries(changes)) {
      const parts = key.split('.');
      let cur = source;
      let folded = false;
      for (let i = 0; i < parts.length - 1 && cur && typeof cur === 'object'; i++) {
        cur = cur[parts[i]];
        if (Array.isArray(cur) && /^\d+$/.test(parts[i + 1])) {
          const arrayKey = parts.slice(0, i + 1).join('.');
          if (!arrays.has(arrayKey)) arrays.set(arrayKey, structuredClone(cur));
          setPath(arrays.get(arrayKey), parts.slice(i + 1).join('.'), value);
          folded = true;
          break;
        }
      }
      if (!folded) out[key] = value;
    }
    for (const [arrayKey, array] of arrays) out[arrayKey] = array;
    return out;
  }
}
