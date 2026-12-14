/**
 * The Combat Simulator window. It lists who fights (the viewed Combat's
 * combatants, else the controlled tokens), plays the fight many times with `runSimulations`, shows the odds beside Table 49's band,
 * and Tunes a mob group to a requested band. Nothing is stored. A run plays in chunks with a progress line and a Cancel.
 */
import { COGToolApp } from '../tool-app.mjs';
import { SYSTEM_PATH } from '../../constants.mjs';
import { langText, localiseKey } from '../../utils/lang-text.mjs';
import { runSimulationsChunked } from '../../utils/combat-sim/runner.mjs';
import { tuneGroup } from '../../utils/combat-sim/tune.mjs';
import { POLICY_PRESETS, DEFAULT_PRESET } from '../../utils/combat-sim/policies.mjs';
import { SIM_SIDES } from '../../utils/combat-sim/sim-shape.mjs';
import { adversaryPower } from '../../data/rules/adversary-power.mjs';
import { getCurrentFloor } from '../../utils/floor/current-floor.mjs';
import { simRoster } from '../../documents/combat/sim/sim-roster.mjs';
import { mobPool, fillChallenge } from '../../documents/combat/sim/mob-pool.mjs';
import { buildSimFight, groupEntries, entryOfActor, copyEntry, addedEntryId, loadActors, kindsNear, addMobsToCombat } from '../../documents/combat/sim/sim-session.mjs';
import { resultsView } from './results-view.mjs';
import { launcher } from '../../data/launchers.mjs';

const LAUNCHER = launcher('combat-simulator');

const TPL = `${SYSTEM_PATH}/templates/apps/combat-simulator`;
/** The report's default length and its field limits (D7 a). */
const DEFAULT_RUNS = 500;
const MAX_RUNS = 5000;
/** The most mob kinds the picker's selects list. */
const POOL_OPTION_CAP = 500;
const DEFAULT_BAND = 'moderate';
const ZONE_KEYS = Object.freeze(['partyFar', 'partyBack', 'clash', 'mobBack', 'mobFar']);

const TEXT = Object.freeze({
  'COG.CombatSim.Window.Title': 'Combat Simulator',
  'COG.CombatSim.Window.Zone.partyFar': 'Party far',
  'COG.CombatSim.Window.Zone.partyBack': 'Party back',
  'COG.CombatSim.Window.Zone.clash': 'Clash',
  'COG.CombatSim.Window.Zone.mobBack': 'Mob back',
  'COG.CombatSim.Window.Zone.mobFar': 'Mob far',
  'COG.CombatSim.Window.SideParty': 'Party',
  'COG.CombatSim.Window.SideMobs': 'Mobs',
  'COG.CombatSim.Window.NoKind': 'Draw from the pool',
  'COG.CombatSim.Window.NoFolder': 'Any folder',
  'COG.CombatSim.Window.Progress': 'Run {done} of {total}',
  'COG.CombatSim.Window.TuneProgress': 'Tune: {measured} measured',
  'COG.CombatSim.Window.Cancelled': 'Cancelled.',
  'COG.CombatSim.Window.NeedBoth': 'The roster needs a crawler on the party side and a mob.',
  'COG.CombatSim.Window.NeedParty': 'Tune needs a crawler on the party side.',
  'COG.CombatSim.Window.FillLine': 'Table 49: {band}, {mobs}.',
  'COG.CombatSim.Window.FillLineRoster': 'Table 49: {band}, {mobs} ({inFight} in the fight, {toAdd} to add).',
  'COG.CombatSim.Window.FillLineFull': 'Table 49: {band}, {mobs} ({inFight} in the fight). The fight already reaches the band, so Fill adds none.',
  'COG.CombatSim.Window.NeedPool': 'No mob matches the pool, so there is nothing to fill the group from.',
  'COG.CombatSim.Window.NoCombat': 'There is no Combat to add the mobs to.',
  'COG.CombatSim.Window.Added': 'Added {count} combatant(s) to the Combat.',
  'COG.CombatSim.Window.GmOnly': 'Only the Game Master can use the Combat Simulator.'
});
const text = langText(TEXT);

const isGM = () => Boolean(globalThis.game?.user?.isGM);
const notify = (level, message) => globalThis.ui?.notifications?.[level]?.(message);
const clampRuns = (raw) => {
  const n = Math.floor(Number(raw));
  return n >= 1 ? Math.min(MAX_RUNS, n) : DEFAULT_RUNS;
};
const newSeed = () => Math.random().toString(36).slice(2, 10);

