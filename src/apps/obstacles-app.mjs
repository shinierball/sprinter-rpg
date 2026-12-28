/**
 * The GM's Obstacles window: this scene's traps, caches, locked doors and hidden doors, one dense row each, with state badges,
 * the Difficulty chips and the buttons that ask a crawler to search, arm or disarm, reveal or hide, reset, copy the source
 * item again and pan to it. Everything shown is read by `documents/obstacle/obstacle-admin.mjs` (which uses the hosts' own
 * readers) and every write goes through it. Controls have no `name`: they are `data-action` only (GEMINI 5). Opened from the
 * scene controls.
 */
import { COGToolApp } from './tool-app.mjs';
import { SYSTEM_PATH } from '../constants.mjs';
import { langText } from '../utils/lang-text.mjs';
import { difficultyLineText } from '../utils/roll/check-difficulty.mjs';
import {
  OBSTACLE_KINDS, listObstacles, setTrapArmed, setObstacleHidden, resetObstacle, refreshFromItem, panToObstacle, nearestCrawlerToken,
  askCrawlerToSearch
} from '../documents/obstacle/obstacle-admin.mjs';
import { generatorObstacleEntries, setGeneratorArmed, resetGenerator } from '../documents/generator/generator-disarm.mjs';

const text = langText({
  'COG.Obstacle.Overview.Title': 'Obstacles',
  'COG.Obstacle.Overview.Tool': 'Obstacles (GM)',
  'COG.Obstacle.Overview.GmOnly': 'Only the GM can open the Obstacles window.',
  'COG.Obstacle.Overview.Empty': 'No traps, caches or locked or hidden doors on this scene.',
  'COG.Obstacle.Overview.NoScene': 'There is no scene to list.',
  'COG.Obstacle.Overview.Heading.trap': 'Traps',
  'COG.Obstacle.Overview.Heading.cache': 'Caches',
  'COG.Obstacle.Overview.Heading.door': 'Doors',
  'COG.Obstacle.Overview.Heading.generator': 'Generators',
  'COG.Obstacle.Overview.Badge.armed': 'ARMED',
  'COG.Obstacle.Overview.Badge.disarmed': 'DISARMED',
  'COG.Obstacle.Overview.Badge.found': 'FOUND',
  'COG.Obstacle.Overview.Badge.hidden': 'HIDDEN',
  'COG.Obstacle.Overview.Badge.locked': 'LOCKED',
  'COG.Obstacle.Overview.Badge.picked': 'PICKED',
  'COG.Obstacle.Overview.Badge.broken': 'BROKEN',
  'COG.Obstacle.Overview.Badge.opened': 'OPENED',
  'COG.Obstacle.Overview.OpenedBy': 'Opened by {name}.',
  'COG.Obstacle.Overview.Find': 'To find: {line}',
  'COG.Obstacle.Overview.Pick': 'To pick the lock: {line}',
  'COG.Obstacle.Overview.Ask': 'Ask {name} to search',
  'COG.Obstacle.Overview.Arm': 'Arm',
  'COG.Obstacle.Overview.Disarm': 'Disarm',
  'COG.Obstacle.Overview.Reveal': 'Reveal to everyone',
  'COG.Obstacle.Overview.Hide': 'Hide again',
  'COG.Obstacle.Overview.Reset': 'Reset: forget who found it, who opened it and who picked it, and lock it again',
  'COG.Obstacle.Overview.Refresh': 'Refresh from item: copy the source item\'s fields again',
  'COG.Obstacle.Overview.Pan': 'Pan to it',
  'COG.Obstacle.Overview.NoSource': 'The source item is gone, so nothing was copied.',
  'COG.Obstacle.Overview.Refreshed': '{name} copied from its item again.',
  'COG.Obstacle.Overview.NoCrawler': 'No crawler token on this scene to ask.',
  'COG.Obstacle.Overview.Asked': 'Asked {name} for a Perception check.'
});

