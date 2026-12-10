/**
 * Gear Sets: the world's gear set definitions (name, piece count, the Buff the full set holds, a description). Shipped and
 * module sets are read-only here; "Replace in this world" copies one into the world, where it can be tuned and later
 * reverted. Anyone who may create items edits any world set (Question G14 (a)); every write goes through
 * `writeGearSet` (the GM relay for a player), which stamps who saved it last. Opened from a Configure Settings menu button
 * and from the gear sheet's "Manage sets".
 */
import { COGToolApp } from './tool-app.mjs';
import { COGBuffDebuffManager } from './buff-manager.mjs';
import { SYSTEM_PATH } from '../constants.mjs';
import { findConditionEntry, findWorldBuff } from '../content/catalog-lookup.mjs';
import {
  GEAR_SET_MAX_SIZE, GEAR_SET_MIN_SIZE, gearSetDefProblem, gearSetsInOrder, isRegisteredGearSet
} from '../data/rules/gear-sets.mjs';
import { writeGearSet } from '../documents/gear-sets-relay.mjs';
import { userCanCreateItems } from '../documents/item/item-create-permission.mjs';
import { isNoGmReason } from '../utils/gm-relay.mjs';
import { slugifyIdentifier } from '../utils/identifier.mjs';
import { localiseKey as t } from '../utils/lang-text.mjs';

/** The size a new set starts with (the smallest the picker allows). */
const NEW_SET_SIZE = GEAR_SET_MIN_SIZE;

/** The name of a Buff reference as the library or the world holds it; the reference itself when nothing answers to it ('' for none). */
function buffName(ref) {
  if (!ref) return '';
  return (findConditionEntry('buffs', ref) ?? findWorldBuff(ref))?.name ?? '';
}

export class COGGearSetsApp extends COGToolApp {
  static DEFAULT_OPTIONS = {
    id: 'cog-gear-sets',
    classes: ['cog-sheet-window', 'cog-gear-sets-window'],
    position: { width: 760, height: 'auto' },
    window: { icon: 'fa-solid fa-shirt', resizable: true },
    actions: {
      newGearSet: COGGearSetsApp.#onNew,
      saveGearSetField: COGGearSetsApp.#onSaveField,
      pickGearSetBuff: COGGearSetsApp.#onPickBuff,
      clearGearSetBuff: COGGearSetsApp.#onClearBuff,
      replaceGearSet: COGGearSetsApp.#onReplace,
      revertGearSet: COGGearSetsApp.#onRevert,
      deleteGearSet: COGGearSetsApp.#onDelete
    }
  };

  static PARTS = {
    body: { template: `${SYSTEM_PATH}/templates/apps/gear-sets/body.hbs`, scrollable: [''] }
  };

  constructor(options = {}) {
    super(options);
    this.options.window.title = t('COG.GearSets.Window.Title');
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const canEdit = userCanCreateItems(globalThis.game?.user);
    const userName = (id) => globalThis.game?.users?.get?.(id)?.name ?? '';
    context.canEdit = canEdit;
    context.minSize = GEAR_SET_MIN_SIZE;
    context.maxSize = GEAR_SET_MAX_SIZE;
    context.newSize = NEW_SET_SIZE;
    context.rows = gearSetsInOrder().map((def) => {
      const world = def.source === 'world';
      const replaced = world && isRegisteredGearSet(def.id);
      const editor = world ? userName(def.editedBy) : '';
      const name = buffName(def.buff);
      return {
        id: def.id,
        label: def.label,
        size: def.size,
        description: def.description,
        buff: def.buff,
        buffName: name || def.buff,
        buffMissing: Boolean(def.buff) && !name,
        world,
        replaced,
        editable: canEdit && world,
        canReplace: canEdit && !world,
        sourceLabel: t(replaced ? 'COG.GearSets.Window.SourceReplaced' : (world ? 'COG.GearSets.Window.SourceWorld' : 'COG.GearSets.Window.SourceShipped')),
        editedByLine: editor ? t('COG.GearSets.Window.EditedBy', { name: editor }) : ''
      };
    });
    return context;
  }

