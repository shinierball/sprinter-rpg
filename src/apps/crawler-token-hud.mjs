/**
 * Sprinter RPG — Crawler Token Action HUDs
 *
 * 1. Hotbar HUD: Displays 10 hotbar action slots directly above Foundry's macro bar (#hotbar).
 * 2. Left Action HUD: Displays all attacks and non-passive skills on the left of the screen,
 *    positioned directly below the scene list (#navigation / #scene-list).
 */

import { debuffView } from '../utils/effects/debuff-mask.mjs';
import { HIDEABLE_HUD_CLASS } from '../utils/effects/hud-visibility.mjs';
import { nextCameraChoice, armedCamera, camerasOffered, cameraArmView } from '../utils/roll/cameras.mjs';
import { SYSTEM_PATH, SYSTEM_ID } from '../constants.mjs';
import { COGToolApp } from './tool-app.mjs';
import { actionHudText } from '../utils/ui/action-hud-text.mjs';
import { combatText } from '../utils/combat/combat-round-text.mjs';
import { combatantOfActor } from '../documents/combat/combatants.mjs';
import { incomingAttacksView } from '../documents/combat/incoming-attacks.mjs';
import { evadeIncoming, evadeDeclared } from '../chat/actions/evade-incoming.mjs';
import { attackDamageDisplay } from '../utils/damage/damage-parts.mjs';
import { isAttackSkill, spellRole, spellRoleLabel } from '../utils/tag/tag-mechanics.mjs';
import { hotlistSlotId, resolveHotlistItem, isActivatableGear } from '../utils/ui/hotlist.mjs';
import { offersSpellAttack } from '../utils/attack/spell-cast-link.mjs';
import { attackText } from '../utils/attack/attack-text.mjs';
import { skipOptions } from '../utils/attack/attack-options.mjs';
import { setItemEquipped } from '../documents/item/enchantments.mjs';
import { setDebuffPaused, canSwitchDebuff } from '../documents/actor/debuff-switch.mjs';
import { ACTION_HUD_POSITION_SETTING } from '../utils/ui/action-hud-position.mjs';
import { itemDisplayName } from '../utils/tag/display-name.mjs';
import { actionListView } from '../utils/ui/action-list-view.mjs';
import { isActionHudActor } from '../utils/document-types.mjs';
import { situationsInForceView } from '../utils/attack/situations-in-force.mjs';
import { changesMarks } from '../utils/attack/situation-marks.mjs';
import { rollDamageFromHitCard } from '../utils/damage/hit-card-damage.mjs';
import { assignDropToSlot } from '../sheets/crawler/drop.mjs';
import { ensureCompendiumId } from '../utils/compendium/link-flags.mjs';

/**
 * Finds an owned item by id on an actor, from its item collection.
 * @param {object} actor
 * @param {string} itemId
 * @returns {object|undefined}
 */
function findActorItem(actor, itemId) {
  return actor?.items?.get(itemId);
}

/** Cast a spell: the actor's own roll, else the item's. Shared by the hotbar and the action HUD. */
async function castSpellOf(actor, item) {
  if (item && typeof actor.rollSpell === 'function') {
    await actor.rollSpell(item);
  } else if (item && typeof item.roll === 'function') {
    await item.roll();
  }
}

/** Roll a spell's damage, from its hit card when one is open. */
async function spellDamageOf(actor, item, event) {
  if (item && (await rollDamageFromHitCard(actor, item)).found) return;
  if (item && typeof actor.rollSpellDamage === 'function') {
    await actor.rollSpellDamage(item, skipOptions(event));
  } else if (item && typeof item.roll === 'function') {
    await item.roll('damage');
  }
}

/** Roll (a mob: declare) the spell attack for the latest cast; shift-click skips the pop-up. */
async function spellAttackOf(actor, item, event) {
  if (item && typeof actor.rollSpellAttack === 'function') {
    await actor.rollSpellAttack(item, skipOptions(event));
  }
}

