/**
 * The Prize Writer: the GM describes achievements, loot boxes and prizes in words; Claude drafts them as a bundle that
 * opens in the review window (nothing is made until Create). The window holds the key strip, the skill strip, the words,
 * the model and effort, the progress, and the usage line. The request spends the GM's own money, so nothing is sent
 * until Write is pressed and Stop cancels it. A bundle written outside Foundry (a `prize-bundle.json`) opens through
 * "Open a bundle". The key lives only in `withPrizeWriterKey`; this window never sees it.
 */
import { COGToolApp } from './tool-app.mjs';
import { openBundle } from './open-bundle.mjs';
import { openPrizeWriterKeyDialog, confirmForgetPrizeWriterKey } from './prize-writer-key-dialog.mjs';
import { prizeWriterText as t } from './prize-writer-text.mjs';
import { SYSTEM_ID, SYSTEM_PATH } from '../constants.mjs';
import { localiseKey } from '../utils/lang-text.mjs';
import { addCreatorFooter, cancelCreator } from '../utils/ui/creator-footer.mjs';
import { prizeWriterAvailable } from '../utils/item-from-words/prize-writer-access.mjs';
import { prizeWriterKeyState, prizeWriterKeyHint, lockPrizeWriterKey } from '../utils/item-from-words/prize-writer-key.mjs';
import { PRIZE_WRITER_MODEL_SETTING, PRIZE_WRITER_EFFORT_SETTING } from '../utils/item-from-words/prize-writer-settings.mjs';
import { PRIZE_WRITER_MODELS, PRIZE_WRITER_EFFORTS, PRIZE_WRITER_DEFAULT_EFFORT, CODE_EXECUTION_PRICE_PER_HOUR } from '../utils/item-from-words/anthropic-constants.mjs';
import { estimateCost } from '../utils/item-from-words/prize-writer-run.mjs';
import {
  writePrizeBundle, prizeWriterSkillStatus, saveManualSkillId, storedWorldSkill, worldSkillHash
} from '../utils/item-from-words/prize-writer-write.mjs';
import { downloadPrizeWriterSkill } from '../utils/item-from-words/prize-writer-download.mjs';

/** Error kinds the window has a plain sentence for (`COG.PrizeWriter.Error.<kind>`); anything else reads as 'unexpected'. */
const ERROR_KINDS = Object.freeze([
  'auth', 'rate', 'overloaded', 'bad-request', 'not-found', 'network', 'aborted', 'server', 'cors',
  'max-tokens', 'refusal', 'turn-cap', 'bundle', 'locked', 'unexpected'
]);

const setting = (key, fallback) => globalThis.game?.settings?.get(SYSTEM_ID, key) ?? fallback;
const modelLabel = (id) => PRIZE_WRITER_MODELS.find((m) => m.id === id)?.label ?? id;
const usd = (amount) => `US$${amount.toFixed(2)}`;
const tokens = (n) => Number(n ?? 0).toLocaleString('en-US');

/** The usage line: tokens in (cached), out, and the estimate; the container note is always there. */
export function usageLine(model, usage) {
  if (!usage) return '';
  const cached = usage.cache_read_input_tokens ?? 0;
  const input = (usage.input_tokens ?? 0) + cached + (usage.cache_creation_input_tokens ?? 0);
  const cost = estimateCost(model, usage);
  return t(cost === null ? 'Usage.NoPrice' : 'Usage.Line', {
    input: tokens(input), cached: tokens(cached), output: tokens(usage.output_tokens ?? 0), cost: cost === null ? '' : usd(cost)
  });
}

