/**
 * src/apps/hub/hub-app.mjs
 * The Neighborhoods & Quests window (10.78c1, 6.10): the GM's table view of every neighborhood and quest. Left, the list
 * (world hubs, compendium ones with "Import"); right, the selected hub's tabs. It reads through `context.mjs` and writes
 * through `src/documents/hub/` (`hub-state`, `scenes`, `find`) and `src/utils/hub/current-neighborhood.mjs`; it holds only
 * which hub and which tab are showing. The hub's own text is edited on its page sheet ("Edit").
 */
import { COGToolApp } from '../tool-app.mjs';
import { SYSTEM_PATH } from '../../constants.mjs';
import { launcher } from '../../data/launchers.mjs';
import { findConditionEntry, findWorldBuff } from '../../content/catalog-lookup.mjs';
import { getTagDefinition } from '../../data/tag-definitions.mjs';
import { listHubs, findHub, importHub } from '../../documents/hub/find.mjs';
import { setQuarterDone, setStageDone, setBossDefeated, setNpcStatus, setQuestStatus } from '../../documents/hub/hub-state.mjs';
import { announceQuest, completeQuest, failQuest } from '../../documents/hub/quest.mjs';
import { questLogCandidates, addToQuestLogs } from '../../documents/hub/quest-log.mjs';
import { boonCandidates, boonHolders, giveBoon, endBoon, boonData } from '../../documents/hub/boon.mjs';
import { npcNameOf } from '../../documents/hub/roster.mjs';
import { callForCheck, callForMobCheck } from '../../documents/hub/help-check.mjs';
import { tradeProfile } from '../../documents/actor/trade-profile.mjs';
import { openMerchant } from '../../documents/actor/merchant-trade.mjs';
import { COGMercenaryGuildApp } from '../mercenary-guild.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { linkScene } from '../../documents/hub/scenes.mjs';
import { getCurrentNeighborhoodKey, setCurrentNeighborhoodKey } from '../../utils/hub/current-neighborhood.mjs';
import { hubKind } from '../../data/hub/kinds.mjs';
import { enrichHubHtml } from '../../utils/hub/enrich.mjs';
import { hubListContext, hubDetailContext, FIRST_HUB_TAB } from './context.mjs';
import { COGHubCreatorApp } from './creator-app.mjs';
import { previewScenario, runScenario, placeNpc } from '../../documents/hub/run-scenario.mjs';
import { scenarioTokens, removeScenarioTokens } from '../../documents/hub/place.mjs';
import { hubTag } from '../../utils/hub/key.mjs';
import { askFightSides } from './fight-dialog.mjs';
import { COGGrindApp } from '../grind-app.mjs';
import { getGrindTablePick, setGrindTablePick } from '../../content/grind-tables.mjs';

const LAUNCHER = launcher('hubs');

const t = (key, data) => (data ? globalThis.game.i18n.format(key, data) : globalThis.game.i18n.localize(key));

/** The document a uuid names, for a content link's label and icon; null when it cannot be found. */
async function resolveDocument(uuid) {
  try {
    const doc = await globalThis.fromUuid(uuid);
    return doc ? { name: doc.name, icon: globalThis.CONFIG?.[doc.documentName]?.sidebarIcon ?? '' } : null;
  } catch {
    return null;
  }
}