/** The switchable conditions on an actor, by name. */
function debuffRows(items) {
  const user = globalThis.game?.user;
  return items.filter(i => i.type === 'debuff' && canSwitchDebuff(i)).map(i => {
    // A debuff the GM hid shows a non-GM viewer only its stand-in name and picture
    const view = debuffView(i, user);
    return { id: i.id, name: view.masked ? view.name : itemDisplayName(i), img: (view.masked ? view.img : i.img) || 'icons/svg/skull.svg', paused: i.system?.paused === true };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

/** Whether a token's actor gets the action HUD: a crawler, a pet, a mercenary, a mob or an NPC (`isActionHudActor`). */
/** Does a token update change where the token stands? */
function movesToken(changes) {
  return ['x', 'y', 'elevation'].some((k) => k in (changes ?? {}));
}

function hudActorOffered(actor) {
  return isActionHudActor(actor);
}

/** Whether the actor gets the hotbar HUD: only an actor that has a hotlist. */
function hotbarOffered(actor) {
  const hotlist = actor?.system?.hotlist;
  return hotlist != null && typeof hotlist === 'object';
}

/** Mount a frameless HUD next to a host element, falling back to the interface layer, then the body. */
function replaceOrAppend(element, parentFor) {
  const doc = globalThis.document;
  if (!doc) return;
  const existing = doc.getElementById(element.id);
  if (existing) {
    existing.replaceWith(element);
    return;
  }
  parentFor(doc)?.appendChild(element);
}

/**
 * =========================================================================
 * COGCrawlerHotbarHUD
 * Frameless AppV2 overlay with the 10 hotbar action slots directly above Foundry's macro bar.
 * Open with `new COGCrawlerHotbarHUD(actor, token).render({ force: true })`.
 * =========================================================================
 */
export class COGCrawlerHotbarHUD extends COGToolApp {
  static DEFAULT_OPTIONS = {
    id: 'cog-crawler-hotbar-hud',
    classes: ['cog-hud-overlay', HIDEABLE_HUD_CLASS, 'cog-crawler-hotbar-hud'],
    window: { frame: false, positioned: false, resizable: false, minimizable: false },
    actions: {
      toggleCollapsed: COGCrawlerHotbarHUD.#onToggleCollapsed,
      attackHit: COGCrawlerHotbarHUD.#onAttackHit,
      attackDamage: COGCrawlerHotbarHUD.#onAttackDamage,
      castSpell: COGCrawlerHotbarHUD.#onCastSpell,
      spellDamage: COGCrawlerHotbarHUD.#onSpellDamage,
      spellAttack: COGCrawlerHotbarHUD.#onSpellAttack,
      toggleEquip: COGCrawlerHotbarHUD.#onToggleEquip,
      useItem: COGCrawlerHotbarHUD.#onUseItem,
      clearSlot: COGCrawlerHotbarHUD.#onClearSlot
    }
  };

  static PARTS = {
    content: { template: `${SYSTEM_PATH}/templates/apps/crawler-hotbar-hud.hbs` }
  };

  constructor(actor, token = null, options = {}) {
    super(options);
    this.actor = actor;
    this.token = token;
    this.isCollapsed = Boolean(options.isCollapsed);
  }

  /** Nothing to show without a crawler. @override */
  _canRender(options) {
    if (!this.actor) return false;
    return super._canRender?.(options);
  }

  /**
   * Prepares the 10 slots data structure identically to the character sheet.
   * @override
   */
  async _prepareContext(options = {}) {
    const context = await super._prepareContext(options);
    const hotlistData = this.actor?.system?.hotlist || {};
    const slots = [];

    for (let i = 1; i <= 10; i++) {
      const slotKey = `slot${i}`;
      const valStr = hotlistSlotId(hotlistData[slotKey]);
      const resolvedItem = resolveHotlistItem(this.actor, valStr);
      let displayName = resolvedItem?.name || valStr;
      let slotType = resolvedItem?.type || '';
      let badge = '';
      let detail = '';
      let isSpell = false;
      let isGear = false;
      let isLoot = false;
      let isAttack = false;
      let isSkill = false;
      let isEquipped = false;
      let canActivate = false;
      let hasDamage = false;
      let isAttackSpell = false;
      let attackTitle = '';
      let damageTitle = '';

      if (resolvedItem) {
        if (slotType === 'spell') {
          isSpell = true;
          badge = 'SPELL';
          detail = `${resolvedItem.system?.manaCost ?? 0} MP`;
          const role = spellRole(resolvedItem);
          if (role !== 'none') detail += ` • ${spellRoleLabel(role)}`;
          const dmg = typeof this.actor?.getSpellDamageData === 'function'
            ? this.actor.getSpellDamageData(resolvedItem)
            : null;
          hasDamage = Boolean(dmg?.hasDamage);
          isAttackSpell = offersSpellAttack(resolvedItem);
          // The icon-only Dmg/Atk buttons carry their formula in the tooltip, as the sheet's attack tooltip does
          if (hasDamage) {
            damageTitle = attackText('COG.SpellCast.HudDamage', { name: displayName, formula: dmg.formulaWithStat || dmg.formula });
          }
          if (isAttackSpell) {
            attackTitle = attackText('COG.SpellCast.HudAttack', {
              name: displayName, rank: resolvedItem.system?.rank ?? 0, stat: String(resolvedItem.system?.stat || 'int').toUpperCase()
            });
          }
        } else if (slotType === 'gear') {
          isGear = true;
          const slotName = resolvedItem.system?.slot || 'gear';
          isEquipped = Boolean(resolvedItem.system?.equipped);
          badge = slotName.toUpperCase();
          detail = isEquipped ? 'Equipped' : 'Unequipped';
          canActivate = isActivatableGear(resolvedItem);
        } else if (slotType === 'loot') {
          isLoot = true;
          badge = 'ITEM';
          detail = `x${resolvedItem.system?.quantity ?? 1}`;
        } else if (slotType === 'attack') {
          isAttack = true;
          badge = 'ATTACK';
          detail = attackDamageDisplay(resolvedItem, this.actor);
          hasDamage = true;
        } else if (slotType === 'skill') {
          isSkill = true;
          const dmg = typeof this.actor?.getSkillDamageData === 'function'
            ? this.actor.getSkillDamageData(resolvedItem)
            : { hasDamage: false };
          hasDamage = Boolean(dmg?.hasDamage);
          isAttack = resolvedItem.system?.isAttack === true;
          badge = isAttack ? 'ATTACK' : 'SKILL';
          const rk = resolvedItem.system?.modifiedRank ?? resolvedItem.system?.rank ?? 1;
          detail = `Rank ${rk}`;
          if (hasDamage && dmg.formulaWithStat) {
            detail += ` • ${dmg.formulaWithStat}`;
          }
        } else {
          badge = slotType.toUpperCase();
        }
      }

      slots.push({
        index: i,
        key: slotKey,
        value: valStr,
        isEmpty: !valStr || !resolvedItem,
        item: resolvedItem,
        itemId: resolvedItem?.id || '',
        name: displayName,
        img: resolvedItem ? (resolvedItem.img || 'icons/svg/item-bag.svg') : '',
        type: slotType,
        badge,
        detail,
        isSpell,
        isAttackSpell,
        attackTitle,
        damageTitle,
        isGear,
        isLoot,
        isAttack,
        isSkill,
        isEquipped,
        canActivate,
        hasDamage
      });
    }

    return Object.assign(context, {
      actor: this.actor,
      token: this.token,
      crawlerName: this.actor?.name || 'Crawler',
      isCollapsed: this.isCollapsed,
      slots
    });
  }

  /** Insert above Foundry's macro bar. @override */
  async _insertElement(element, options = {}) {
    replaceOrAppend(element, (doc) => {
      const hotbar = doc.getElementById('hotbar');
      if (hotbar?.parentElement) {
        hotbar.parentElement.insertBefore(element, hotbar);
        return null;
      }
      return doc.getElementById('ui-bottom') || doc.body;
    });
  }

  /** Slot drag and drop is delegated at the root so it survives every re-render. @override */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    this.element.addEventListener('dragover', (event) => {
      const slot = event.target?.closest?.('.cog-hotbar-hud-slot');
      if (!slot) return;
      event.preventDefault();
      slot.classList.add('drag-over');
    });
    this.element.addEventListener('dragleave', (event) => {
      event.target?.closest?.('.cog-hotbar-hud-slot')?.classList.remove('drag-over');
    });
    this.element.addEventListener('drop', (event) => {
      const slot = event.target?.closest?.('.cog-hotbar-hud-slot');
      if (!slot) return;
      event.preventDefault();
      slot.classList.remove('drag-over');
      return this._onDropOnSlot(event, slot.dataset.slot);
    });
  }

  /**
   * Store a dropped item in a hotlist slot, as the sheet does it: an item the actor lacks is embedded first, one it has is not copied again.
   * @param {DragEvent} event
   * @param {string} slot hotlist slot key, e.g. `slot3`
   */
  async _onDropOnSlot(event, slot) {
    if (!slot) return;
    let data;
    try {
      data = JSON.parse(event.dataTransfer?.getData('text/plain'));
    } catch (_) {
      return;
    }
    if (data?.type !== 'Item' || typeof globalThis.Item?.fromDropData !== 'function') return;
    const item = await globalThis.Item.fromDropData(data);
    if (!item) return;
    await assignDropToSlot(this.actor, item, { kind: 'hotlist', slot }, async (created) => {
      ensureCompendiumId(created, created._id);
      return (await this.actor.createEmbeddedDocuments('Item', [created]))?.[0];
    });
  }

  static async #onToggleCollapsed() {
    this.isCollapsed = !this.isCollapsed;
    await this.render();
  }

  static async #onAttackHit(event, target) {
    const item = findActorItem(this.actor, target.dataset.itemId);
    if (item && typeof this.actor.rollAttack === 'function') {
      await this.actor.rollAttack(item, 'hit', skipOptions(event));
    } else if (item && typeof item.roll === 'function') {
      await item.roll();
    }
  }

  static async #onAttackDamage(event, target) {
    const item = findActorItem(this.actor, target.dataset.itemId);
    if (item && (await rollDamageFromHitCard(this.actor, item)).found) return;
    if (item && typeof this.actor.rollAttack === 'function') {
      await this.actor.rollAttack(item, 'damage', skipOptions(event));
    } else if (item && typeof item.roll === 'function') {
      await item.roll('damage');
    }
  }

  static async #onCastSpell(event, target) {
    await castSpellOf(this.actor, findActorItem(this.actor, target.dataset.itemId));
  }

  static async #onSpellDamage(event, target) {
    await spellDamageOf(this.actor, findActorItem(this.actor, target.dataset.itemId), event);
  }

  static async #onSpellAttack(event, target) {
    await spellAttackOf(this.actor, findActorItem(this.actor, target.dataset.itemId), event);
  }

  static async #onToggleEquip(event, target) {
    const item = findActorItem(this.actor, target.dataset.itemId);
    if (item) {
      await setItemEquipped(item, !item.system?.equipped);
    }
  }

  /** Use a loot item, or roll a hotlisted skill. */
  static async #onUseItem(event, target) {
    const item = findActorItem(this.actor, target.dataset.itemId);
    if (!item) return;

    if (item.type === 'skill') {
      if (typeof this.actor.rollSkill === 'function') {
        return this.actor.rollSkill(item);
      }
      return;
    }
    if (typeof item.useLoot === 'function') {
      await item.useLoot();
    } else if (typeof item.roll === 'function') {
      await item.roll();
    }
  }

  static async #onClearSlot(event, target) {
    const slot = target.dataset.slot;
    if (slot) {
      await this.actor.update({ [`system.hotlist.${slot}`]: '' });
    }
  }
}