export class COGPrizeWriterApp extends COGToolApp {
  static DEFAULT_OPTIONS = {
    id: 'cog-prize-writer',
    classes: ['cog-sheet-window', 'cog-prize-writer-window'],
    window: { icon: 'fa-solid fa-wand-magic-sparkles', title: 'COG.PrizeWriter.Title', resizable: true },
    position: { width: 560, height: 'auto' },
    actions: {
      setWords: COGPrizeWriterApp.#onSetWords,
      setModel: COGPrizeWriterApp.#onSetModel,
      setEffort: COGPrizeWriterApp.#onSetEffort,
      addKey: COGPrizeWriterApp.#onAddKey,
      unlockKey: COGPrizeWriterApp.#onUnlockKey,
      lockKey: COGPrizeWriterApp.#onLockKey,
      forgetKey: COGPrizeWriterApp.#onForgetKey,
      downloadCli: COGPrizeWriterApp.#onDownloadCli,
      downloadApi: COGPrizeWriterApp.#onDownloadApi,
      setSkillId: COGPrizeWriterApp.#onSetSkillId,
      saveSkillId: COGPrizeWriterApp.#onSaveSkillId,
      pickBundle: COGPrizeWriterApp.#onPickBundle,
      openBundleFile: COGPrizeWriterApp.#onOpenBundleFile,
      reviewLast: COGPrizeWriterApp.#onReviewLast,
      write: COGPrizeWriterApp.#onWrite,
      stop: COGPrizeWriterApp.#onStop,
      cancelCreator
    }
  };

  static PARTS = {
    body: { template: `${SYSTEM_PATH}/templates/apps/prize-writer/body.hbs`, scrollable: [''] }
  };

  /** GM only, and only while the live flag is on. */
  static mayOpen() {
    return prizeWriterAvailable();
  }

  /** True from the press of Write until the run is over or given up (the key dialog, the request): a second press does nothing. */
  #writing = false;
  /** Set when the window closes: a run still out is aborted and draws nothing afterwards. */
  #closed = false;

  constructor(options = {}) {
    super(options);
    this.words = '';
    this.running = false;
    /** @type {AbortController|null} */
    this.abort = null;
    /** @type {string[]} */
    this.progress = [];
    this.usage = null;
    /** The model the last run used (the usage line prices that one, not whatever is selected now). */
    this.usedModel = '';
    /** @type {{ kind: 'warn'|'info', text: string }|null} */
    this.notice = null;
    /** Set after a Skills call the browser blocked: the manual install is shown. */
    this.manualSkill = false;
    /** Set after a skill the GM named by hand was not in the workspace (and was cleared): the id field is shown to name another. */
    this.skillGone = false;
    this.skillIdDraft = '';
    /** The bundle the last successful Write opened the review with. In memory only: it goes when the window closes. */
    this.lastBundle = null;
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const model = this.model();
    const effort = this.effort();
    const keyState = prizeWriterKeyState();
    const skillStatus = await prizeWriterSkillStatus({ localize: (key) => localiseKey(key) });
    // The id field shows after a blocked or failed call, and whenever the stored skill is one the GM named (to replace it).
    const showId = this.manualSkill || this.skillGone || skillStatus === 'manual';
    if (skillStatus === 'manual' && !this.skillIdDraft) this.skillIdDraft = storedWorldSkill()?.skillId ?? '';
    context.labels = {
      intro: t('Intro'), words: t('Words'), wordsHint: t('WordsHint'), model: t('Model'), effort: t('EffortLabel'),
      openBundle: t('OpenBundle'), openBundleHint: t('OpenBundleHint'), progress: t('Progress.Title'), skillIdLabel: t('Skill.IdLabel'),
      saveSkillId: t('Skill.SaveId'), manualNote: t(this.manualSkill ? 'Skill.ManualNote' : 'Skill.ReplaceNote'), sendNote: t('SendNote', { model: modelLabel(model) }),
      containerNote: t('Usage.ContainerNote', { price: usd(CODE_EXECUTION_PRICE_PER_HOUR) })
    };
    context.words = this.words;
    context.running = this.running;
    context.models = PRIZE_WRITER_MODELS.map((m) => ({ id: m.id, label: m.label, selected: m.id === model }));
    context.efforts = PRIZE_WRITER_EFFORTS.map((e) => ({ id: e, label: t(`Effort.${e}`), selected: e === effort }));
    context.keyStrip = this.#keyStrip(keyState);
    context.skillStrip = this.#skillStrip(skillStatus);
    context.manualSkill = showId;
    context.skillIdDraft = this.skillIdDraft;
    context.progressLines = this.progress;
    context.usageLine = usageLine(this.usedModel || model, this.usage);
    context.notice = this.notice;
    context.reviewLast = this.lastBundle && !this.running ? { label: t('ReviewLast'), hint: t('ReviewLastHint') } : null;
    return addCreatorFooter(context, () => ({
      primary: { action: 'write', label: t('Write'), icon: 'fa-solid fa-wand-magic-sparkles', disabled: this.running },
      extras: this.running ? [{ action: 'stop', label: t('Stop'), icon: 'fa-solid fa-stop' }] : []
    }));
  }

