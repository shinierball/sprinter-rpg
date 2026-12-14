/**
 * Sprinter RPG: the advanced item builder. An opt-in, create-only window for any item kind the setup window offers: that kind's pages (`builderPagesFor`), a review and one create through `createFromSpec`. The
 * pages are the item sheet's own parts rendered over a draft (`ItemDraftHost`), so the sheet's edit actions run here
 * unchanged; the actions that use an item (cast, broadcast, pre-roll) are removed, since a draft is not an item yet.
 * Every page's parts stay rendered and only the active page's are shown, so each control exists once in the form.
 */
import { SYSTEM_PATH } from '../../constants.mjs';
import { localiseKey as t } from '../../utils/lang-text.mjs';
import { createFromSpec, ensureCanCreateItems } from '../item-create.mjs';
import { ITEM_EDIT_ACTIONS } from '../../sheets/item/actions.mjs';
import { ITEM_USE_ACTIONS } from '../../sheets/item/actions-use.mjs';
import { LOOT_BOX_USE_ACTIONS } from '../../sheets/item/actions-loot-box.mjs';
import { BLUEPRINT_USE_ACTIONS } from '../../sheets/item/actions-blueprint.mjs';
import { POOP_USE_ACTIONS } from '../../sheets/item/actions-poop.mjs';
import { COPY_BLUEPRINT_USE_ACTIONS } from '../../sheets/item/actions-copy-blueprint.mjs';
import { WRITE_RECIPE_USE_ACTIONS } from '../../sheets/item/actions-write-recipe.mjs';
import { RECIPE_BOOK_USE_ACTIONS } from '../../sheets/item/actions-recipe-book.mjs';
import { bindTagEntry } from '../../sheets/item/actions-tags.mjs';
import { COGPagedDraftApp } from './paged-draft-app.mjs';
import { ItemDraftHost } from './draft-host.mjs';
import { STUDIO_APPS } from '../item-setup/studio-apps.mjs';
import { overlayFromDraft } from '../../data/builders/point-buy-overlay.mjs';
import { builderPagesFor, registerBuilderPages } from '../../data/builders/item-builder-pages.mjs';
import { essentialsFor, kindSeed, neutralSeed } from '../../data/item-setup/essentials.mjs';
import { setupKindLabel } from '../../data/item-setup/words.mjs';
import { itemKindOf } from '../../utils/gear/item-category.mjs';
import { payloadDocumentType } from '../../data/builders/item-payload.mjs';
import { ITEM_PART_TEMPLATES, itemPartIds } from '../../sheets/item/parts.mjs';
import { prepareItemContext } from '../../sheets/item/prepare-context.mjs';
import { itemViewer } from '../../documents/actor/item-viewer.mjs';
import { weaponPageContext } from './weapon-pages.mjs';
import { worldSkillResolver } from '../../utils/skill/weapon-skill-options.mjs';
import { onEditImage } from '../../sheets/base/edit-image.mjs';
import { hasWorkbench } from '../../data/workbench/kinds.mjs';
import { committing } from '../../utils/ui/creator-footer.mjs';

const TPL = `${SYSTEM_PATH}/templates/apps/item-builder`;
const WEAPON_TPL = `${SYSTEM_PATH}/templates/apps/weapon-builder`;

/** Every action name that uses an item rather than edits it: a draft has none of them. */
const DRAFT_USE_ACTIONS = new Set([
  ...ITEM_USE_ACTIONS, ...LOOT_BOX_USE_ACTIONS, ...BLUEPRINT_USE_ACTIONS, ...POOP_USE_ACTIONS, ...COPY_BLUEPRINT_USE_ACTIONS, ...RECIPE_BOOK_USE_ACTIONS,
  ...WRITE_RECIPE_USE_ACTIONS
]);

let draftEditActions = null;

/** The item sheet's edit actions minus the ones that use an item; built on first read, not at module load. */
export const draftEditActionsOf = () => {
  draftEditActions ??= Object.fromEntries(Object.entries(ITEM_EDIT_ACTIONS).filter(([name]) => !DRAFT_USE_ACTIONS.has(name)));
  return draftEditActions;
};