/**
 * =========================================================================
 * COGCrawlerActionHUD
 * Frameless AppV2 overlay listing all attacks and non-passive skills on the left of the screen,
 * positioned directly below v14's scene navigation (#scene-navigation); the user can drag it
 * (position kept per client) and reset it back to the anchor.
 * Open with `new COGCrawlerActionHUD(actor, token).render({ force: true })`.
 * =========================================================================
 */
export class COGCrawlerActionHUD extends COGToolApp {
  static DEFAULT_OPTIONS = {
    id: 'cog-crawler-action-hud',
    classes: ['cog-hud-overlay', HIDEABLE_HUD_CLASS, 'cog-crawler-action-hud'],
    window: { frame: false, positioned: false, resizable: false, minimizable: false },
    actions: {
      toggleCollapsed: COGCrawlerActionHUD.#onToggleCollapsed,
      resetPosition: COGCrawlerActionHUD.#onResetPosition,
      cycleCameras: COGCrawlerActionHUD.#onCycleCameras,
      attackHit: COGCrawlerActionHUD.#onAttackHit,
      attackDamage: COGCrawlerActionHUD.#onAttackDamage,
      rollSkill: COGCrawlerActionHUD.#onRollSkill,
      toggleDebuffPaused: COGCrawlerActionHUD.#onToggleDebuffPaused,
      skillDamage: COGCrawlerActionHUD.#onSkillDamage,
      castSpell: COGCrawlerActionHUD.#onCastSpell,
      spellAttack: COGCrawlerActionHUD.#onSpellAttack,
      spellDamage: COGCrawlerActionHUD.#onSpellDamage,
      evadeAllIncoming: COGCrawlerActionHUD.#onEvadeAllIncoming,
      evadeIncomingOne: COGCrawlerActionHUD.#onEvadeIncomingOne
    }
  };