  #keyStrip(state) {
    const hint = prizeWriterKeyHint();
    const strips = {
      none: { text: t('Key.None'), buttons: [{ action: 'addKey', label: t('Key.Add') }] },
      locked: { text: t('Key.Locked', { hint }), buttons: [{ action: 'unlockKey', label: t('Key.Unlock') }, { action: 'forgetKey', label: t('Key.Forget') }] },
      unlocked: { text: t('Key.Unlocked', { hint }), buttons: [{ action: 'lockKey', label: t('Key.Lock') }, { action: 'forgetKey', label: t('Key.Forget') }] },
      memory: { text: t('Key.Memory'), buttons: [{ action: 'forgetKey', label: t('Key.Forget') }] }
    };
    return strips[state] ?? strips.none;
  }

  #skillStrip(status) {
    return {
      text: t(`Skill.${{ current: 'Current', stale: 'Stale', manual: 'Manual', none: 'None' }[status] ?? 'None'}`),
      buttons: [
        { action: 'downloadCli', label: t('Skill.DownloadCli'), hint: t('Skill.DownloadCliHint') },
        ...(this.manualSkill ? [{ action: 'downloadApi', label: t('Skill.DownloadApi'), hint: t('Skill.DownloadApiHint') }] : [])
      ]
    };
  }

  model() {
    const id = setting(PRIZE_WRITER_MODEL_SETTING, PRIZE_WRITER_MODELS[0].id);
    return PRIZE_WRITER_MODELS.some((m) => m.id === id) ? id : PRIZE_WRITER_MODELS[0].id;
  }

  effort() {
    const id = setting(PRIZE_WRITER_EFFORT_SETTING, PRIZE_WRITER_DEFAULT_EFFORT);
    return PRIZE_WRITER_EFFORTS.includes(id) ? id : PRIZE_WRITER_DEFAULT_EFFORT;
  }

  /** @override A dropped `prize-bundle.json` opens like a picked one. */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    this.element.addEventListener('dragover', (event) => event.preventDefault());
    this.element.addEventListener('drop', (event) => {
      const file = event.dataTransfer?.files?.[0];
      if (!file) return;
      event.preventDefault();
      openBundle(file);
    });
  }

  /** @override A request still out is cancelled: the key and the money are the GM's, and a closed window cannot show or Stop it. */
  _onClose(options) {
    this.#closed = true;
    this.abort?.abort();
    return super._onClose?.(options);
  }

  async setNotice(notice) {
    this.notice = notice;
    return this.render();
  }

  static async #onSetWords(event, target) {
    this.words = String(target?.value ?? '');
  }

  static async #onSetModel(event, target) {
    if (!PRIZE_WRITER_MODELS.some((m) => m.id === target?.value)) return undefined;
    await globalThis.game.settings.set(SYSTEM_ID, PRIZE_WRITER_MODEL_SETTING, target.value);
    return this.render();
  }

  static async #onSetEffort(event, target) {
    if (!PRIZE_WRITER_EFFORTS.includes(target?.value)) return undefined;
    await globalThis.game.settings.set(SYSTEM_ID, PRIZE_WRITER_EFFORT_SETTING, target.value);
    return this.render();
  }

  static async #onAddKey() {
    await openPrizeWriterKeyDialog({ mode: 'add' });
    return this.render();
  }

  static async #onUnlockKey() {
    await openPrizeWriterKeyDialog({ mode: 'unlock' });
    return this.render();
  }

  static async #onLockKey() {
    lockPrizeWriterKey();
    return this.render();
  }

  static async #onForgetKey() {
    await confirmForgetPrizeWriterKey();
    return this.render();
  }

  static async #onDownloadCli() {
    const filename = await downloadPrizeWriterSkill({ localize: (key) => localiseKey(key) });
    return this.setNotice({ kind: 'info', text: t('Skill.Downloaded', { filename }) });
  }

  static async #onDownloadApi() {
    const filename = await downloadPrizeWriterSkill({ localize: (key) => localiseKey(key), form: 'api', worldHash: await worldSkillHash() });
    return this.setNotice({ kind: 'info', text: t('Skill.Downloaded', { filename }) });
  }

  static async #onSetSkillId(event, target) {
    this.skillIdDraft = String(target?.value ?? '');
  }

  static async #onSaveSkillId() {
    if (!(await saveManualSkillId(this.skillIdDraft))) return this.setNotice({ kind: 'warn', text: t('Skill.NoId') });
    this.manualSkill = false;
    this.skillGone = false;
    this.skillIdDraft = '';
    return this.setNotice({ kind: 'info', text: t('Skill.IdSaved') });
  }

  static async #onPickBundle() {
    this.element?.querySelector?.('[data-bundle-file]')?.click?.();
  }

  static async #onOpenBundleFile(event, target) {
    const file = target?.files?.[0];
    if (file) await openBundle(file);
    if (target) target.value = '';
  }

  static async #onReviewLast() {
    if (this.lastBundle && !this.running) await openBundle(this.lastBundle);
  }

  static async #onStop() {
    this.abort?.abort();
  }

  /** Get a usable key: the add dialog with none, the unlock dialog when locked. @returns {Promise<boolean>} */
  async #ensureKey() {
    let state = prizeWriterKeyState();
    if (state === 'none') await openPrizeWriterKeyDialog({ mode: 'add' });
    else if (state === 'locked') await openPrizeWriterKeyDialog({ mode: 'unlock' });
    state = prizeWriterKeyState();
    return state === 'unlocked' || state === 'memory';
  }

  static async #onWrite() {
    if (this.#writing) return undefined;
    this.#writing = true;
    try {
      return await this.#write();
    } finally {
      this.#writing = false;
    }
  }

  async #write() {
    if (!this.words.trim()) return this.setNotice({ kind: 'warn', text: t('NoWords') });
    const keyed = await this.#ensureKey();
    if (this.#closed) return this;
    if (!keyed) return this.render();
    const model = this.model();
    this.running = true;
    this.abort = new AbortController();
    this.progress = [];
    this.usage = null;
    this.usedModel = model;
    this.notice = null;
    await this.render();
    const result = await writePrizeBundle({
      words: this.words.trim(), model, effort: this.effort(), signal: this.abort.signal, localize: (key) => localiseKey(key),
      onProgress: (event) => this.#onProgress(event)
    });
    this.running = false;
    this.abort = null;
    if (this.#closed) return this;
    this.usage = result.usage ?? null;
    if (result.ok) {
      this.notice = { kind: 'info', text: t(result.uploaded ? 'DoneUploaded' : 'Done') };
      this.lastBundle = result.bundle;
      await this.render();
      await openBundle(result.bundle);
      return this;
    }
    this.manualSkill = this.manualSkill || result.error.kind === 'cors';
    this.skillGone = this.skillGone || result.manualCleared === true;
    this.notice = { kind: 'warn', text: this.#errorText(result.error) };
    return this.render();
  }

  #onProgress(event) {
    const line = {
      turn: () => t('Progress.Turn', { turn: event.turn }),
      read: () => t('Progress.Read', { file: event.file }),
      lookup: () => t('Progress.Lookup', { name: event.name })
    }[event.kind]?.();
    if (!line) return;
    this.progress.push(line);
    if (!this.#closed) this.render();
  }

  /** A plain sentence for an error kind; the API's own words only for a refused request, and the refusal's category. Shown through Handlebars (escaped). */
  #errorText(error) {
    const kind = ERROR_KINDS.includes(error?.kind) ? error.kind : 'unexpected';
    const detail = kind === 'bad-request' ? String(error?.message ?? '') : '';
    return t(`Error.${kind}`, { detail, category: String(error?.category ?? ''), seconds: Number.isFinite(error?.retryAfter) ? t('Error.Seconds', { n: Math.ceil(error.retryAfter) }) : t('Error.AMoment') });
  }
}
