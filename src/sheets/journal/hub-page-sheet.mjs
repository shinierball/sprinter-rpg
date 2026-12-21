/**
 * src/sheets/journal/hub-page-sheet.mjs
 * The page sheet of a `hub` page (a neighborhood or a quest, 10.78 6.10). View mode (10.78a2) is a read-only summary with
 * links to the hub's documents; edit mode (10.78b1) is the form below: one tab per part, rows written through
 * `src/sheets/journal/hub/actions.mjs`. The kind decides which of the two division parts renders (a neighborhood's
 * Quarters or a quest's Stages): the other is left out of the render, and its rows are never read or written.
 */
import { SYSTEM_PATH } from '../../constants.mjs';
import { hubViewContext } from '../../utils/hub/view.mjs';
import { hubEditContext } from '../../utils/hub/edit.mjs';
import { enrichHubHtml } from '../../utils/hub/enrich.mjs';
import { hubKind } from '../../data/hub/kinds.mjs';
import { findConditionEntry } from '../../content/catalog-lookup.mjs';
import { getTagDefinition } from '../../data/tag-definitions.mjs';
import { buildTagPills } from '../base/tag-editor.mjs';
import { dropOnHub } from './hub/drops.mjs';
import { COGHubApp } from '../../apps/hub/hub-app.mjs';
import { COGWindowMixin } from '../../apps/window-mixin.mjs';
import {
  addQueryTag, addRow, addVocabulary, chooseBoon, clearBoon, clearLink, defineTag, moveRow, queued, removeQueryTag, removeRow, removeVocabulary,
  setRowField, unlinkRow
} from './hub/actions.mjs';

const BaseSheet = globalThis.foundry?.applications?.sheets?.journal?.JournalEntryPageHandlebarsSheet ?? class {};

const part = (name) => ({ template: `${SYSTEM_PATH}/templates/journal/hub/${name}.hbs` });
/** The tab shown first. */
const FIRST_TAB = 'identity';

/** The document a uuid names, for a content link's label and icon; null when it cannot be found. */
async function resolveDocument(uuid) {
  try {
    const doc = await globalThis.fromUuid(uuid);
    return doc ? { name: doc.name, icon: globalThis.CONFIG?.[doc.documentName]?.sidebarIcon ?? '' } : null;
  } catch {
    return null;
  }
}

/** The shared window behaviour keeps the focused box and what is being typed in it when an edit redraws the form. */
export class COGHubPageSheet extends COGWindowMixin(BaseSheet) {
  static VIEW_PARTS = {
    summary: { root: true, template: `${SYSTEM_PATH}/templates/journal/hub/summary.hbs` }
  };

  /** `quarters` and `stages` share one template; `_configureRenderOptions` leaves out the one the kind does not use. */
  static EDIT_PARTS = {
    header: part('edit-header'),
    tabs: part('edit-tabs'),
    identity: part('edit-identity'),
    quarters: part('list-rows'),
    stages: part('list-rows'),
    scenes: part('edit-scenes'),
    mobs: part('edit-mobs'),
    people: part('edit-people'),
    boss: part('edit-boss'),
    items: part('edit-items'),
    traps: part('edit-traps'),
    grinding: part('edit-grinding'),
    fights: part('edit-fights')
  };

  static DEFAULT_OPTIONS = {
    classes: ['cog-hub-sheet'],
    actions: {
      hubOpenWindow() { return COGHubApp.open({ kind: this.document?.system?.kind, key: this.document?.system?.key }); },
      hubTab(event, target) { return this.showTab(target.dataset.tab); },
      hubAddRow(event, target) { return addRow(this.document, target.dataset.list); },
      hubRemoveRow(event, target) { return removeRow(this.document, target.dataset.list, target.dataset.row); },
      hubMoveRow(event, target) { return moveRow(this.document, target.dataset.list, target.dataset.row, Number(target.dataset.direction)); },
      hubUnlinkScene(event, target) { return unlinkRow(this.document, target.dataset.row); },
      hubClearLink(event, target) { return clearLink(this.document, target.dataset.list, target.dataset.row); },
      hubChooseBoon(event, target) { return chooseBoon(this.document, target.dataset.list, target.dataset.row); },
      hubClearBoon(event, target) { return clearBoon(this.document, target.dataset.list, target.dataset.row); },
      hubAddQueryTag(event, target) {
        const input = target.closest('.cog-hub-query')?.querySelector('[data-hub-query-entry]');
        return addQueryTag(this.document, target.dataset.bucket, input?.value);
      },
      hubRemoveQueryTag(event, target) { return removeQueryTag(this.document, target.dataset.bucket, target.dataset.tagId); },
      hubDefineTag(event, target) { return defineTag(target.dataset.tagId); },
      addTag(event, target) { return addVocabulary(this.document, target.closest('[data-tag-entry]')?.querySelector('input')?.value); },
      removeTag(event, target) { return removeVocabulary(this.document, target.dataset.tagId); }
    }
  };

