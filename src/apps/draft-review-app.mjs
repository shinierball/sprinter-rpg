/**
 * The review window of Item from words (7.43c): what a checked draft does, in the item describer's words, what could not be
 * resolved, what was dropped and left unsaid, and who wrote it. Nothing is made until Create. A pick or a note answers one
 * unresolved reference by changing the draft and checking it again (`review.mjs`); Create hands the checked spec to
 * `createItem` (`createAndEditItem`), stamped as homebrew with the chosen authorship.
 *
 * A bundle (an achievement, boxes and prizes one request wrote) is the same window with one section per document: a pick or a note
 * changes that one document, "Leave out" removes one from the bundle, and either checks the bundle again. Create makes them all
 * (`create-bundle.mjs`).
 */
import { COGToolApp } from './tool-app.mjs';
import { SYSTEM_PATH } from '../constants.mjs';
import { contentRegistry } from '../content/registry.mjs';
import { offeredEntries } from '../utils/content-source.mjs';
import { itemIdentifier, slugifyIdentifier } from '../utils/identifier.mjs';
import { identifierOptions } from '../utils/ui/identifier-options.mjs';
import { describeItem, emptyLine } from '../utils/item-describer/index.mjs';
import { checkDraft } from '../utils/item-from-words/check-draft.mjs';
import { worldFirstEntries, WORLD_RESOLVER } from '../utils/item-from-words/check-references.mjs';
import { PRIZE_KINDS } from '../utils/item-from-words/check-bundle.mjs';
import { pickReference, noteReference, reviewSpec } from '../utils/item-from-words/review.mjs';
import { checkReviewBundle } from '../utils/item-from-words/review-bundle.mjs';
import { downloadPrizeBundle } from '../utils/item-from-words/prize-writer-download.mjs';
import { createBundle } from './create-bundle.mjs';
import { worldStamp } from '../hooks/stamp-new-documents.mjs';
import { itemFromWordsText as t, localizeKey } from './item-from-words-text.mjs';
import { addCreatorFooter, committing } from '../utils/ui/creator-footer.mjs';

/** The mark a draft starts with: it came through a chatbot (decision 1059). */
const DEFAULT_AUTHORSHIP = 'ai';

/** The document types the review has a heading for (`COG.ItemFromWords.Review.Type.*`): the prize kinds a bundle may hold, and a box. */
const REVIEW_TYPES = Object.freeze([...PRIZE_KINDS, 'box']);

/** The heading of a document's type: its label when the review has one, else the type as the reply wrote it. */
const typeHeading = (type) => (REVIEW_TYPES.includes(type) ? t(`Review.Type.${type}`) : String(type ?? ''));

/** The completeness severities, worst first (the order the review lists them). */
const FINDING_SEVERITIES = Object.freeze(['broken', 'warning', 'note']);

