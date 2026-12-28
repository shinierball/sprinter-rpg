/**
 * The Search window: what to look for (Detect Trap, Perception or Investigation), where (this spot or the whole area) and
 * whether the crawler is moving, then one roll. Below it, the obstacles already found within reach and the rows a feature
 * registered for each (Open, Pick lock, Disarm). A player sees only what has been found; the GM also sees what is still hidden.
 * Controls have no `name`: they are `data-action` only (GEMINI 5).
 */
import { COGToolApp } from './tool-app.mjs';
import { SYSTEM_PATH } from '../constants.mjs';
import { langText } from '../utils/lang-text.mjs';
import { OBSTACLE_CHECKS, obstaclesForPlayers } from '../data/rules/obstacle-rules.mjs';
import { SEARCH_ROWS } from '../utils/obstacle/search-rows.mjs';
import { obstaclesNear } from '../utils/obstacle/obstacles-in-reach.mjs';
import { hasConcealmentTag, checkMinutes, checkSkillIdentifier, SEARCH_REACH_FEET, SEARCH_SCAN_FEET } from '../data/rules/detect-rules.mjs';
import { isSecretDoor } from '../utils/obstacle/hidden-door-flag.mjs';
import { rollSearch } from '../documents/obstacle/obstacle-detect.mjs';
import { isHiddenSwitch } from '../documents/generator/generator-link.mjs';

const text = langText({
  'COG.Obstacle.Search.Window.Title': 'Search',
  'COG.Obstacle.Search.Window.What': 'Look for',
  'COG.Obstacle.Search.Window.Where': 'Where',
  'COG.Obstacle.Search.Window.Spot': 'This spot',
  'COG.Obstacle.Search.Window.Area': 'The whole area',
  'COG.Obstacle.Search.Window.SpotTip': 'Anything within {feet} ft of the token. A table default, not a rule.',
  'COG.Obstacle.Search.Window.AreaTip': 'Anything within {feet} ft of the token. A table default, not a rule. Detect Trap has Disadvantage when scanning a whole room, until Rank 10.',
  'COG.Obstacle.Search.Window.Moving': 'While moving',
  'COG.Obstacle.Search.Window.MovingTip': 'Detect Trap has Disadvantage while moving, until Rank 10. Nothing records movement out of combat, so tick it yourself.',
  'COG.Obstacle.Search.Window.Minutes': '{minutes} min',
  'COG.Obstacle.Search.Window.OneRoller': 'One crawler rolls for the party.',
  'COG.Obstacle.Search.Window.Roll': 'Search',
  'COG.Obstacle.Search.Window.Found': 'Found nearby',
  'COG.Obstacle.Search.Window.NothingFound': 'Nothing found yet.',
  'COG.Obstacle.Search.Window.Hidden': 'Hidden',
  'COG.Obstacle.Search.Window.NoActor': 'This token has no actor to search with.',
  'COG.Obstacle.Search.NameTrap': 'Trap',
  'COG.Obstacle.Search.NameCache': 'Hiding place',
  'COG.Obstacle.Search.NameDoor': 'Door',
  'COG.Obstacle.Search.NameGenerator': 'Generator',
  'COG.Obstacle.Search.NameSwitch': 'Switch'
});

const SPOT = 'spot';
const AREA = 'area';

const localised = (key) => globalThis.game?.i18n?.localize?.(key) ?? key;
/** The hooks whose firing means what is found or locked nearby may have changed (a find is written by the GM's client). */
const WATCHED_HOOKS = Object.freeze(['updateRegion', 'updateRegionBehavior', 'updateWall']);
/** A generator's disarm count and arming live on its actor, so a change there redraws the list too. */
const GENERATOR_HOOKS = Object.freeze(['updateActor']);
const foundCount = (behavior) => behavior?.system?.state?.found?.length ?? 0;

export class COGObstacleSearchApp extends COGToolApp {
  static DEFAULT_OPTIONS = {
    id: 'cog-obstacle-search',
    classes: ['cog-sheet-window', 'cog-obstacle-search-window'],
    window: { title: 'COG.Obstacle.Search.Window.Title', icon: 'fa-solid fa-magnifying-glass', resizable: true },
    position: { width: 340, height: 'auto' },
    actions: {
      pickCheck: COGObstacleSearchApp.#onPickCheck,
      pickScope: COGObstacleSearchApp.#onPickScope,
      toggleMoving: COGObstacleSearchApp.#onToggleMoving,
      roll: COGObstacleSearchApp.#onRoll,
      runRow: COGObstacleSearchApp.#onRunRow
    }
  };

  static PARTS = {
    body: { template: `${SYSTEM_PATH}/templates/apps/obstacle-search.hbs`, scrollable: [''] }
  };

  /**
   * Open the window for a token, replacing an open one so it never shows another token's neighbours.
   * @param {{ token: object }} options the TokenDocument that searches
   */
  static async open({ token } = {}) {
    const existing = foundry.applications.instances.get(this.DEFAULT_OPTIONS.id);
    if (existing instanceof this) await existing.close();
    return new this({ token }).render({ force: true });
  }