  static PARTS = {
    content: { template: `${SYSTEM_PATH}/templates/apps/crawler-action-hud.hbs` }
  };

  constructor(actor, token = null, options = {}) {
    super(options);
    this.actor = actor;
    this.token = token;
    this.isCollapsed = Boolean(options.isCollapsed);
  }

  /** Nothing to show without a crawler. @override */
  _canRender(options) {
    if (!this.actor) return false;
    return super._canRender?.(options);
  }

  /**
   * Prepares the HUD's sections for the actor (`actionListView`): attacks, skills, spells and conditions, with the
   * declared attacks aimed at it and the Declare buttons.
   * @override
   */
  async _prepareContext(options = {}) {
    const context = await super._prepareContext(options);
    const list = actionListView(this.actor);
    const debuffs = debuffRows(Array.from(this.actor?.items ?? []));
    this.#addIncoming(context);
    this.#addInForce(context);
    const spellList = list.spells;
    return Object.assign(context, {
      actor: this.actor,
      token: this.token,
      crawlerName: this.actor?.name || 'Crawler',
      isCollapsed: this.isCollapsed,
      cameraArm: camerasOffered(this.actor) ? cameraArmView(this.actor) : null,
      attackMode: list.attackMode,
      attacks: list.attacks,
      skills: list.skills,
      spells: spellList,
      debuffs,
      attackCount: list.attacks.length,
      skillCount: list.skills.length,
      spellCount: spellList?.length ?? 0,
      hudText: {
        declare: actionHudText('COG.ActionHud.Declare'),
        spells: actionHudText('COG.ActionHud.Spells', { count: spellList?.length ?? 0 }),
        cast: actionHudText('COG.ActionHud.Cast')
      }
    });
  }