export class COGItemBuilderApp extends COGPagedDraftApp {
  static DEFAULT_OPTIONS = {
    classes: ['cog-item-builder-app', 'cog-sheet-window'],
    window: { title: 'COG.ItemBuilder.Title', icon: 'fa-solid fa-sliders', resizable: true },
    position: { width: 760, height: 760 },
    actions: {
      ...draftEditActionsOf(),
      editImage: onEditImage,
      changeKind: COGItemBuilderApp.#onChangeKind,
      createItem: committing(COGItemBuilderApp.#onCreate),
      switchMode: COGItemBuilderApp.#onSwitchMode
    }
  };

  /**
   * Opens the Workbench for the reverse button (`(options) => Promise`). The Workbench's module sets it; this module cannot
   * import that one, which imports this one.
   * @type {Function|null}
   */
  static workbenchOpener = null;

  /**
   * Opens the item setup window for a sponsor's Quick mode (`(options) => Promise`); wired in `hooks/handlebars.mjs`, as the setup
   * window imports this module.
   * @type {Function|null}
   */
  static setupOpener = null;

  /** The window's own parts, drawn around the page parts. */
  static CHROME_PARTS = Object.freeze(['nav', 'footer']);

  // The sheet's parts, the weapon's own pages, then the review; each page shows some of them (`builderPagesFor`).
  static PARTS = {
    // The nav includes the Workbench / Advanced switch, which the Workbench's window shares.
    nav: { template: `${TPL}/nav.hbs`, templates: [`${SYSTEM_PATH}/templates/apps/workbench/mode-switch.hbs`] },
    ...ITEM_PART_TEMPLATES,
    wbBasics: { template: `${WEAPON_TPL}/basics.hbs`, scrollable: [''] },
    wbSkills: { template: `${WEAPON_TPL}/skills.hbs`, scrollable: [''] },
    wbType: { template: `${WEAPON_TPL}/type.hbs`, scrollable: [''] },
    wbDamage: { template: `${WEAPON_TPL}/damage.hbs`, scrollable: [''] },
    wbExtras: { template: `${WEAPON_TPL}/extras.hbs`, scrollable: [''] },
    wbMore: { template: `${TPL}/weapon-more.hbs`, scrollable: [''] },
    review: { template: `${TPL}/review.hbs`, scrollable: [''] },
    footer: { template: `${TPL}/footer.hbs` }
  };

  /** A module's own page list for an item type it registered (see `registerBuilderPages`). */
  static registerPages = registerBuilderPages;

  /**
   * @param {{ kind?: string, createType?: string, studioSpec?: object, studioBase?: object, ledger?: object, seed?: object, actor?: object|null, createOptions?: object, onCreated?: Function, placeholder?: string, openGroups?: string[] }} [options]
   *   `kind` starts on that setup kind's first page; `seed` is a partial spec the draft starts from; `actor` receives the
   *   item; `createOptions` go to Foundry's create call; `onCreated(item)` runs once the item exists. Internal, from the
   *   Workbench's switch: `placeholder` is the name Create uses when none is typed; `openGroups` is the Workbench's open bin groups,
   *   kept unread and handed back on the switch back. Internal, from a studio's switch (no `game.cog` wrapper passes them):
   *   `createType` starts on that type's pages and never routes to a studio; `studioSpec` is the studio's own spec, carried unchanged
   *   for the way back; `studioBase` is the build compiled without its overlay in this draft's shape; `ledger` is the studio's
   *   point ledger summary (`{ spent, budget, lines }`) for the Review page
   */
  constructor(options = {}) {
    super(options);
    this.actor = options.actor ?? null;
    this.seed = options.seed ?? {};
    this.createOptions = options.createOptions ?? {};
    this.onCreated = options.onCreated ?? null;
    /** The suggested name the Workbench handed over: what Create names the item when no name was typed ('' : the type's default). */
    this.placeholder = String(options.placeholder ?? '');
    /** The Workbench's open bin groups, kept unread so the switch back finds them again. */
    this.openGroups = Array.isArray(options.openGroups) ? [...options.openGroups] : null;
    /** The studio this draft came from (the way back): its spec, base and ledger; all null for any other draft. */
    this.studioSpec = options.studioSpec ?? null;
    this.studioBase = options.studioBase ?? null;
    this.studioLedger = options.ledger ?? null;
    /** @type {string} the setup kind being built */
    this.kind = null;
    this.createType = null;
    this.page = null;
    this.resolver = options.resolver ?? worldSkillResolver();
    if (options.createType) this.#startKind(options.createType, options.createType);
    else if (options.kind && !essentialsFor(options.kind).studio) this.#startKind(options.kind);
    else throw new Error('COGItemBuilderApp needs a kind or a createType; open the item setup window to choose one');
  }

  /**
   * Open the builder (a new draft each time). A user who may not create Items gets a warning instead (an actor's item
   * follows the actor). A studio kind opens its studio.
   */
  static open({ kind = null, createType = null, studioSpec = null, studioBase = null, ledger = null, seed = {}, actor = null, createOptions = {}, onCreated = null, placeholder = '', openGroups = null, position = null } = {}) {
    if (!actor && !ensureCanCreateItems()) return null;
    // No kind given: the one picker (Create New Item) opens.
    if (!kind && !createType) return this.setupOpener?.({ actor, seed, createOptions, onCreated }) ?? null;
    const studio = kind && !createType ? essentialsFor(kind).studio : null;
    if (studio) return STUDIO_APPS[studio].open({ actor, createOptions });
    return new COGItemBuilderApp({ kind, createType, studioSpec, studioBase, ledger, seed, actor, createOptions, onCreated, placeholder, openGroups, ...(position ? { position } : {}) }).render({ force: true });
  }

  /** Start a draft of a setup kind; `createType` names the type outright for a kind with a studio, which holds no type of its own. */
  #startKind(kind, createType = null) {
    this.kind = kind;
    this.createType = createType ?? essentialsFor(kind).createType;
    // A kind's own seed lies under the caller's; a studio's hand-over names its type and is a whole draft.
    const seed = createType === null ? kindSeed(kind, this.seed) : this.seed;
    this.host = new ItemDraftHost(this.createType, seed, { onChange: () => this.render(), placeholder: this.placeholder });
    this.page = this._pages()[0]?.id ?? null;
  }