  /** The tab showing in edit mode. */
  _tab = FIRST_TAB;

  /** @override Leave out the division part the hub's kind does not use. */
  _configureRenderOptions(options) {
    super._configureRenderOptions?.(options);
    if (this.isView || !Array.isArray(options.parts)) return;
    const unused = hubKind(this.document?.system?.kind).list === 'quarters' ? 'stages' : 'quarters';
    options.parts = options.parts.filter((id) => id !== unused);
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const i18n = globalThis.game?.i18n;
    const deps = {
      t: (key, data) => (data ? i18n.format(key, data) : i18n.localize(key)),
      resolve: resolveDocument,
      buffName: (identifier) => findConditionEntry('buffs', identifier)?.name ?? '',
      tagDefinition: getTagDefinition,
      // The page's HTML fields: Foundry's enrichment (it cleans the markup), secrets shown to owners only.
      enrich: (html) => enrichHubHtml(html, this.document)
    };
    const name = this.document?.name ?? '';
    if (this.isView) {
      const view = await hubViewContext(this.document?.system, { ...deps, showClues: globalThis.game?.user?.isGM === true });
      return { ...context, ...view, name, isGM: globalThis.game?.user?.isGM === true };
    }
    const edit = await hubEditContext(this.document?.system, deps);
    if (!edit.tabs.some((tab) => tab.id === this._tab)) this._tab = FIRST_TAB;
    return {
      ...context, ...edit, name,
      tabs: edit.tabs.map((tab) => ({ ...tab, active: tab.id === this._tab })),
      // The one field object every rich-text editor on the sheet is built from (`{{formInput htmlField ...}}`).
      htmlField: new globalThis.foundry.data.fields.HTMLField(),
      tagsData: buildTagPills({ explicit: edit.vocabulary.map((v) => v.id), derived: [] })
    };
  }

  /** @override The two division parts share a template: the one the kind does not use renders nothing. */
  async _preparePartContext(partId, context, options) {
    const base = (await super._preparePartContext?.(partId, context, options)) ?? context;
    if (partId === 'quarters' || partId === 'stages') return { ...base, skip: partId !== context.listName };
    return base;
  }

  /** Show one tab: every part that is or holds a `data-hub-tab` is hidden unless it is this one. Foundry makes a part's template root the part element itself, so the tab marker is usually on the part. */
  showTab(tab) {
    this._tab = tab;
    const root = this.element;
    if (!root?.querySelectorAll) return;
    for (const el of root.querySelectorAll('[data-application-part]')) {
      const inner = el.matches?.('[data-hub-tab]') ? el : el.querySelector('[data-hub-tab]');
      if (inner) el.hidden = inner.dataset.hubTab !== tab;
    }
    for (const button of root.querySelectorAll('[data-action="hubTab"]')) button.classList.toggle('active', button.dataset.tab === tab);
  }

  /** @override */
  async _onRender(context, options) {
    await super._onRender?.(context, options);
    if (this.isView || !this.element?.addEventListener) return;
    this.showTab(this._tab);
    if (this.element.dataset.hubBound) return;
    this.element.dataset.hubBound = '1';
    this.element.addEventListener('change', (event) => {
      const el = event.target?.closest?.('[data-hub-field]');
      if (el) setRowField(this.document, el);
    });
    this.element.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      const vocab = event.target?.closest?.('[data-tag-entry]');
      const query = event.target?.closest?.('[data-hub-query-entry]');
      if (!vocab && !query) return;
      event.preventDefault();
      if (vocab) addVocabulary(this.document, event.target.value);
      else addQueryTag(this.document, query.dataset.hubQueryEntry, event.target.value);
    });
    this.element.addEventListener('dragover', (event) => event.preventDefault());
    this.element.addEventListener('drop', (event) => this.#onDropDocument(event));
  }

  /** A document dragged onto a tab: an Actor, an Item or a Scene, by the tab it lands on. */
  async #onDropDocument(event) {
    const TE = globalThis.foundry?.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
    const data = TE?.getDragEventData?.(event);
    if (!data?.uuid) return;
    event.preventDefault();
    const tab = event.target?.closest?.('[data-hub-tab]')?.dataset.hubTab ?? this._tab;
    const doc = await globalThis.fromUuid(data.uuid);
    await queued(this.document, () => dropOnHub(this.document, tab, doc));
  }
}