  /** Adds the Incoming section's data: the declared attacks aimed at this actor (null outside a started combat). */
  #addIncoming(context) {
    context.incoming = incomingAttacksView(this.actor, { tokenId: this.token?.id ?? null });
    context.incomingText = {
      title: actionHudText('COG.ActionHud.Incoming', { count: context.incoming?.rows.length ?? 0 }),
      covered: actionHudText('COG.ActionHud.Covered'),
      outOfRange: actionHudText('COG.ActionHud.OutOfRange'),
      evade: actionHudText('COG.ActionHud.Evade'),
      retry: actionHudText('COG.ActionHud.Retry'),
      area: combatText('COG.Combat.AreaShort')
    };
  }

  /** Adds the In force strip's data (`inForce`): the GM's situation marks for the scene, this token and the first target. */
  #addInForce(context) {
    const token = this.token ?? null;
    const view = situationsInForceView({
      scene: token?.document?.parent ?? token?.scene ?? globalThis.canvas?.scene ?? null,
      token,
      targetToken: Array.from(globalThis.game?.user?.targets ?? [])[0] ?? null
    });
    context.inForce = view.any ? {
      heading: attackText('COG.AttackSituation.InForce.Heading'),
      rows: view.rows,
      tooltip: view.rows.map((row) => `${row.label} (${row.note})`).join('\n')
    } : null;
  }

  /** The user's dragged position for this client, or null to use the scene-navigation anchor. */
  static get savedPosition() {
    let saved;
    try { saved = globalThis.game?.settings?.get(SYSTEM_ID, ACTION_HUD_POSITION_SETTING); } catch { saved = null; }
    if (saved?.left == null || saved?.top == null) return null;
    const left = Number(saved.left);
    const top = Number(saved.top);
    return Number.isFinite(left) && Number.isFinite(top) ? { left, top } : null;
  }

  /** Keep the panel's top-left corner inside the viewport. */
  static #clamp({ left, top }) {
    const win = globalThis.window;
    const maxLeft = Math.max(0, (win?.innerWidth ?? Infinity) - 40);
    const maxTop = Math.max(0, (win?.innerHeight ?? Infinity) - 40);
    return { left: Math.min(Math.max(0, Math.round(left)), maxLeft), top: Math.min(Math.max(0, Math.round(top)), maxTop) };
  }

  /** The default dock: just below Foundry's scene navigation (v14 `#scene-navigation`). */
  static anchorPosition() {
    const doc = globalThis.document;
    const nav = doc?.getElementById?.('scene-navigation-active') || doc?.getElementById?.('scene-navigation') || doc?.getElementById?.('navigation') || doc?.getElementById?.('scene-list');
    let top = 65;
    let left = 120;
    if (nav && typeof nav.getBoundingClientRect === 'function') {
      const rect = nav.getBoundingClientRect();
      if (rect.bottom > 0) top = Math.round(rect.bottom + 6);
      if (rect.left > 0) left = Math.round(rect.left);
    }
    return { left, top };
  }

  /** Place the panel at the user's saved position, else at the scene-navigation anchor. */
  updatePosition() {
    if (!this.element?.style) return;
    const { left, top } = COGCrawlerActionHUD.#clamp(COGCrawlerActionHUD.savedPosition ?? COGCrawlerActionHUD.anchorPosition());
    this.#applyPosition(left, top);
  }

  #applyPosition(left, top) {
    // Core's position proxy re-measures the panel against its parent element (v14 `_updatePosition`), which is null
    // while the element is detached (closing during a scene switch): a redock then threw. Skip the proxy until it is
    // in the DOM; the inline styles below are enough for a detached panel.
    if (this.position && this.element?.parentElement) Object.assign(this.position, { left, top });
    this.element.style.setProperty('--cog-action-hud-top', `${top}px`);
    this.element.style.setProperty('--cog-action-hud-left', `${left}px`);
    this.element.style.top = `${top}px`;
    this.element.style.left = `${left}px`;
  }

  /** Called by core's Draggable while the user drags the header. @override */
  setPosition(position = {}) {
    if (!this.element?.style) return this.position;
    const { left, top } = COGCrawlerActionHUD.#clamp({
      left: position.left ?? this.position.left ?? 0,
      top: position.top ?? this.position.top ?? 0
    });
    this.#applyPosition(left, top);
    return this.position;
  }

  /** Remember the current (dragged) position for this client. */
  async savePosition() {
    const { left, top } = this.position;
    await globalThis.game?.settings?.set(SYSTEM_ID, ACTION_HUD_POSITION_SETTING, { left, top });
  }

  /** Forget the dragged position and return to the anchor. */
  async resetPosition() {
    await globalThis.game?.settings?.set(SYSTEM_ID, ACTION_HUD_POSITION_SETTING, null);
    this.updatePosition();
  }

  /** Make the header a drag handle with core's Draggable. */
  #activateDrag() {
    const Draggable = globalThis.foundry?.applications?.ux?.Draggable;
    const handle = this.element?.querySelector?.('.cog-action-hud-header');
    if (!Draggable || !handle) return;
    const hud = this;
    class SavingDraggable extends Draggable {
      _onDragMouseUp(event) {
        super._onDragMouseUp(event);
        hud.savePosition();
      }
    }
    this._draggable = new SavingDraggable(this, this.element, handle, false);
  }

  /** Mount in the interface layer. @override */
  async _insertElement(element, options = {}) {
    replaceOrAppend(element, (doc) => doc.getElementById('interface') || doc.body);
  }

  /** @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    this.updatePosition();
    this.#activateDrag();
  }

  static async #onToggleCollapsed() {
    this.isCollapsed = !this.isCollapsed;
    await this.render();
  }

  /** Cycle the Playing to the Cameras choice armed for the next roll: None, Audience, AI, Sponsors (E6.10). */
  static async #onCycleCameras() {
    await this.actor.armCameras?.(nextCameraChoice(armedCamera(this.actor)));
    await this.render();
  }

  static async #onResetPosition() {
    await this.resetPosition();
  }

  static async #onAttackHit(event, target) {
    const item = findActorItem(this.actor, target.closest('[data-item-id]')?.dataset.itemId);
    if (item && typeof this.actor.rollAttack === 'function') {
      await this.actor.rollAttack(item, 'hit', skipOptions(event));
    } else if (item && typeof item.roll === 'function') {
      await item.roll();
    }
  }

  static async #onAttackDamage(event, target) {
    const item = findActorItem(this.actor, target.closest('[data-item-id]')?.dataset.itemId);
    if (item && (await rollDamageFromHitCard(this.actor, item)).found) return;
    if (item && typeof this.actor.rollAttack === 'function') {
      await this.actor.rollAttack(item, 'damage', skipOptions(event));
    } else if (item && typeof item.roll === 'function') {
      await item.roll('damage');
    }
  }

  /** Roll a skill's attack check when it is an attack skill, otherwise its skill check. */
  static async #onRollSkill(event, target) {
    const item = findActorItem(this.actor, target.closest('[data-item-id]')?.dataset.itemId);
    if (!item) return;

    const dmgData = typeof this.actor?.getSkillDamageData === 'function'
      ? this.actor.getSkillDamageData(item)
      : { hasDamage: false };
    let isAttack;
    if (item.system?.isAttack === true) {
      isAttack = true;
    } else if (item.system?.isAttack === false) {
      isAttack = false;
    } else {
      isAttack = isAttackSkill(item) || dmgData.hasDamage;
    }

    if (isAttack && typeof this.actor.rollAttack === 'function') {
      await this.actor.rollAttack(item, 'hit', skipOptions(event));
    } else if (typeof this.actor.rollSkill === 'function') {
      await this.actor.rollSkill(item);
    } else if (typeof item.roll === 'function') {
      await item.roll();
    }
  }

  /** Evade all: one Check per declared attack aimed at this crawler. A second click while it runs is ignored. */
  static async #onEvadeAllIncoming() {
    if (this._evadingAll) return;
    this._evadingAll = true;
    try {
      await evadeIncoming(this.actor, { tokenId: this.token?.id ?? null });
    } finally {
      this._evadingAll = false;
    }
    await this.render();
  }

  /** One Evade Check against the declared attack on the clicked row. */
  static async #onEvadeIncomingOne(event, target) {
    const id = target.closest('[data-declaration-id]')?.dataset.declarationId;
    if (id) await evadeDeclared(this.actor, id);
    await this.render();
  }

  static async #onCastSpell(event, target) {
    await castSpellOf(this.actor, findActorItem(this.actor, target.closest('[data-item-id]')?.dataset.itemId));
  }

  static async #onSpellAttack(event, target) {
    await spellAttackOf(this.actor, findActorItem(this.actor, target.closest('[data-item-id]')?.dataset.itemId), event);
  }

  static async #onSpellDamage(event, target) {
    await spellDamageOf(this.actor, findActorItem(this.actor, target.closest('[data-item-id]')?.dataset.itemId), event);
  }

  /** Pause or resume a debuff (owner or GM). */
  static async #onToggleDebuffPaused(event, target) {
    const item = findActorItem(this.actor, target.closest('[data-item-id]')?.dataset.itemId);
    if (item) await setDebuffPaused(item);
  }

  static async #onSkillDamage(event, target) {
    const item = findActorItem(this.actor, target.closest('[data-item-id]')?.dataset.itemId);
    if (item && (await rollDamageFromHitCard(this.actor, item)).found) return;
    if (item && typeof this.actor.rollSkillDamage === 'function') {
      await this.actor.rollSkillDamage(item, skipOptions(event));
    } else if (item && typeof this.actor.rollAttack === 'function') {
      await this.actor.rollAttack(item, 'damage', skipOptions(event));
    }
  }
}