  /** @override The page list for the draft: parts with no template or no editor for this schema are dropped, then empty pages. */
  _pages() {
    if (this.kind === null) return [];
    const rows = new Set(itemPartIds(this.host));
    return builderPagesFor(this.createType)
      .map((page) => ({ ...page, parts: page.parts.filter((id) => id in this.constructor.PARTS && (id !== 'modifiers' || rows.has('modifiers'))) }))
      .filter((page) => page.parts.length);
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const host = this.host;
    Object.assign(context, { item: host, document: host, system: host.system, owner: true, editable: true, isDraft: true });
    await prepareItemContext(context, host, { rowPreview: this._rowPreview, requirementsOpen: this._requirementsOpen, rankBreaksOpen: this._rankBreaksOpen, viewer: itemViewer({ actor: this.actor, drafting: true }) });
    if (this.createType === 'weapon') weaponPageContext(context, host, this.resolver);

    this._pageContext(context);
    Object.assign(context, { kindAction: 'changeKind', createAction: 'createItem', createLabel: 'COG.ItemBuilder.Footer.Create', footerNote: 'COG.ItemBuilder.Footer.Note' });
    this._addCreatorFooter(context);
    context.kindIcon = essentialsFor(this.kind).icon ?? 'fa-plus';
    context.kindLabel = setupKindLabel(itemKindOf({ type: payloadDocumentType(this.createType), system: this.host.system }) ?? this.kind);
    context.kindChange = t('COG.ItemBuilder.Nav.ChangeKind');
    if (this.#hasWorkbench()) {
      // The switch replaces the footer's "Back to the Workbench" button.
      context.modes = [
        { id: 'workbench', label: t('COG.Workbench.Mode.Workbench'), pressed: false, hint: t('COG.Workbench.Mode.WorkbenchHint') },
        { id: 'advanced', label: t('COG.Workbench.Mode.Advanced'), pressed: true }
      ];
    } else if (this.#hasQuickPage()) {
      // Quick mode is the kind's setup page: any kind with one.
      context.modes = [
        { id: 'quick', label: t('COG.Workbench.Mode.Quick'), pressed: false, hint: t('COG.Workbench.Mode.QuickHint') },
        { id: 'advanced', label: t('COG.Workbench.Mode.Advanced'), pressed: true }
      ];
    } else if (this.studioSpec) {
      // The way back to the studio, while its spec rides with the draft.
      context.modes = [
        { id: 'studio', label: t('COG.PointBuilder.Mode.Studio'), pressed: false },
        { id: 'advanced', label: t('COG.Workbench.Mode.Advanced'), pressed: true }
      ];
    }
    if (this.studioLedger) context.studioLedger = this.#ledgerLine(this.studioLedger);
    return context;
  }