export class COGCombatSimulatorApp extends COGToolApp {
  static LAUNCHER = LAUNCHER;
  static DEFAULT_OPTIONS = {
    id: 'cog-combat-simulator',
    classes: ['cog-sheet-window', 'cog-combat-sim-window'],
    window: { title: LAUNCHER.titleKey, icon: LAUNCHER.icon, resizable: true },
    position: { width: 760, height: 780 },
    actions: {
      setField: COGCombatSimulatorApp.#onSetField,
      setZone: COGCombatSimulatorApp.#onSetZone,
      togglePin: COGCombatSimulatorApp.#onTogglePin,
      duplicateEntry: COGCombatSimulatorApp.#onDuplicate,
      removeEntry: COGCombatSimulatorApp.#onRemove,
      reloadRoster: COGCombatSimulatorApp.#onReload,
      fillGroup: COGCombatSimulatorApp.#onFill,
      clearGroup: COGCombatSimulatorApp.#onClearGroup,
      addToCombat: COGCombatSimulatorApp.#onAddToCombat,
      run: COGCombatSimulatorApp.#onRun,
      tune: COGCombatSimulatorApp.#onTune,
      cancelRun: COGCombatSimulatorApp.#onCancel
    }
  };

  static PARTS = {
    setup: { template: `${TPL}/simulator.hbs`, scrollable: ['.cog-sim-roster'] },
    results: { template: `${TPL}/results.hbs` },
    log: { template: `${TPL}/log.hbs`, scrollable: ['.cog-sim-log'] }
  };

  #combat;
  /** The roster the Combat or the tokens gave, and the actors the GM dropped in (`of` names the entry a duplicate copies). */
  #base = [];
  #dropped = [];
  #zones = new Map();
  #pins = new Set();
  #removed = new Set();
  #fields = { preset: DEFAULT_PRESET, fresh: false, runs: DEFAULT_RUNS, seed: '', band: DEFAULT_BAND, kindA: '', kindB: '', twoKinds: false, creatureType: '', tags: '', folder: '' };
  #group = { counts: {}, kinds: [] };
  #groupActors = new Map();
  #pool = null;
  #report = null;
  #reportActors = [];
  #tuneLine = '';
  #running = null;
  #snapshots = new Map();
  #matchups = new Map();
  #droppedSerial = 0;

  /** @param {{ combat?: object|null }} [options] the Combat the window opens on (the viewed one) */
  constructor(options = {}) {
    super(options);
    this.#combat = options.combat ?? null;
    this.#reload();
  }

  /** @override A reopened window moves to the Combat it was asked for. */
  retarget(options = {}) {
    this.#combat = options.combat ?? null;
    this.#reload();
    this.#report = null;
    this.#tuneLine = '';
    return true;
  }

  /* -------------------------------------------- */
  /*  Roster                                      */
  /* -------------------------------------------- */

  get #floor() { return getCurrentFloor(); }