/**
 * =========================================================================
 * COGCrawlerTokenHUD
 * Master manager orchestrating Hotbar HUD and Left Action Panel on token selection.
 * =========================================================================
 */
export class COGCrawlerTokenHUD {
  constructor() {
    this.hotbarHUD = null;
    this.actionHUD = null;
    this.activeActor = null;
    this.activeToken = null;
    this._initialized = false;
  }

  /**
   * Initializes hooks for token selection and actor updates.
   */
  init() {
    if (this._initialized) return;
    this._initialized = true;

    // Token control selection hook
    Hooks.on('controlToken', (token, controlled) => {
      this.onControlToken(token, controlled);
    });

    // Scene Navigation render hook to re-align left panel
    const redock = () => this.actionHUD?.updatePosition();
    Hooks.on('renderSceneNavigation', redock);
    // Collapsing the navigation animates its height: re-dock now and once it settles.
    Hooks.on('collapseSceneNavigation', () => {
      redock();
      globalThis.setTimeout?.(redock, 400);
    });

    // Actor update hook
    Hooks.on('updateActor', (actor) => {
      if (this.activeActor && actor && (actor.id === this.activeActor.id || actor._id === this.activeActor.id)) {
        this.render();
      }
    });

    // Item updates on active actor
    const onItemChange = (item) => {
      const actorId = item?.actor?.id || item?.parent?.id;
      if (this.activeActor && actorId && (actorId === this.activeActor.id || actorId === this.activeActor._id)) {
        this.render();
      }
    };
    Hooks.on('updateItem', onItemChange);
    Hooks.on('createItem', onItemChange);
    Hooks.on('deleteItem', onItemChange);

    // A declaration, an Evade or a new round changes the Incoming section of the action HUD.
    const onCombatChange = (combat) => {
      if (this.actionHUD && this.activeActor && combatantOfActor(combat, this.activeActor)) {
        this.actionHUD.render();
      }
    };
    // A GM mark set, cleared or lapsed by a move, or a new target, changes the In force strip of the action HUD.
    const onMarksChange = (doc, changes) => {
      if (!this.actionHUD || !changesMarks(changes)) return;
      this.actionHUD.render();
      // A move is judged by the token's position, which can still read the old square while its animation runs: draw the strip once more when it ends.
      if (movesToken(changes)) {
        Promise.resolve(doc?.object?.movementAnimationPromise).catch(() => null).then(() => this.actionHUD?.render());
      }
    };
    Hooks.on('updateToken', onMarksChange);
    Hooks.on('updateScene', onMarksChange);
    Hooks.on('targetToken', () => {
      if (this.actionHUD) this.actionHUD.render();
    });
    Hooks.on('updateCombat', onCombatChange);
    Hooks.on('deleteCombat', onCombatChange);

    // Token deletion hook
    Hooks.on('deleteToken', (token) => {
      if (this.activeToken && (token.id === this.activeToken.id || token._id === this.activeToken._id)) {
        this.close();
      }
    });

    // Canvas ready / reload
    Hooks.on('canvasReady', () => {
      this.syncControlledToken();
    });

    // Window resize
    if (globalThis.window?.addEventListener) {
      globalThis.window.addEventListener('resize', () => {
        redock();
      });
    }
  }