  /** The row element and set id an action's control sits in. */
  static #rowOf(target) {
    const row = target?.closest?.('[data-set-id]');
    return { row, id: String(row?.dataset?.setId ?? '') };
  }

  /** Write one op and draw the result: a refusal says so (the relay already warned about a missing GM or socketlib). */
  async #write(op, set) {
    const result = await writeGearSet(op, set);
    if (!result.ok && !isNoGmReason(result.reason)) globalThis.ui?.notifications?.warn?.(t('COG.GearSets.Window.Refused'));
    return this.render();
  }

  /** Save a definition, or warn why it cannot be one. */
  async #save(def) {
    if (gearSetDefProblem(def)) {
      globalThis.ui?.notifications?.warn?.(t('COG.GearSets.Window.Invalid', { min: GEAR_SET_MIN_SIZE, max: GEAR_SET_MAX_SIZE }));
      return this.render();
    }
    return this.#write('upsert', def);
  }

  /** The set as it stands in the window's own list. */
  #current(id) {
    return gearSetsInOrder().find((def) => def.id === id);
  }

  /** "+ New set": the id is slugged from the name and fixed after; a taken id is refused. */
  static async #onNew() {
    const root = this.element;
    const label = String(root?.querySelector('[data-new-label]')?.value ?? '').trim();
    const size = Number(root?.querySelector('[data-new-size]')?.value);
    const id = slugifyIdentifier(label);
    if (this.#current(id)) {
      globalThis.ui?.notifications?.warn?.(t('COG.GearSets.Window.IdTaken', { id }));
      return undefined;
    }
    return this.#save({ id, label, size, buff: '', description: '' });
  }

  /** A change in a row's name, size or description. */
  static async #onSaveField(event, target) {
    const { row, id } = COGGearSetsApp.#rowOf(target);
    const def = this.#current(id);
    if (!def || def.source !== 'world') return undefined;
    const read = (field) => row.querySelector(`[data-field="${field}"]`)?.value;
    return this.#save({ ...def, label: String(read('label') ?? def.label).trim(), size: Number(read('size')), description: String(read('description') ?? '') });
  }

  /** Choose the full-set Buff from the buff library. */
  static async #onPickBuff(event, target) {
    const def = this.#current(COGGearSetsApp.#rowOf(target).id);
    if (!def || def.source !== 'world') return;
    new COGBuffDebuffManager({
      onPick: async (data) => {
        const ref = String(data?.system?.identifier || data?._id || data?.id || '');
        if (ref) await this.#save({ ...def, buff: ref });
      }
    }).render({ force: true });
  }

  static async #onClearBuff(event, target) {
    const def = this.#current(COGGearSetsApp.#rowOf(target).id);
    if (def?.source === 'world') await this.#save({ ...def, buff: '' });
  }

  /** "Replace in this world": a world copy of a shipped set, to tune. */
  static async #onReplace(event, target) {
    const def = this.#current(COGGearSetsApp.#rowOf(target).id);
    if (def) await this.#save({ id: def.id, label: def.label, size: def.size, buff: def.buff, description: def.description });
  }

  /** "Revert": the world's copy goes, the shipped set shows again. */
  static async #onRevert(event, target) {
    const { id } = COGGearSetsApp.#rowOf(target);
    if (id) await this.#write('revert', { id });
  }

  static async #onDelete(event, target) {
    const { id } = COGGearSetsApp.#rowOf(target);
    if (id) await this.#write('delete', { id });
  }
}

/** The Configure Settings menu type: renders nothing itself and hands over to the single Gear Sets window. */
export class COGGearSetsLauncher extends COGToolApp {
  /** @override */
  async render() {
    await COGGearSetsApp.open();
    return this;
  }
}
