/**
 * src/apps/hub/creator-app.mjs
 * The Neighborhood or Quest creator (10.78b2, D13): a thin create modal. It drafts a hub in memory (`src/data/hub/draft.mjs`),
 * and Create sends `JournalEntry.create(buildPayload(kind, spec))` and opens the new hub page in edit mode. Create-only
 * (GEMINI Principle 3): it reads no document, so there is no "Start from". The row lists (scenes, mobs, people, boss, items,
 * fights, vocabulary) are filled on the page sheet, where documents are dropped in.
 */
import { COGToolApp } from '../tool-app.mjs';
import { SYSTEM_PATH } from '../../constants.mjs';
import { launcher } from '../../data/launchers.mjs';
import { HUB_KINDS, hubKind } from '../../data/hub/kinds.mjs';
import { QUEST_SCOPES } from '../../data/hub/states.mjs';
import { newHubDraft, setDraftField, setDraftKind, draftToSpec } from '../../data/hub/draft.mjs';
import { buildPayload } from '../../data/builders/item-payload.mjs';
import { listGrindTables } from '../../content/grind-tables.mjs';
import { hubOf } from '../../documents/hub/find.mjs';
import { hubKey } from '../../utils/hub/key.mjs';
import { localiseKey } from '../../utils/lang-text.mjs';
import { addCreatorFooter, cancelCreator, committing } from '../../utils/ui/creator-footer.mjs';

const LAUNCHER = launcher('hub-creator');
const capital = (word) => word[0].toUpperCase() + word.slice(1);

/** The action names of a list's Add and Remove buttons (`addQuartersRow`, `removeStagesRow`): one pair per list, the same two handlers. */
const addAction = (list) => `add${capital(list)}Row`;
const removeAction = (list) => `remove${capital(list)}Row`;

export class COGHubCreatorApp extends COGToolApp {
  static LAUNCHER = LAUNCHER;
  static DEFAULT_OPTIONS = {
    id: 'cog-hub-creator',
    classes: ['cog-sheet-window', 'cog-hub-creator-window'],
    window: { title: LAUNCHER.titleKey, icon: LAUNCHER.icon, resizable: true },
    position: { width: 560, height: 'auto' },
    actions: {
      setKind: COGHubCreatorApp.#onSetKind,
      setField: COGHubCreatorApp.#onSetField,
      setHtmlField: COGHubCreatorApp.#onSetHtmlField,
      setRowName: COGHubCreatorApp.#onSetRowName,
      addQuartersRow: COGHubCreatorApp.#onAddRow,
      addStagesRow: COGHubCreatorApp.#onAddRow,
      removeQuartersRow: COGHubCreatorApp.#onRemoveRow,
      removeStagesRow: COGHubCreatorApp.#onRemoveRow,
      createHub: committing(COGHubCreatorApp.#onCreate),
      cancelCreator
    }
  };

  static PARTS = {
    form: { template: `${SYSTEM_PATH}/templates/apps/hub/creator.hbs` }
  };

  constructor(options = {}) {
    super(options);
    /** The draft: what the form edits. Never read from a document. */
    this.draft = newHubDraft({ kind: options.kind });
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const draft = this.draft;
    const kind = hubKind(draft.kind);
    const grind = await listGrindTables({ floor: draft.floor });
    const tableGroups = [['floor', grind.floor], ['neighborhood', grind.neighborhood], ['other', grind.other]]
      .filter(([, list]) => list.length)
      .map(([id, list]) => ({ id, label: localiseKey(`COG.HubCreator.Grind.${id}`), options: list.map((o) => ({ ref: o.ref, label: o.label, selected: o.ref === draft.grind.table })) }));
    Object.assign(context, {
      draft,
      kinds: Object.values(HUB_KINDS).map((k) => ({ id: k.id, label: localiseKey(k.labelKey), active: k.id === kind.id })),
      isQuest: kind.id === 'quest',
      keyPlaceholder: hubKey(draft.name),
      division: {
        list: kind.list,
        label: localiseKey(kind.listLabelKey),
        addAction: addAction(kind.list),
        removeAction: removeAction(kind.list),
        rows: draft[kind.list].map((row, index) => ({ index, name: row.name }))
      },
      scopes: [{ id: '', label: '', selected: !draft.quest.scope }, ...QUEST_SCOPES.map((id) => ({ id, label: localiseKey(`COG.Hub.View.Scope.${id}`), selected: id === draft.quest.scope }))],
      tableGroups,
      noTable: !draft.grind.table,
      htmlField: new globalThis.foundry.data.fields.HTMLField()
    });
    return addCreatorFooter(context, () => ({ primary: { action: 'createHub', label: localiseKey('COG.HubCreator.Create'), icon: 'fa-solid fa-plus' } }));
  }

  /** Switch the kind; the typed rows move to the new kind's list. */
  async applyKind(kindId) {
    setDraftKind(this.draft, kindId);
    await this.render({ parts: ['form'] });
  }

  static async #onSetKind(event, target) {
    return this.applyKind(target.dataset.kind);
  }

  /** Store a control's value on the draft: a checkbox its state, a number its number, anything else its text. */
  static async #onSetField(event, target) {
    const prop = target.dataset.prop;
    if (!prop) return;
    let value = target.type === 'checkbox' ? target.checked === true : target.value;
    if (target.dataset.type === 'number') value = Number(value);
    setDraftField(this.draft, prop, value);
    await this.render({ parts: ['form'] });
  }

  /** A rich-text field: its wrapper holds the editor; the wrapper's own value is used when it has one. */
  static async #onSetHtmlField(event, target) {
    const prop = target.dataset.prop;
    if (!prop) return;
    const value = target.value ?? target.querySelector?.('prose-mirror')?.value ?? '';
    setDraftField(this.draft, prop, value);
    // A closed editor shows the text it was rendered with: re-render so it shows the saved text.
    await this.render({ parts: ['form'] });
  }

  static async #onSetRowName(event, target) {
    setDraftField(this.draft, `${target.dataset.list}.${target.dataset.index}.name`, target.value);
  }

  static async #onAddRow(event, target) {
    const rows = this.draft[target.dataset.list];
    if (Array.isArray(rows)) rows.push({ name: '' });
    await this.render({ parts: ['form'] });
  }

  static async #onRemoveRow(event, target) {
    const rows = this.draft[target.dataset.list];
    if (Array.isArray(rows)) rows.splice(Number(target.dataset.index), 1);
    await this.render({ parts: ['form'] });
  }

  static async #onCreate() {
    return this.createHub();
  }

  /** Create the journal from the draft, open its hub page in edit mode and close the modal. */
  async createHub() {
    const spec = draftToSpec(this.draft);
    if (!spec.name) {
      globalThis.ui?.notifications?.warn?.(localiseKey('COG.HubCreator.NeedName'));
      return null;
    }
    const entry = await globalThis.JournalEntry.create(buildPayload(spec.type, spec));
    hubOf(entry)?.sheet?.render?.({ force: true });
    await this.close();
    return entry;
  }
}