export class COGDraftReviewApp extends COGToolApp {
  static DEFAULT_OPTIONS = {
    classes: ['cog-sheet-window', 'cog-item-words-window', 'cog-draft-review-window'],
    window: { icon: 'fa-solid fa-clipboard-list', title: 'COG.ItemFromWords.Review.Title', resizable: true },
    position: { width: 520, height: 'auto' },
    actions: {
      pickReference: COGDraftReviewApp.#onPick,
      noteReference: COGDraftReviewApp.#onNote,
      setAuthorship: COGDraftReviewApp.#onAuthorship,
      toggleNotes: COGDraftReviewApp.#onToggleNotes,
      toggleOmit: COGDraftReviewApp.#onToggleOmit,
      saveBundle: COGDraftReviewApp.#onSaveBundle,
      createDraftItem: committing(COGDraftReviewApp.#onCreate),
      backToBridge: COGDraftReviewApp.#onBack,
      cancelCreator: COGDraftReviewApp.#onCancel
    }
  };

  static PARTS = {
    body: { template: `${SYSTEM_PATH}/templates/apps/item-from-words/review.hbs` }
  };

  /**
   * @param {object} options
   * @param {object} [options.draft] what `extractDraft` found (a single document)
   * @param {object} [options.check] the `checkDraft` result for it (`ok`)
   * @param {{ summary?: string, unexpressed?: string[], documents: object[] }} [options.bundle] what `parseBundle` read (a bundle, instead of `draft`)
   * @param {(type: string, spec: object, config?: object) => Promise<object>} options.createItem makes the item and opens its sheet; a bundle's
   *   documents are made through it with `{ openSheet: false, interactive: false }`
   * @param {object} [options.resolve] catalog reads for `checkDraft` and the picker (default: the live catalogs)
   * @param {object} [options.bridge] the window to close after Create
   * @param {(data: string, type: string, filename: string) => unknown} [options.saveFile] hands a file to the browser (default: Foundry's `saveDataToFile`)
   */
  constructor(options = {}) {
    super(options);
    this.resolve = options.resolve;
    this.bundle = options.bundle ? structuredClone(options.bundle) : null;
    this.omitted = new Set();
    /** The bundle indexes a Create has made (they are in `omitted` too, so the checker sees the bundle without them). */
    this.made = new Set();
    /** The folder the first Create made; a second Create after a failure makes the rest into it. */
    this.folder = null;
    /** The first document a Create made for the bundle: its sheet opens once nothing is left to make. */
    this.firstMade = null;
    this.notesPlaced = false;
    /** Made documents that were created under another identifier than the reply wrote (an existing document held it): written -> created. */
    this.madeAs = new Map();
    if (this.bundle) this.reviewed = checkReviewBundle(this.bundle, this.omitted, { resolve: this.resolve });
    else {
      this.draft = options.draft;
      this.check = options.check ?? checkDraft(options.draft, { resolve: options.resolve });
    }
    this.createItem = options.createItem;
    this.bridge = options.bridge ?? null;
    this.saveFile = options.saveFile;
    const marks = contentRegistry.listAuthorship();
    this.authorship = marks.some((m) => m.id === DEFAULT_AUTHORSHIP) ? DEFAULT_AUTHORSHIP : (marks[0]?.id ?? '');
    this.keepNotes = true;
  }

  /** The picker's choices for a catalog kind. */
  #pickerOptions(kind) {
    const list = this.resolve?.list ?? ((kind) => worldFirstEntries(kind, offeredEntries));
    const entries = (list(kind) ?? []).map((def) => ({ ...def, system: { ...def.system, identifier: itemIdentifier(def) } }));
    return identifierOptions(entries, '', { blankLabel: t('Review.Pick') });
  }