  /**
   * Detects currently controlled crawler token on canvas.
   * @returns {object|null}
   */
  getControlledCrawler() {
    const controlled = globalThis.canvas?.tokens?.controlled || [];
    if (!Array.isArray(controlled) || controlled.length === 0) return null;
    return controlled.find(t => hudActorOffered(t.actor)) || null;
  }

  /**
   * Syncs HUD state with canvas controlled tokens.
   */
  syncControlledToken() {
    const crawlerToken = this.getControlledCrawler();
    if (crawlerToken) {
      this.updateForToken(crawlerToken);
    } else {
      this.close();
    }
  }

  /**
   * Handles controlToken hook event.
   */
  onControlToken(token, controlled) {
    if (controlled) {
      if (hudActorOffered(token?.actor)) {
        this.updateForToken(token);
        return;
      }
    }
    // Check if any other crawler remains controlled
    this.syncControlledToken();
  }

  /**
   * Updates and renders both HUDs for a given crawler token.
   */
  async updateForToken(token) {
    if (!token || !hudActorOffered(token.actor)) {
      return this.close();
    }
    const actor = token.actor;
    this.activeToken = token;
    this.activeActor = actor;
    // A close() or a newer control change during an awaited close() supersedes this update.
    const superseded = () => this.activeActor?.id !== actor.id || this.activeToken !== token;

    if (!hotbarOffered(actor)) {
      if (this.hotbarHUD) {
        const stale = this.hotbarHUD;
        this.hotbarHUD = null;
        await stale.close();
        if (superseded()) return;
      }
    } else if (!this.hotbarHUD || this.hotbarHUD.actor?.id !== actor.id) {
      if (this.hotbarHUD) await this.hotbarHUD.close();
      if (superseded()) return;
      this.hotbarHUD = new COGCrawlerHotbarHUD(actor, token);
    } else {
      this.hotbarHUD.actor = actor;
      this.hotbarHUD.token = token;
    }

    if (!this.actionHUD || this.actionHUD.actor?.id !== actor.id) {
      if (this.actionHUD) await this.actionHUD.close();
      if (superseded()) return;
      this.actionHUD = new COGCrawlerActionHUD(actor, token);
    } else {
      this.actionHUD.actor = actor;
      this.actionHUD.token = token;
    }

    await Promise.all([
      this.hotbarHUD?.render({ force: true }),
      this.actionHUD.render({ force: true })
    ]);
  }

  /**
   * Re-renders active HUDs with current data.
   */
  async render() {
    if (!this.activeActor) return;
    const promises = [];
    if (this.hotbarHUD) promises.push(this.hotbarHUD.render());
    if (this.actionHUD) promises.push(this.actionHUD.render());
    await Promise.all(promises);
  }

  /**
   * Closes both HUDs and clears references.
   */
  async close() {
    const promises = [];
    if (this.hotbarHUD) promises.push(this.hotbarHUD.close());
    if (this.actionHUD) promises.push(this.actionHUD.close());
    this.hotbarHUD = null;
    this.actionHUD = null;
    this.activeActor = null;
    this.activeToken = null;
    await Promise.all(promises);
  }
}

/**
 * Singleton instance and initialization function.
 */
let crawlerTokenHUDInstance = null;

export function getCrawlerTokenHUD() {
  if (!crawlerTokenHUDInstance) {
    crawlerTokenHUDInstance = new COGCrawlerTokenHUD();
  }
  return crawlerTokenHUDInstance;
}

export function initCrawlerTokenHUD() {
  const hud = getCrawlerTokenHUD();
  hud.init();
  return hud;
}