  /** Read the roster again from the Combat (else the controlled tokens), keeping the GM's drops, zones and pins. */
  #reload() {
    this.#snapshots.clear();
    this.#matchups.clear();
    this.#base = simRoster({ combat: this.#combat, tokens: [...(globalThis.canvas?.tokens?.controlled ?? [])], fresh: this.#fields.fresh, floor: this.#floor });
  }

  /** Every entry in play: the base roster and the drops, minus the removed, with the GM's zones. */
  #entries() {
    const added = this.#dropped.map((a) => {
      const source = a.of ? this.#base.find((b) => b.id === a.of) : null;
      if (a.of && !source) return null;
      return source ? copyEntry(source, a.id) : entryOfActor(a.actor, { id: a.id, fresh: this.#fields.fresh, floor: this.#floor, side: a.side });
    }).filter(Boolean);
    return [...this.#base, ...added].filter((e) => !this.#removed.has(e.id)).map((e) => ({ ...e, zone: this.#zones.get(e.id) ?? e.zone }));
  }

  #groupEntries(counts = this.#group.counts, actors = this.#groupActors) {
    return groupEntries(counts, actors, { fresh: this.#fields.fresh, floor: this.#floor, snapshots: this.#snapshots });
  }

  /* -------------------------------------------- */
  /*  Context                                     */
  /* -------------------------------------------- */

  async #poolQuery() {
    const f = this.#fields;
    const split = (s) => String(s).split(',').map((t) => t.trim()).filter(Boolean);
    this.#pool = await mobPool({ floor: this.#floor, creatureTypes: split(f.creatureType), tagsAll: split(f.tags), folders: f.folder ? [f.folder] : [] });
    return this.#pool;
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const f = this.#fields;
    const pool = this.#pool ?? await this.#poolQuery();
    const option = (value, label, selected, extra = {}) => ({ value, label, selected, ...extra });
    context.roster = this.#entries().map((e) => ({
      id: e.id, name: e.sim.name, side: e.side, isMob: e.side === SIM_SIDES.mobs, sideLabel: text(e.side === SIM_SIDES.mobs ? 'COG.CombatSim.Window.SideMobs' : 'COG.CombatSim.Window.SideParty'),
      pinned: this.#pins.has(e.id), notSimulated: e.sim.notSimulated.length,
      zones: ZONE_KEYS.map((key, i) => option(String(i - 2), text(`COG.CombatSim.Window.Zone.${key}`), e.zone === i - 2))
    }));
    context.hasRoster = context.roster.length > 0;
    context.presets = Object.values(POLICY_PRESETS).map((p) => ({ value: p.id, label: localiseKey(p.labelKey), hint: localiseKey(p.hintKey), selected: p.id === f.preset }));
    context.presetHint = context.presets.find((p) => p.selected)?.hint ?? '';
    context.fields = { fresh: f.fresh, runs: f.runs, seed: f.seed, twoKinds: f.twoKinds, creatureType: f.creatureType, tags: f.tags };
    context.bands = adversaryPower({ partySize: 1, mobCount: 0 }).rows.map((r) => option(r.id, localiseKey(`COG.CombatSim.Band.${r.id}`), r.id === f.band));
    const kindOptions = (chosen) => [option('', text('COG.CombatSim.Window.NoKind'), !chosen), ...pool.slice(0, POOL_OPTION_CAP).map((e) => option(e.uuid, `${e.name} (L${e.level})`, e.uuid === chosen))];
    context.kindsA = kindOptions(f.kindA);
    context.kindsB = kindOptions(f.kindB);
    context.poolEmpty = pool.length === 0;
    const folders = [...(globalThis.game?.folders ?? [])].filter((x) => x.type === 'Actor');
    context.folders = [option('', text('COG.CombatSim.Window.NoFolder'), !f.folder), ...folders.map((x) => option(x.id, x.name, x.id === f.folder))];
    context.group = Object.entries(this.#group.counts).map(([uuid, count]) => ({ uuid, count, name: pool.find((e) => e.uuid === uuid)?.name ?? this.#groupActors.get(uuid)?.name ?? uuid }));
    context.hasGroup = context.group.length > 0;
    context.groupTotal = context.group.reduce((sum, g) => sum + g.count, 0);
    context.running = Boolean(this.#running);
    context.tuneLine = this.#tuneLine;
    context.canAdd = Boolean(this.#combat) && context.hasGroup;
    context.results = resultsView(this.#report, { actors: this.#reportActors, presetLabel: context.presets.find((p) => p.value === this.#report?.preset)?.label ?? '' });
    return context;
  }

  /** Drops on the setup part add actors to the roster. */
  async _attachPartListeners(partId, element, options) {
    await super._attachPartListeners?.(partId, element, options);
    if (partId !== 'setup') return;
    const zone = element.querySelector?.('.cog-sim-drop');
    zone?.addEventListener('dragover', (event) => event.preventDefault());
    zone?.addEventListener('drop', (event) => this.#onDrop(event));
  }

  async #onDrop(event) {
    event.preventDefault();
    const TE = globalThis.foundry?.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
    const data = TE?.getDragEventData?.(event);
    if (!isGM() || data?.type !== 'Actor' || !data.uuid) return;
    const actor = await globalThis.fromUuid?.(data.uuid);
    if (!actor) return;
    this.#dropped.push({ id: addedEntryId(data.uuid, this.#droppedSerial += 1), actor });
    this.#changed();
  }

  /** The roster or a setting changed: the report on screen no longer matches it. */
  #changed(parts = ['setup']) {
    return this.render({ parts });
  }

  /* -------------------------------------------- */
  /*  Actions                                     */
  /* -------------------------------------------- */

  static async #onSetField(event, target) {
    const field = String(target?.dataset?.field ?? '');
    if (!Object.hasOwn(this.#fields, field)) return;
    const value = target.type === 'checkbox' ? Boolean(target.checked) : target.value;
    const before = this.#fields[field];
    this.#fields[field] = field === 'runs' ? clampRuns(value) : value;
    if (field === 'fresh' && before !== this.#fields.fresh) this.#reload();
    if (['creatureType', 'tags', 'folder'].includes(field)) this.#pool = null;
    return this.#changed();
  }

  static #onSetZone(event, target) {
    this.#zones.set(String(target.dataset.id), Number(target.value));
  }

  static #onTogglePin(event, target) {
    const id = String(target.dataset.id);
    if (!this.#pins.delete(id)) this.#pins.add(id);
    return this.#changed();
  }

  static #onDuplicate(event, target) {
    const id = String(target.dataset.id);
    const entry = this.#entries().find((e) => e.id === id);
    if (!entry) return null;
    const dropped = this.#dropped.find((a) => a.id === id);
    // A copy of a base entry names it; a copy of a copy names the same base; a copy of a dropped actor is another drop of it
    const copy = dropped?.actor ? { actor: dropped.actor, side: dropped.side } : { of: dropped?.of ?? id };
    this.#dropped.push({ id: addedEntryId(entry.sim.sourceKey, this.#droppedSerial += 1), ...copy });
    return this.#changed();
  }

  static #onRemove(event, target) {
    const id = String(target.dataset.id);
    this.#removed.add(id);
    this.#dropped = this.#dropped.filter((a) => a.id !== id);
    this.#pins.delete(id);
    return this.#changed();
  }

  static #onReload() {
    this.#removed.clear();
    this.#dropped = [];
    this.#zones.clear();
    this.#pins.clear();
    this.#reload();
    return this.#changed();
  }

  /** Chosen kinds from the selects, else drawn from the pool. */
  #chosenKinds() {
    return [this.#fields.kindA, this.#fields.kindB].filter(Boolean);
  }

  #partySize() {
    return this.#entries().filter((e) => e.side === SIM_SIDES.party && e.sim.type === 'crawler').length;
  }

  /** The mobs already on the roster; they count toward Table 49's band (Question 5162 a). */
  #rosterMobs() {
    return this.#entries().filter((e) => e.side === SIM_SIDES.mobs).length;
  }

  /** Table 49's count of mobs for the party and the requested band, less the roster's mobs, over the kinds picked. */
  async #fill() {
    const pool = this.#pool ?? await this.#poolQuery();
    const rosterMobs = this.#rosterMobs();
    const { counts, total, bandCount = 0 } = fillChallenge({ partySize: this.#partySize(), band: this.#fields.band, kinds: this.#chosenKinds(), twoKinds: this.#fields.twoKinds, pool, rosterMobs });
    this.#group = { counts, kinds: Object.keys(counts) };
    this.#groupActors = await loadActors(Object.keys(counts));
    this.#snapshots.clear();
    return { total, bandCount, rosterMobs };
  }

  /** The Table 49 line after a Fill: the band's whole count, how many the fight has and how many Fill adds. */
  #fillLine({ total, bandCount, rosterMobs }) {
    const band = localiseKey(`COG.CombatSim.Band.${this.#fields.band}`);
    const mobs = localiseKey(`COG.CombatSim.Result.${bandCount === 1 ? 'MobCountOne' : 'MobCount'}`, { count: bandCount });
    if (!rosterMobs) return text('COG.CombatSim.Window.FillLine', { band, mobs });
    return text(total ? 'COG.CombatSim.Window.FillLineRoster' : 'COG.CombatSim.Window.FillLineFull', { band, mobs, inFight: rosterMobs, toAdd: total });
  }

  static async #onFill() {
    if (!isGM()) return notify('warn', text('COG.CombatSim.Window.GmOnly'));
    if (!this.#partySize()) return notify('warn', text('COG.CombatSim.Window.NeedParty'));
    if (!(this.#pool ?? await this.#poolQuery()).length && !this.#chosenKinds().length) return notify('warn', text('COG.CombatSim.Window.NeedPool'));
    this.#tuneLine = this.#fillLine(await this.#fill());
    return this.#changed();
  }

  static #onClearGroup() {
    this.#group = { counts: {}, kinds: [] };
    this.#tuneLine = '';
    return this.#changed();
  }

  static async #onAddToCombat() {
    if (!isGM()) return notify('warn', text('COG.CombatSim.Window.GmOnly'));
    if (!this.#combat) return notify('warn', text('COG.CombatSim.Window.NoCombat'));
    const count = await addMobsToCombat(this.#combat, this.#group.counts);
    notify('info', text('COG.CombatSim.Window.Added', { count }));
  }

  static #onCancel() {
    if (this.#running) this.#running.cancelled = true;
  }

  /** Show a progress line in place (a re-render per chunk would cost more than the chunk). */
  #progress(message) {
    const line = this.element?.querySelector?.('[data-role="progress"]');
    if (line) line.textContent = message;
  }

  async #begin() {
    this.#running = { cancelled: false };
    await this.#changed();
    return this.#running;
  }

  async #end(message = '') {
    this.#running = null;
    if (message) this.#tuneLine = message;
    return this.#changed(['setup', 'results', 'log']);
  }

  static async #onRun() {
    if (!isGM()) return notify('warn', text('COG.CombatSim.Window.GmOnly'));
    if (this.#running) return null;
    const entries = this.#entries();
    await this.#loadGroup();
    const all = [...entries, ...this.#groupEntries()];
    if (!all.some((e) => e.side === SIM_SIDES.party && e.sim.type === 'crawler') || !all.some((e) => e.side === SIM_SIDES.mobs)) return notify('warn', text('COG.CombatSim.Window.NeedBoth'));
    const state = await this.#begin();
    const seed = this.#fields.seed || newSeed();
    const fight = buildSimFight(all, { floor: this.#floor, cache: this.#matchups });
    const report = await runSimulationsChunked({
      fight, preset: this.#fields.preset, pins: [...this.#pins].filter((id) => all.some((e) => e.id === id)), runs: this.#fields.runs, seed,
      onProgress: ({ done, total }) => this.#progress(text('COG.CombatSim.Window.Progress', { done, total })), isCancelled: () => state.cancelled
    });
    if (report) {
      this.#report = report;
      this.#reportActors = all.map((e) => ({ id: e.id, name: e.sim.name, side: e.side, type: e.sim.type }));
      this.#tuneLine = '';
    }
    return this.#end(report ? '' : text('COG.CombatSim.Window.Cancelled'));
  }

  /** The group's actors, loaded when the picked counts name one not loaded yet. */
  async #loadGroup() {
    const missing = Object.keys(this.#group.counts).filter((uuid) => !this.#groupActors.has(uuid));
    if (missing.length) for (const [uuid, actor] of await loadActors(missing)) this.#groupActors.set(uuid, actor);
  }

  static async #onTune() {
    if (!isGM()) return notify('warn', text('COG.CombatSim.Window.GmOnly'));
    if (this.#running) return null;
    if (!this.#partySize()) return notify('warn', text('COG.CombatSim.Window.NeedParty'));
    const pool = this.#pool ?? await this.#poolQuery();
    if (!Object.keys(this.#group.counts).length) {
      if (!pool.length && !this.#chosenKinds().length) return notify('warn', text('COG.CombatSim.Window.NeedPool'));
      await this.#fill();
    }
    // Tune may swap a kind for a neighbour in the pool: load the actors around the kinds in play so `build` stays synchronous
    const near = kindsNear(pool, Object.keys(this.#group.counts));
    this.#groupActors = new Map([...this.#groupActors, ...await loadActors([...near].filter((u) => !this.#groupActors.has(u)))]);
    const state = await this.#begin();
    const entries = this.#entries();
    const result = await tuneGroup({
      build: (counts) => buildSimFight([...entries, ...this.#groupEntries(counts)], { floor: this.#floor, cache: this.#matchups }),
      requestedBand: this.#fields.band, counts: this.#group.counts, kinds: this.#chosenKinds(), twoKinds: this.#fields.twoKinds, pool,
      seed: this.#fields.seed || newSeed(), preset: this.#fields.preset,
      onProgress: ({ measured }) => this.#progress(text('COG.CombatSim.Window.TuneProgress', { measured })),
      isCancelled: () => state.cancelled
    });
    if (result) this.#group = { counts: result.tuned.counts, kinds: Object.keys(result.tuned.counts) };
    return this.#end(result ? result.summary : text('COG.CombatSim.Window.Cancelled'));
  }
}