const KIND_ICONS = Object.freeze({ trap: 'fa-solid fa-person-falling', cache: 'fa-solid fa-box-open', door: 'fa-solid fa-door-closed', generator: 'fa-solid fa-industry' });
const KIND_ORDER = Object.freeze([OBSTACLE_KINDS.trap, OBSTACLE_KINDS.cache, OBSTACLE_KINDS.door, OBSTACLE_KINDS.generator]);
/** The hooks whose firing means the list may have changed. */
const WATCHED_HOOKS = Object.freeze([
  'createRegion', 'updateRegion', 'deleteRegion', 'createRegionBehavior', 'updateRegionBehavior', 'deleteRegionBehavior',
  'createWall', 'updateWall', 'deleteWall'
]);
/** The hooks a generator's state change fires (its count and arming live on the actor; its token is a Scene child). */
const GENERATOR_HOOKS = Object.freeze(['updateActor', 'createToken', 'updateToken', 'deleteToken']);

const notify = (level, message) => globalThis.ui?.notifications?.[level]?.(message);

/** A badge: its word, whether it is a warning and an optional tooltip. */
const badge = (id, { tip = '', tone = '' } = {}) => ({ label: text(`COG.Obstacle.Overview.Badge.${id}`), tip, tone });

/** The Difficulty chip of a number, with its formula in the tooltip. `kind` is `find` or `pick`. */
const chip = (kind, difficulty) => (difficulty
  ? {
    kind, icon: kind === 'find' ? 'fa-solid fa-magnifying-glass' : 'fa-solid fa-key', value: String(difficulty.value),
    tip: text(kind === 'find' ? 'COG.Obstacle.Overview.Find' : 'COG.Obstacle.Overview.Pick', { line: difficultyLineText(difficulty) })
  }
  : null);

/** The lock's state as a badge once it is no longer locked (picked or broken); nothing for an untouched lock. */
const lockStateBadge = (entry) => {
  const id = String(entry.lockState ?? '').split('.').pop();
  return !entry.locked && (id === 'picked' || id === 'broken') ? badge(id) : null;
};

/** The badges of one entry. */
function badgesOf(entry) {
  const out = [];
  const generator = entry.kind === OBSTACLE_KINDS.generator;
  if (entry.kind === OBSTACLE_KINDS.trap || generator) out.push(entry.armed ? badge('armed', { tone: 'warn' }) : badge('disarmed'));
  if (entry.hidden) out.push(badge('hidden'));
  else if (!generator) out.push(badge('found'));
  if (entry.locked) out.push(badge('locked', { tone: 'warn' }));
  else if (lockStateBadge(entry)) out.push(lockStateBadge(entry));
  if (entry.kind === OBSTACLE_KINDS.cache && entry.opened) out.push(badge('opened', { tip: entry.openedBy ? text('COG.Obstacle.Overview.OpenedBy', { name: entry.openedBy }) : '' }));
  return out;
}

const crawlerName = (token) => token?.name || token?.actor?.name || '';

export class COGObstaclesApp extends COGToolApp {
  static DEFAULT_OPTIONS = {
    id: 'cog-obstacles',
    classes: ['cog-sheet-window', 'cog-obstacles-window'],
    window: { title: 'COG.Obstacle.Overview.Title', icon: 'fa-solid fa-triangle-exclamation', resizable: true },
    position: { width: 380, height: 'auto' },
    actions: {
      ask: COGObstaclesApp.#onAsk,
      toggleArm: COGObstaclesApp.#onToggleArm,
      toggleHidden: COGObstaclesApp.#onToggleHidden,
      reset: COGObstaclesApp.#onReset,
      refresh: COGObstaclesApp.#onRefresh,
      pan: COGObstaclesApp.#onPan
    }
  };

  static PARTS = {
    body: { template: `${SYSTEM_PATH}/templates/apps/obstacles.hbs`, scrollable: [''] }
  };

  /**
   * Open the window for the viewed scene, replacing an open one. GM only: a player's call warns and opens nothing.
   * @param {{ scene?: object }} [options]
   * @returns {Promise<COGObstaclesApp|null>}
   */
  static async open(options = {}) {
    if (!globalThis.game?.user?.isGM) {
      notify('warn', text('COG.Obstacle.Overview.GmOnly'));
      return null;
    }
    const existing = foundry.applications.instances.get(this.DEFAULT_OPTIONS.id);
    if (existing instanceof this) await existing.close();
    return new this(options).render({ force: true });
  }