export class COGHubApp extends COGToolApp {
  static LAUNCHER = LAUNCHER;
  static DEFAULT_OPTIONS = {
    id: 'cog-hubs',
    classes: ['cog-sheet-window', 'cog-hub-window'],
    window: { title: LAUNCHER.titleKey, icon: LAUNCHER.icon, resizable: true },
    position: { width: 940, height: 640 },
    actions: {
      hubSelect: COGHubApp.#onSelect,
      hubTab: COGHubApp.#onTab,
      hubImport: COGHubApp.#onImport,
      hubNew: COGHubApp.#onNew,
      hubEdit: COGHubApp.#onEdit,
      hubPartyHere: COGHubApp.#onPartyHere,
      hubToggleDivision: COGHubApp.#onToggleDivision,
      hubToggleBoss: COGHubApp.#onToggleBoss,
      hubViewScene: COGHubApp.#onViewScene,
      hubAddScene: COGHubApp.#onAddScene,
      hubOpenGrind: COGHubApp.#onOpenGrind,
      hubUseGrind: COGHubApp.#onUseGrind,
      hubClearGrind: COGHubApp.#onClearGrind,
      hubNpcStatus: COGHubApp.#onNpcStatus,
      hubCallCheck: COGHubApp.#onCallCheck,
      hubCallMobCheck: COGHubApp.#onCallMobCheck,
      hubOpenNpc: COGHubApp.#onOpenNpc,
      hubOfferContract: COGHubApp.#onOfferContract,
      hubTrade: COGHubApp.#onTrade,
      hubGiveBoon: COGHubApp.#onGiveBoon,
      hubEndBoon: COGHubApp.#onEndBoon,
      hubQuestStatus: COGHubApp.#onQuestStatus,
      hubAnnounceQuest: COGHubApp.#onAnnounceQuest,
      hubAddToQuestLogs: COGHubApp.#onAddToQuestLogs,
      hubCompleteQuest: COGHubApp.#onCompleteQuest,
      hubFailQuest: COGHubApp.#onFailQuest,
      hubRunFight: COGHubApp.#onRunFight,
      hubRemoveFight: COGHubApp.#onRemoveFight,
      hubPlaceNpc: COGHubApp.#onPlaceNpc
    }
  };

  static PARTS = {
    list: { template: `${SYSTEM_PATH}/templates/apps/hub/list.hbs` },
    detail: { template: `${SYSTEM_PATH}/templates/apps/hub/detail.hbs` }
  };

  constructor(options = {}) {
    super(options);
    /** @type {{ kind: string, key: string }|null} the hub showing on the right */
    this.selected = options.kind && options.key ? { kind: String(options.kind), key: String(options.key) } : null;
    this.tab = options.tab ?? FIRST_HUB_TAB;
  }

  /** @override A request names a hub (and a tab): move the open window to it. */
  retarget(options = {}) {
    if (options.kind && options.key) this.selected = { kind: String(options.kind), key: String(options.key) };
    if (options.tab) this.tab = options.tab;
    return true;
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const hubs = await listHubs();
    const currentKey = getCurrentNeighborhoodKey();
    // Nothing chosen (or the chosen hub is gone): the first world hub, neighborhoods first.
    const known = (s) => s && hubs.some((h) => h.kind === s.kind && h.key === s.key);
    if (!known(this.selected)) {
      const first = hubs.find((h) => h.source === 'world') ?? hubs[0];
      this.selected = first ? { kind: first.kind, key: first.key } : null;
    }
    const entry = this.selected && hubs.find((h) => h.kind === this.selected.kind && h.key === this.selected.key);
    const found = entry && findHub(entry.kind, entry.key);
    Object.assign(context, {
      groups: hubListContext(hubs, { selected: this.selected, currentKey, t }),
      hasHubs: hubs.length > 0,
      selected: this.selected,
      packOnly: Boolean(entry) && !found,
      packHub: entry && !found ? { uuid: entry.uuid, name: entry.name, kind: entry.kind, key: entry.key, kindLabel: t(hubKind(entry.kind).labelKey) } : null,
      detail: null
    });
    if (found) {
      context.detail = await hubDetailContext(found.page, {
        name: found.journal.name, tab: this.tab, currentKey, grindPick: getGrindTablePick('neighborhood'),
        placed: (id) => scenarioTokens(globalThis.canvas?.scene, hubTag(found.page.system.kind, found.page.system.key), id).length,
        holders: (npcId) => boonHolders(found.page, npcId).length,
        canTrade: (doc) => tradeProfile(doc)?.kind === 'merchant',
        deps: {
          t,
          resolve: resolveDocument,
          buffName: (identifier) => findWorldBuff(identifier)?.name ?? findConditionEntry('buffs', identifier)?.name ?? '',
          tagDefinition: getTagDefinition,
          enrich: (html) => enrichHubHtml(html, found.page)
        }
      });
      this.tab = context.detail.tab;
    }
    return context;
  }