  constructor(options = {}) {
    super(options);
    this.token = options.token ?? null;
    this.checkId = Object.keys(OBSTACLE_CHECKS)[0] ?? '';
    this.scope = SPOT;
    this.moving = false;
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const actor = this.token?.actor ?? null;
    const isGM = globalThis.game?.user?.isGM === true;
    context.text = Object.fromEntries(['What', 'Where', 'Moving', 'MovingTip', 'OneRoller', 'Roll', 'Found', 'NothingFound', 'Hidden', 'NoActor']
      .map((key) => [key, text(`COG.Obstacle.Search.Window.${key}`)]));
    context.hasActor = Boolean(actor);
    context.canRoll = Boolean(actor) && (isGM || obstaclesForPlayers());
    context.checks = Object.values(OBSTACLE_CHECKS).map((check) => {
      const minutes = checkMinutes(check, Number(actor?.getSkillRank?.(checkSkillIdentifier(check))) || 0);
      return {
        id: check.id, label: localised(check.label), selected: check.id === this.checkId,
        minutes: minutes ? text('COG.Obstacle.Search.Window.Minutes', { minutes }) : ''
      };
    });
    context.scopes = [
      { id: SPOT, label: text('COG.Obstacle.Search.Window.Spot'), tip: text('COG.Obstacle.Search.Window.SpotTip', { feet: SEARCH_REACH_FEET }), selected: this.scope === SPOT },
      { id: AREA, label: text('COG.Obstacle.Search.Window.Area'), tip: text('COG.Obstacle.Search.Window.AreaTip', { feet: SEARCH_SCAN_FEET }), selected: this.scope === AREA }
    ];
    context.moving = this.moving;
    context.showMoving = Boolean(OBSTACLE_CHECKS[this.checkId]?.scanSituation);
    context.found = actor ? this.#foundEntries(actor, isGM).map(({ doc: _doc, ...row }) => row) : [];
    context.hasFound = context.found.length > 0;
    return context;
  }

  /** @override The list follows a find or a disarm made anywhere, not only this window's own buttons. */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    const rerender = () => { if (this.rendered) this.render(); };
    this.hookIds = [...WATCHED_HOOKS, ...GENERATOR_HOOKS].map((name) => [name, globalThis.Hooks?.on?.(name, rerender) ?? rerender]);
  }

  /** @override */
  async _onClose(options) {
    for (const [name, id] of this.hookIds ?? []) globalThis.Hooks?.off?.(name, id);
    this.hookIds = [];
    return super._onClose?.(options);
  }

  /** The obstacles in reach the viewer may see, each with the registered rows that fit it. A player sees only what was found. */
  #foundEntries(actor, isGM) {
    const near = obstaclesNear(this.token, { feet: SEARCH_SCAN_FEET });
    const ctx = { actor, token: this.token, isGM };
    const entries = [
      ...near.traps.map((doc) => ({ kind: 'trap', doc, name: doc.system?.name || doc.parent?.name || text('COG.Obstacle.Search.NameTrap'), hidden: foundCount(doc) === 0 })),
      ...near.caches.map((doc) => ({ kind: 'cache', doc, name: doc.system?.name || doc.parent?.name || text('COG.Obstacle.Search.NameCache'), hidden: hasConcealmentTag(doc.system?.tags) && foundCount(doc) === 0 })),
      ...near.doors.filter((wall) => !isSecretDoor(wall)).map((doc) => ({ kind: 'door', doc, name: text('COG.Obstacle.Search.NameDoor'), hidden: false })),
      // A generator is a token, listed while the searcher can see it (its row is its Disarm); `near.generators` is empty with mob generators off
      // A switch is a generatorLink Region listed for a crawler in reach; a GM-only Region shows to the GM alone
      ...near.switches.map((doc) => ({ kind: 'switch', doc, name: doc.parent?.name || doc.name || text('COG.Obstacle.Search.NameSwitch'), hidden: isHiddenSwitch(doc) })),
      ...near.generators.map((doc) => ({ kind: 'generator', doc, name: doc.name || doc.actor?.name || text('COG.Obstacle.Search.NameGenerator'), hidden: doc.hidden === true }))
    ];
    const rows = [];
    for (const entry of entries) {
      if (entry.hidden && !isGM) continue;
      const target = { kind: entry.kind, doc: entry.doc, uuid: entry.doc.uuid, name: entry.name, hidden: entry.hidden };
      const actions = Object.values(SEARCH_ROWS).filter((row) => row.appliesTo(target, ctx)).map((row) => ({ id: row.id, label: localised(row.label) }));
      // A door or a generator nobody has a row for is not worth a line; a trap or a cache found is news
      if ((entry.kind === 'door' || entry.kind === 'generator' || entry.kind === 'switch') && !actions.length) continue;
      rows.push({ ...target, actions });
    }
    return rows;
  }

  static async #onPickCheck(event, target) {
    this.checkId = target.dataset.id;
    await this.render();
  }

  static async #onPickScope(event, target) {
    this.scope = target.dataset.id === AREA ? AREA : SPOT;
    await this.render();
  }

  static async #onToggleMoving(event, target) {
    this.moving = target.checked === true;
    await this.render();
  }

  static async #onRoll() {
    const actor = this.token?.actor;
    if (!actor) return;
    await rollSearch(actor, { checkId: this.checkId, scope: this.scope, moving: this.moving, tokenUuid: this.token.uuid });
  }

  static async #onRunRow(event, target) {
    const actor = this.token?.actor;
    const isGM = globalThis.game?.user?.isGM === true;
    const row = SEARCH_ROWS[target.dataset.row];
    const entry = actor ? this.#foundEntries(actor, isGM).find((r) => r.uuid === target.dataset.uuid) : null;
    if (!row || !entry) return;
    await row.run(actor, entry, { actor, token: this.token, isGM });
    await this.render();
  }
}