  constructor(options = {}) {
    super(options);
    this.scene = options.scene ?? globalThis.canvas?.scene ?? globalThis.game?.scenes?.viewed ?? null;
    this.hookIds = [];
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const entries = this.#entries();
    context.text = { Empty: text('COG.Obstacle.Overview.Empty'), NoScene: text('COG.Obstacle.Overview.NoScene') };
    context.hasScene = Boolean(this.scene);
    context.groups = KIND_ORDER.map((kind) => ({
      kind, heading: text(`COG.Obstacle.Overview.Heading.${kind}`), icon: KIND_ICONS[kind],
      rows: entries.filter((e) => e.kind === kind).map((entry) => this.#rowOf(entry))
    })).filter((group) => group.rows.length > 0);
    return context;
  }

  /** Every listed obstacle, the generators (when mob generators are on) after the traps, caches and doors. */
  #entries() {
    return [...listObstacles(this.scene), ...generatorObstacleEntries(this.scene)];
  }

  /** One row: its badges, its Difficulty chips and its buttons with their tooltips. */
  #rowOf(entry) {
    const crawler = nearestCrawlerToken(this.scene, entry);
    const trap = entry.kind === OBSTACLE_KINDS.trap;
    const generator = entry.kind === OBSTACLE_KINDS.generator;
    return {
      uuid: entry.uuid, kind: entry.kind, name: entry.name, badges: badgesOf(entry),
      chips: [chip('find', entry.find), chip('pick', entry.pick)].filter(Boolean),
      ask: crawler && !generator ? { tip: text('COG.Obstacle.Overview.Ask', { name: crawlerName(crawler) }) } : null,
      arm: trap || generator ? { icon: entry.armed ? 'fa-solid fa-hand' : 'fa-solid fa-bomb', tip: text(entry.armed ? 'COG.Obstacle.Overview.Disarm' : 'COG.Obstacle.Overview.Arm') } : null,
      hide: generator ? null : { icon: entry.hidden ? 'fa-solid fa-eye' : 'fa-solid fa-eye-slash', tip: text(entry.hidden ? 'COG.Obstacle.Overview.Reveal' : 'COG.Obstacle.Overview.Hide') },
      reset: { tip: text('COG.Obstacle.Overview.Reset') },
      refresh: entry.sourceUuid ? { tip: text('COG.Obstacle.Overview.Refresh') } : null,
      pan: { tip: text('COG.Obstacle.Overview.Pan') }
    };
  }

  /** @override The list follows the scene while the window is open. */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    const rerender = () => { if (this.rendered) this.render(); };
    this.hookIds = [...WATCHED_HOOKS, ...GENERATOR_HOOKS].map((name) => [name, globalThis.Hooks?.on?.(name, rerender)]);
  }

  /** @override */
  async _onClose(options) {
    for (const [name, id] of this.hookIds) globalThis.Hooks?.off?.(name, id);
    this.hookIds = [];
    return super._onClose?.(options);
  }

  /** The listing entry a button names, read fresh so a write never uses a stale document. */
  #entryOf(target) {
    return this.#entries().find((e) => e.uuid === target.dataset.uuid) ?? null;
  }

  static async #onAsk(event, target) {
    const entry = this.#entryOf(target);
    const crawler = entry ? nearestCrawlerToken(this.scene, entry) : null;
    if (!crawler) return notify('warn', text('COG.Obstacle.Overview.NoCrawler'));
    await askCrawlerToSearch(crawler);
    return notify('info', text('COG.Obstacle.Overview.Asked', { name: crawlerName(crawler) }));
  }

  static async #onToggleArm(event, target) {
    const entry = this.#entryOf(target);
    if (entry) await (entry.kind === OBSTACLE_KINDS.generator ? setGeneratorArmed(entry.doc, !entry.armed) : setTrapArmed(entry.doc, !entry.armed));
    await this.render();
  }

  static async #onToggleHidden(event, target) {
    const entry = this.#entryOf(target);
    if (entry) await setObstacleHidden(entry, !entry.hidden);
    await this.render();
  }

  static async #onReset(event, target) {
    const entry = this.#entryOf(target);
    if (entry) await (entry.kind === OBSTACLE_KINDS.generator ? resetGenerator(entry.doc) : resetObstacle(entry));
    await this.render();
  }

  static async #onRefresh(event, target) {
    const entry = this.#entryOf(target);
    if (!entry) return;
    const result = await refreshFromItem(entry);
    notify(result.done ? 'info' : 'warn', text(result.done ? 'COG.Obstacle.Overview.Refreshed' : 'COG.Obstacle.Overview.NoSource', { name: entry.name }));
    await this.render();
  }

  static #onPan(event, target) {
    const entry = this.#entryOf(target);
    if (entry) panToObstacle(entry);
  }
}