  /** The Review page's line for the ledger a studio handed over: spent of budget, then each exceeded limit. */
  #ledgerLine({ spent, budget, lines = [] }) {
    const at = [t('COG.ItemBuilder.Review.StudioLedgerPoints', { spent, budget }), ...lines].join(' ');
    return t('COG.ItemBuilder.Review.StudioLedger', { ledger: at });
  }

  /** Whether this draft's create type has a Workbench the switch can open. */
  #hasWorkbench() {
    return Boolean(this.constructor.workbenchOpener) && hasWorkbench(this.createType);
  }

  /** Whether this draft has a setup page the Quick switch can open: any kind with a page (no studio draft, no Workbench, no studio of its own). */
  #hasQuickPage() {
    if (!this.constructor.setupOpener) return false;
    return !this.studioSpec && !hasWorkbench(this.createType) && !essentialsFor(this.kind).studio;
  }

  /** @override Pressing Enter in the new-tag input adds the tag. */
  async _attachPartListeners(partId, htmlElement, options) {
    await super._attachPartListeners(partId, htmlElement, options);
    if (partId === 'tags') bindTagEntry(htmlElement, () => this.host, () => true);
  }

  /** The one picker replaces this window at its place, on the same actor; the draft is dropped, only the folder goes on. */
  static async #onChangeKind() {
    const { left, top } = this.position ?? {};
    await this.close();
    await this.constructor.setupOpener?.({
      actor: this.actor, seed: neutralSeed(this.seed), createOptions: this.createOptions, onCreated: this.onCreated,
      ...(Number.isFinite(left) && Number.isFinite(top) ? { position: { left, top } } : {})
    });
  }

  /**
   * The switch: Workbench opens the Workbench at this window's place with the draft as its seed, and the Workbench's open bin groups
   * it was handed. The pressed mode (Advanced) does nothing.
   */
  static async #onSwitchMode(event, target) {
    if (String(target.dataset.mode ?? '') === 'studio') return this.#backToStudio();
    if (String(target.dataset.mode ?? '') === 'quick') return this.#backToSetup();
    if (String(target.dataset.mode ?? '') !== 'workbench' || !this.host) return;
    const { left, top } = this.position ?? {};
    const options = {
      createType: this.createType, seed: this.host.toSpec(), actor: this.actor, createOptions: this.createOptions, onCreated: this.onCreated, handOver: true,
      ...(Number.isFinite(left) && Number.isFinite(top) ? { position: { left, top } } : {}),
      ...(this.placeholder ? { placeholder: this.placeholder } : {}),
      ...(this.openGroups ? { openGroups: [...this.openGroups] } : {})
    };
    await this.close();
    await this.constructor.workbenchOpener(options);
  }

  /** The way back to the kind's setup page: the draft is the page's seed (its `start` reads the name and gifts; tags and notes ride in the seed). */
  async #backToSetup() {
    if (!this.#hasQuickPage() || !this.host) return null;
    const { left, top } = this.position ?? {};
    const options = {
      kind: this.kind, seed: this.host.toSpec(), actor: this.actor, createOptions: this.createOptions, onCreated: this.onCreated,
      ...(Number.isFinite(left) && Number.isFinite(top) ? { position: { left, top } } : {})
    };
    await this.close();
    return this.constructor.setupOpener(options);
  }

  /**
   * The way back to the studio this draft came from (10.57 Question 3906 a): the studio's own spec comes back unchanged, with
   * the draft's name and picture (spec keys too) and, as its `system` overlay, the top-level keys Advanced changed. Nothing is
   * compiled back into point-buy rows. No Rule Break question: the studio counts its own budget on its own Save or Apply.
   */
  async #backToStudio() {
    if (!this.studioSpec || !this.host) return null;
    const draft = this.host.toSpec();
    const spec = { ...structuredClone(this.studioSpec), system: overlayFromDraft(this.studioBase, draft.system) };
    if (draft.name) spec.name = draft.name;
    if (draft.img) spec.img = draft.img;
    const { left, top } = this.position ?? {};
    const options = {
      spec, actor: this.actor, createOptions: this.createOptions,
      ...(Number.isFinite(left) && Number.isFinite(top) ? { position: { left, top } } : {})
    };
    const studio = STUDIO_APPS[this.createType];
    await this.close();
    return studio.open(options);
  }

  /** Create the item through `createFromSpec` (it asks "Create anyway?" when something is broken). The window stays open when that is declined. */
  static async #onCreate() {
    const spec = this.host.toSpec();
    // The suggested name the Workbench handed over names the item when no name was typed.
    if (!spec.name && this.placeholder) spec.name = this.placeholder;
    const created = await createFromSpec(this.createType, spec, { actor: this.actor, options: this.createOptions });
    if (!created) return;
    await this.onCreated?.(created);
    await this.close();
  }
}
