/**
 * Drops on an item: what each dropped document does to the item (the item sheet's routing), and the app-side
 * plumbing that turns a browser drop into a document (`resolveDropDocument`, `bindDocumentDrops`).
 */
import { getDragDropClass } from '../../compat.mjs';
import { itemIdentifier } from '../../utils/identifier.mjs';
import { blueprintOutputOf } from '../../utils/crafting/gear-recipe.mjs';
import { appendOutcome, buffUseRow, debuffUseRow } from '../../utils/loot/outcome-rows.mjs';
import { isBlueprintLootType, isLootBoxType } from '../../models/items/loot-model.mjs';
import { lootCreateType, USABLE_LOOT_CREATE_TYPES } from '../../data/builders/loot-create-types.mjs';
import { itemBoxHost } from './box-host.mjs';
import { dropBoxItem, dropBoxTable, dropRewardBoxTemplate } from './actions-loot-box.mjs';
import { dropDeityEffect } from './deity-effects.mjs';
import { addGearGrant, GEAR_GRANT_KINDS } from './gear-grants.mjs';

/** Dropping an item on a blueprint (or picking one, 13.2) names it as the item the blueprint makes (item mode). */
export async function dropBlueprintOutput(host, item) {
  if (!item?.name) return null;
  const output = blueprintOutputOf(item);
  await host.update({ 'system.blueprint.output': output, 'system.blueprint.mode': 'item' });
  return output;
}

/** Whether a dropped buff or debuff on this loot item becomes an outcome row: the item runs outcomes when used, and the item is not a box. */
function takesUseDrop(host, item) {
  return host?.type === 'loot' && USABLE_LOOT_CREATE_TYPES.includes(lootCreateType(host.system?.lootType)) && ['buff', 'debuff'].includes(item?.type);
}

/** A buff or debuff dropped on a consumable becomes what the Workbench's "grant a buff" / "inflict a debuff" part writes (Question 5035 (a)). */
async function dropUseOutcome(host, item) {
  const identifier = itemIdentifier(item);
  if (!identifier) return null;
  const row = item.type === 'buff' ? buffUseRow(identifier) : debuffUseRow(identifier);
  const update = appendOutcome(host.system, row);
  await host.update(update);
  return update['system.outcomes'];
}

/**
 * Which of the sheet's own drop rules an Item dropped on `host` takes, or null when the sheet gives it no meaning (the one
 * rule `dropItemOnItem` runs and the Workbench asks before it reads a drop as "Start from").
 * @param {{ type?: string, system?: object }} host The item dropped on.
 * @param {{ type?: string }} item The dropped item (its creation data or a document).
 * @param {{ editable?: boolean }} [options]
 * @returns {'box'|'reward'|'deity'|'blueprint'|'grant'|'use'|null}
 */
export function itemDropRoute(host, item, { editable = true } = {}) {
  if (!editable) return null;
  if (host?.type === 'loot' && isLootBoxType(host.system?.lootType)) return 'box';
  if (host?.type === 'achievement') return 'reward';
  if (host?.type === 'deity') return 'deity';
  if (host?.type === 'loot' && isBlueprintLootType(host.system?.lootType)) return 'blueprint';
  if (host?.type === 'gear' && GEAR_GRANT_KINDS.includes(item?.type)) return 'grant';
  if (takesUseDrop(host, item)) return 'use';
  return null;
}

/**
 * An Item dropped on an item. A loot box takes it as a row, an achievement as a reward box, a deity as a gift (in the
 * `zone` it landed on), a blueprint as its output, a buff or debuff dropped on a consumable as a use. A skill or spell dropped on gear adds a skill/spell bonus row
 * (`grants`, by identifier): a new skill row is +1, a new spell row grants the spell at Rank 1, and dropping one the
 * gear already names adds +1 to it.
 * @param {Item} host The item dropped on.
 * @param {Item} item The dropped item.
 * @param {{editable?: boolean, zone?: string}} [options]
 */
export async function dropItemOnItem(host, item, { editable, zone } = {}) {
  const route = itemDropRoute(host, item, { editable });
  if (route === 'box') return dropBoxItem(itemBoxHost(host, { editable }), item);
  if (route === 'reward') return dropRewardBoxTemplate(host, item);
  if (route === 'deity') return dropDeityEffect(host, item, zone);
  if (route === 'blueprint') return dropBlueprintOutput(host, item);
  if (route === 'use') return dropUseOutcome(host, item);
  if (route !== 'grant') return null;
  const identifier = itemIdentifier(item);
  if (!identifier) return null;
  const label = String(item.name ?? '').trim();
  const { rows, row } = addGearGrant(host.system?.grants, { kind: item.type, identifier, label }, { value: 1 });
  if (!row) return null;
  await host.update({ 'system.grants': rows });
  globalThis.ui?.notifications?.info(`Added "${label || identifier}" ${item.type} bonus to ${host.name}.`);
  return rows;
}

/** An Actor dropped on a patron item is the person the patron is (`system.actorUuid`). */
export async function dropActorOnItem(host, actor, { editable } = {}) {
  if (!editable || host?.type !== 'patron' || !actor?.uuid) return null;
  await host.update({ 'system.actorUuid': actor.uuid });
  return actor;
}

/**
 * A RollTable dropped on a loot box becomes a `table` row; a RollTable anywhere else is handled and ignored (`null`).
 * Any other document returns `undefined`: not an item drop, the caller continues with its own routing.
 */
export async function dropDocumentOnItem(host, doc, { editable } = {}) {
  if (doc?.documentName !== 'RollTable') return undefined;
  if (editable && host?.type === 'loot' && isLootBoxType(host.system?.lootType)) return dropBoxTable(itemBoxHost(host, { editable }), doc);
  return null;
}

/**
 * The document a drop event carries: `undefined` when the event carries no recognisable payload (or `accept` aborts
 * it), `null` when the payload names no document.
 * @param {DragEvent} event
 * @param {(data: object) => boolean} [accept] Return false to abort the drop.
 */
export async function resolveDropDocument(event, accept = () => true) {
  const TextEditorClass = globalThis.foundry?.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
  const data = TextEditorClass.getDragEventData(event);
  if (!data?.type || !accept(data)) return undefined;
  const documentClass = CONFIG[data.type]?.documentClass;
  return (await documentClass?.fromDropData?.(data)) ?? null;
}

/**
 * Bind the app's `DRAG_DROP` configs once per root element (the element persists across renders), calling the app's
 * `_canDragStart`, `_canDragDrop`, `_onDragStart`, `_onDragOver` and `_onDrop`.
 */
export function bindDocumentDrops(app) {
  if (app._dragDropBoundTo === app.element) return;
  app._dragDropBoundTo = app.element;
  const DragDropClass = getDragDropClass();
  app._dragDrop = (app.constructor.DRAG_DROP ?? []).map((config) => new DragDropClass({
    dragSelector: config.dragSelector,
    dropSelector: config.dropSelector,
    permissions: {
      dragstart: app._canDragStart.bind(app),
      drop: app._canDragDrop.bind(app)
    },
    callbacks: {
      dragstart: app._onDragStart.bind(app),
      dragover: app._onDragOver.bind(app),
      drop: app._onDrop.bind(app)
    }
  }).bind(app.element));
}