  /** The body of one document's section: what it does, what is unresolved, what was dropped. `doc` is the bundle index of its document ('' for a single draft). */
  async #documentContext(check, doc = '') {
    const lines = await describeItem(check.payload);
    return {
      typeLabel: t(`Review.Type.${check.type}`),
      name: check.payload?.name ?? '',
      lines: (lines.length ? lines : [emptyLine()]).map((line) => ({ text: line.text, badge: line.badge })),
      matched: check.matchedByName.map((m) => t('Review.MatchedByName', { ref: m.ref, name: m.name, kind: t(`Review.Kind.${m.kind}`) })),
      unresolved: check.unresolved.map((entry, index) => ({
        index, doc, ref: entry.ref, kind: t(`Review.Kind.${entry.kind}`), options: this.#pickerOptions(entry.kind)
      })),
      findings: FINDING_SEVERITIES.map((severity) => ({
        severity,
        broken: severity === 'broken',
        label: t(`Review.Findings.${severity}`),
        items: (check.findings ?? []).filter((f) => f.severity === severity).map((f) => globalThis.game?.i18n?.format?.(f.messageKey, f.data) ?? f.messageKey)
      })).filter((group) => group.items.length),
      warnings: check.warnings.filter((w) => w.code !== 'reference').map((w) => `${w.path}: ${w.message}`),
      dropped: check.dropped.map((d) => `${d.path}: ${d.reason}`),
      unexpressed: check.unexpressed,
      showBody: true
    };
  }

  /** One section of a bundle: a document read and checked, one that could not be created (shown with why), or one left out. */
  async #sectionContext(entry) {
    const made = this.made.has(entry.index);
    const head = { index: entry.index, omitted: entry.omitted, made, madeLabel: made ? t('Review.Made') : '', typeLabel: typeHeading(entry.type), name: entry.name || entry.identifier, showBody: false, brokenReason: entry.omitted ? '' : (entry.broken ?? '') };
    if (entry.omitted || !entry.check) return head;
    const body = await this.#documentContext(entry.check, entry.index);
    return { ...body, ...head, name: body.name || head.name, showBody: true };
  }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.isBundle = Boolean(this.bundle);
    if (this.bundle) {
      const { reviewed } = this;
      context.summary = reviewed.summary;
      context.sections = await Promise.all(reviewed.entries.map((entry) => this.#sectionContext(entry)));
      context.bundleWarnings = reviewed.warnings.map((w) => w.message);
      context.bundleNotes = reviewed.unexpressed;
      const documentNotes = reviewed.entries.some((entry) => entry.check?.unexpressed?.length);
      context.showKeepNotes = Boolean(reviewed.unexpressed.length || documentNotes);
      context.saveBundle = reviewed.entries.length ? { label: t('Review.SaveBundle'), hint: t('Review.SaveBundleHint') } : null;
    } else {
      Object.assign(context, await this.#documentContext(this.check), { keepControl: true });
    }
    context.keepNotes = this.keepNotes;
    context.authorship = contentRegistry.listAuthorship().map((mark) => ({
      id: mark.id, icon: mark.icon, label: localizeKey(mark.label), checked: mark.id === this.authorship
    }));
    context.hiddenNote = contentRegistry.isAuthorshipHidden(this.authorship);
    context.labels = {
      does: localizeKey('COG.ItemSummary.Heading'), matched: t('Review.Matched'), unresolved: t('Review.Unresolved'), unresolvedHint: t('Review.UnresolvedHint'),
      note: t('Review.Note'), findings: t('Review.Findings.Heading'), findingsHint: t('Review.Findings.Hint'), warnings: t('Review.Warnings'), dropped: t('Review.Dropped'), unexpressed: t('Review.Unexpressed'),
      keepNotes: t('Review.KeepNotes'), authorship: t('Review.Authorship'), hidden: t('Review.Hidden'), create: t(this.bundle ? 'Review.CreateBundle' : 'Review.Create'), leaveOut: t('Review.LeaveOut'), noDocuments: t('Review.NoDocuments')
    };
    return addCreatorFooter(context, () => ({
      back: { action: 'backToBridge' },
      primary: { action: 'createDraftItem', label: context.labels.create, icon: 'fa-solid fa-check', disabled: Boolean(this.bundle) && !context.sections.length }
    }));
  }

  /** The draft (or the bundle's document `doc`) changed: check it again and redraw. */
  async #redraft(next, doc) {
    if (!next) return;
    if (this.bundle) {
      this.bundle.documents[doc] = next;
      this.#recheckBundle();
    } else {
      this.draft = next;
      this.check = checkDraft(next, { resolve: this.resolve });
    }
    await this.render();
  }

  #recheckBundle() {
    this.reviewed = checkReviewBundle(this.bundle, this.omitted, { resolve: this.#resolver() });
  }

  /**
   * The catalog reads of a re-check. Once a made document carries another identifier than the reply wrote, what is left of the
   * bundle still names it as written: that reference goes to the document just made, not to the older one that holds the name.
   */
  #resolver() {
    if (!this.madeAs.size) return this.resolve;
    const base = { ...WORLD_RESOLVER, ...(this.resolve ?? {}) };
    const find = (kind, ref) => {
      const createdAs = typeof ref === 'string' ? this.madeAs.get(slugifyIdentifier(ref)) : undefined;
      return (createdAs ? base.find(kind, createdAs) : null) ?? base.find(kind, ref);
    };
    return { ...base, find };
  }

  /** The check and the draft a pick or a note acts on: the single draft's, or those of the bundle document the control sits in. */
  #target(target) {
    if (!this.bundle) return { check: this.check, draft: this.draft };
    const doc = Number(target?.dataset?.doc);
    return { check: this.reviewed.entries[doc]?.check, draft: this.bundle.documents[doc], doc };
  }

  static async #onPick(event, target) {
    const identifier = String(target?.value ?? '').trim();
    const { check, draft, doc } = this.#target(target);
    const entry = check?.unresolved[Number(target?.dataset?.index)];
    if (!identifier || !entry) return;
    await this.#redraft(pickReference(draft, entry, identifier), doc);
  }

  static async #onNote(event, target) {
    const { check, draft, doc } = this.#target(target);
    const entry = check?.unresolved[Number(target?.dataset?.index)];
    if (!entry) return;
    await this.#redraft(noteReference(draft, entry, t('Review.NoteLine', { kind: t(`Review.Kind.${entry.kind}`), ref: entry.ref })), doc);
  }

  static async #onToggleOmit(event, target) {
    const doc = Number(target?.dataset?.index);
    if (!this.bundle || !this.bundle.documents[doc] || this.made.has(doc)) return;
    if (target?.checked) this.omitted.add(doc);
    else this.omitted.delete(doc);
    this.#recheckBundle();
    await this.render();
  }

  /**
   * Save the bundle as `prize-bundle.json` (Question H7-9 b): the whole result as the review holds it (the GM's picks in it, a
   * document left out or already made still in it), which "Open a bundle" reads back. A paid result then outlives this window.
   */
  static async #onSaveBundle() {
    if (!this.bundle) return null;
    const filename = await downloadPrizeBundle(this.bundle, this.saveFile ? { save: this.saveFile } : {});
    globalThis.ui?.notifications?.info(t('Review.SavedBundle', { filename }));
    return filename;
  }

  static async #onAuthorship(event, target) {
    this.authorship = target?.dataset?.authorship ?? this.authorship;
    await this.render();
  }

  static async #onToggleNotes(event, target) {
    this.keepNotes = Boolean(target?.checked);
    await this.render();
  }

  static async #onCreate() {
    const stamp = { ...worldStamp(), authorship: this.authorship };
    if (this.bundle) {
      const result = await createBundle(this.reviewed, { stamp, keepNotes: this.keepNotes, createItem: this.createItem, folder: this.folder, bundleNotes: !this.notesPlaced, firstMade: this.firstMade });
      this.folder = result.folder;
      this.firstMade ??= result.created[0] ?? null;
      this.notesPlaced ||= result.notesPlaced;
      if (result.failed) {
        // Stay open on what is left: what was made is out of the bundle (what referred to it now finds it among the world's Items).
        for (const index of result.madeIndexes) {
          const entry = this.reviewed.entries[index];
          if (entry.writtenAs && entry.writtenAs !== entry.identifier) this.madeAs.set(entry.writtenAs, entry.identifier);
          this.omitted.add(index);
          this.made.add(index);
        }
        this.#recheckBundle();
        await this.render();
        return result;
      }
      if (!result.created.length) return result;
      await this.bridge?.close?.();
      await this.close();
      return result;
    }
    const { type, spec } = reviewSpec(this.check, { stamp, keepNotes: this.keepNotes });
    const created = await this.createItem(type, spec);
    await this.bridge?.close?.();
    await this.close();
    return created;
  }

  static async #onBack() {
    return this.close();
  }

  /** Cancel ends the whole Item from Words flow: the bridge it came from closes with it. */
  static async #onCancel() {
    await this.bridge?.close?.();
    return this.close();
  }
}