  /** The selected hub's page, or null. */
  #page() {
    return this.selected ? findHub(this.selected.kind, this.selected.key)?.page ?? null : null;
  }

  static async #onSelect(event, target) {
    this.selected = { kind: target.dataset.kind, key: target.dataset.key };
    this.tab = FIRST_HUB_TAB;
    await this.render();
  }

  static async #onTab(event, target) {
    this.tab = target.dataset.tab;
    await this.render({ parts: ['detail'] });
  }

  static async #onImport(event, target) {
    const journal = await importHub(target.dataset.uuid);
    if (!journal) return;
    this.selected = { kind: target.dataset.kind, key: target.dataset.key };
    await this.render();
  }

  static async #onNew() {
    await COGHubCreatorApp.open();
  }

  static async #onEdit() {
    this.#page()?.sheet?.render?.({ force: true });
  }

  /** "Party is here" on a neighborhood; pressing it on the current one clears it. A quest has no such button. */
  static async #onPartyHere() {
    const page = this.#page();
    if (!page || !hubKind(page.system?.kind).place) return;
    const key = String(page.system.key ?? '');
    await setCurrentNeighborhoodKey(getCurrentNeighborhoodKey() === key ? '' : key);
    await this.render();
  }

  static async #onToggleDivision(event, target) {
    const page = this.#page();
    if (!page) return;
    const write = target.dataset.list === 'stages' ? setStageDone : setQuarterDone;
    await write(page, target.dataset.id, target.checked === true);
    await this.render({ parts: ['detail'] });
  }

  static async #onToggleBoss(event, target) {
    const page = this.#page();
    if (!page) return;
    await setBossDefeated(page, target.dataset.id, target.checked === true);
    await this.render({ parts: ['detail'] });
  }

  static async #onViewScene(event, target) {
    const scene = await globalThis.fromUuid(target.dataset.uuid);
    await scene?.view?.();
  }

  /** "Add to the list" on a scene that carries the hub's tag but has no row. */
  static async #onAddScene(event, target) {
    const page = this.#page();
    const scene = page && await globalThis.fromUuid(target.dataset.uuid);
    if (!scene) return;
    await linkScene(page, scene);
    await this.render({ parts: ['detail'] });
  }

  /** A quest's "Use this table for grinding" (D5): the GM's neighborhood pick becomes the quest's table. Not flagged: the button is new. */
  static async #onUseGrind() {
    const ref = String(this.#page()?.system?.grind?.table ?? '').trim();
    if (ref && await setGrindTablePick('neighborhood', ref)) await this.render({ parts: ['detail'] });
  }

  /** "Clear": the neighborhood pick goes back to the default. */
  static async #onClearGrind() {
    if (await setGrindTablePick('neighborhood', '')) await this.render({ parts: ['detail'] });
  }

  static async #onOpenGrind() {
    await COGGrindApp.open();
  }

  /** The NPC row's actor, from the page's row uuid; null for a walk-on or a dead uuid. */
  async #npcActor(page, npcId) {
    const uuid = String((page.system.npcs ?? []).find((r) => r?.id === npcId)?.uuid ?? '');
    try { return uuid ? (await globalThis.fromUuid(uuid)) ?? null : null; } catch { return null; }
  }

  static async #onNpcStatus(event, target) {
    const page = this.#page();
    if (!page) return;
    await setNpcStatus(page, target.dataset.id, target.value);
    await this.render({ parts: ['detail'] });
  }

  static async #onCallCheck(event, target) {
    const page = this.#page();
    if (page) await callForCheck(page, target.dataset.id);
  }

  static async #onCallMobCheck(event, target) {
    const page = this.#page();
    if (page) await callForMobCheck(page, target.dataset.id);
  }

  /** "Add to quest logs": a dialog lists the crawlers with a personal space, all ticked; each ticked one gets the entry. */
  static async #onAddToQuestLogs() {
    const page = this.#page();
    const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
    if (!page || typeof DialogV2?.prompt !== 'function') return;
    const candidates = questLogCandidates().map((c) => c.crawler);
    const body = candidates.length
      ? candidates.map((a, i) => `<label class="cog-hub-check"><input type="checkbox" name="actor${Number(i)}" checked /> ${escapeAttr(a.name)}</label>`).join('')
      : `<p>${escapeAttr(t('COG.Hub.Window.QuestLogNobody'))}</p>`;
    const chosen = await DialogV2.prompt({
      window: { title: t('COG.Hub.Window.QuestLogTitle') },
      content: `<p>${escapeAttr(t('COG.Hub.Window.QuestLogHint'))}</p>${body}`,
      ok: {
        label: t('COG.Hub.Window.AddToQuestLogs'),
        callback: (ev, button) => candidates.filter((a, i) => button.form?.elements?.[`actor${i}`]?.checked)
      },
      rejectClose: false
    });
    if (Array.isArray(chosen) && chosen.length) {
      const result = await addToQuestLogs(page, chosen);
      if (result.noSpace.length) globalThis.ui?.notifications?.warn(t('COG.Hub.Window.QuestLogNoSpace', { names: result.noSpace.map((a) => a.name).join(', ') }));
    }
    await this.render({ parts: ['detail'] });
  }

  static async #onOpenNpc(event, target) {
    const page = this.#page();
    (await (page && this.#npcActor(page, target.dataset.id)))?.sheet?.render?.({ force: true });
  }

  static async #onOfferContract() {
    await COGMercenaryGuildApp.open();
  }

  static async #onTrade(event, target) {
    const page = this.#page();
    const actor = page && await this.#npcActor(page, target.dataset.id);
    if (actor) await openMerchant({ merchantUuid: actor.uuid });
  }

  /** "Give boon": a dialog lists the candidates, all ticked; each ticked crawler gets one copy. */
  static async #onGiveBoon(event, target) {
    const page = this.#page();
    const row = page && (page.system.npcs ?? []).find((r) => r?.id === target.dataset.id);
    const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
    if (!row || typeof DialogV2?.prompt !== 'function') return;
    const candidates = boonCandidates();
    const buff = boonData(page, row)?.name ?? '';
    const body = candidates.length
      ? candidates.map((a, i) => `<label class="cog-hub-check"><input type="checkbox" name="actor${Number(i)}" checked /> ${escapeAttr(a.name)}</label>`).join('')
      : `<p>${escapeAttr(t('COG.Hub.Window.GiveBoonNobody'))}</p>`;
    const chosen = await DialogV2.prompt({
      window: { title: t('COG.Hub.Window.GiveBoonTitle', { npc: await npcNameOf(row) }) },
      content: `<p>${escapeAttr(t('COG.Hub.Window.GiveBoonHint', { buff }))}</p>${body}`,
      ok: {
        label: t('COG.Hub.Window.GiveBoon'),
        callback: (ev, button) => candidates.filter((a, i) => button.form?.elements?.[`actor${i}`]?.checked)
      },
      rejectClose: false
    });
    if (Array.isArray(chosen) && chosen.length) await giveBoon(page, target.dataset.id, chosen);
    await this.render({ parts: ['detail'] });
  }

  static async #onEndBoon(event, target) {
    const page = this.#page();
    if (page) await endBoon(page, target.dataset.id);
    await this.render({ parts: ['detail'] });
  }

  static async #onQuestStatus(event, target) {
    const page = this.#page();
    if (page) await setQuestStatus(page, target.value);
    await this.render({ parts: ['detail'] });
  }

  static async #onAnnounceQuest() {
    const page = this.#page();
    if (page) await announceQuest(page);
    await this.render({ parts: ['detail'] });
  }

  static async #onCompleteQuest() {
    const page = this.#page();
    if (page) await completeQuest(page);
    await this.render({ parts: ['detail'] });
  }

  static async #onFailQuest() {
    const page = this.#page();
    if (page) await failQuest(page);
    await this.render({ parts: ['detail'] });
  }

  /** "Run" on a fight: the rolled groups and a side each, then the GM clicks the scene. */
  static async #onRunFight(event, target) {
    const page = this.#page();
    const preview = page && await previewScenario(page, target.dataset.id);
    if (!preview) return;
    const names = new Map();
    for (const group of preview.plan.groups) for (const m of group.members) names.set(m.uuid, (await resolveDocument(m.uuid))?.name ?? m.uuid);
    const sides = await askFightSides(preview, (uuid) => names.get(uuid) ?? uuid);
    if (sides) await runScenario({ page, scenarioId: target.dataset.id, sides, plan: preview.plan });
    await this.render({ parts: ['detail'] });
  }

  /** "Remove tokens": only the tokens this fight placed on the viewed scene. */
  static async #onRemoveFight(event, target) {
    const page = this.#page();
    if (page) await removeScenarioTokens(globalThis.canvas?.scene, hubTag(page.system.kind, page.system.key), target.dataset.id);
    await this.render({ parts: ['detail'] });
  }

  static async #onPlaceNpc(event, target) {
    const page = this.#page();
    if (page) await placeNpc({ page, npcId: target.dataset.id });
  }
}
