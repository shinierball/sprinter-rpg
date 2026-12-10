/**
 * Item and actor drops onto the crawler sheet.
 *
 * Items: race/class apply, a deity is learned of and a patron added as a prospect, drops onto a hotlist or external buff slot
 * assign the slot, owned items re-sort, spells are unique per actor (rank raised instead),
 * loot stacks by entry, everything else is created with its source recorded in system flags. "The same entry" is
 * the same compendium source or `system.identifier` (`isSameOwnedEntry`); names never match.
 * Actors: on a crawler, pets and vehicles bond and a personal space links.
 */
import { withCompendiumLink } from '../../utils/compendium/link-flags.mjs';
import { isSameOwnedEntry } from '../../utils/character/owned-entry.mjs';
import { transformationOfItem } from '../../utils/character/overlay-state.mjs';
import { addKnownDeity } from '../../documents/actor/worship.mjs';
import { addPatronProspect } from '../../documents/actor/patronage.mjs';
import { landBuff } from '../../documents/actor/item-buffs.mjs';
import { withFlags } from '../../utils/flags.mjs';
import { withLandingRank } from '../../utils/effects/buff-rank-prompt.mjs';
import { confirmSponsorAdd } from '../../documents/actor/sponsor-limits.mjs';
import { withRuleBreak } from '../../utils/rule-break.mjs';
import { getItemAllTags } from '../../documents/active-tags.mjs';
import { MOB_SPEC_TAGS } from '../../data/mob-creation-rules.mjs';
import { promptChoicePicks } from '../../utils/ui/choice-picker.mjs';
import { sourceLabel } from '../../utils/effects/row-source-label.mjs';
import { withGiverStamp, mergeHistoryUpdate } from '../../documents/item/item-history-record.mjs';
import { isContainer, containerOf } from '../../utils/gear/containers.mjs';
import { isInventoryItem } from '../../utils/document-types.mjs';
import { dropContainerTree } from '../../documents/item/container-moves.mjs';
import { dropOwnItem, dropPlace, withPlace } from './container-actions.mjs';

/** Drop target attribute values (`data-drop-target`) and the actor field each slot writes. */
const SLOT_DROP_TARGETS = Object.freeze({
  hotlist: { path: 'system.hotlist', accepts: () => true, sameKind: (a, b) => a.type === b.type },
  externalBuff: { path: 'system.attributes.externalBuffs', accepts: (item) => item.type === 'buff', sameKind: (a, b) => b.type === 'buff' }
});

export function isOwnedBy(item, actor) {
  return item.parent === actor || Boolean(item.parent?.uuid && item.parent.uuid === actor.uuid);
}

/** The `{ kind, slot }` slot a drop event landed on, or null. */
function dropSlot(event) {
  const el = event?.target?.closest?.('[data-drop-target]');
  const kind = el?.dataset?.dropTarget;
  const slot = el?.dataset?.slot;
  return SLOT_DROP_TARGETS[kind] && slot ? { kind, slot } : null;
}

/** Creation data for a dropped item, with its origin recorded for spell idempotence. */
export function dropCreateData(item) {
  const data = withGiverStamp(item.toObject(), item);
  return item.uuid ? withCompendiumLink(data, item.id, item.uuid) : data;
}

async function createDropped(sheet, item, event, data = dropCreateData(item)) {
  const created = await sheet._onDropItemCreate(data, event);
  return Array.isArray(created) ? created[0] : created;
}

/**
 * Assign a dropped item to a hotlist / buff slot, embedding it first (through `create(data)`, which returns the created
 * item) when the actor lacks it. The sheet's drop and the Token HUD hot bar's drop both come through here.
 */
export async function assignDropToSlot(actor, item, { kind, slot }, create) {
  const cfg = SLOT_DROP_TARGETS[kind];
  const field = `${cfg.path}.${slot}`;
  if (isOwnedBy(item, actor)) {
    await actor.update({ [field]: item.id });
    return item;
  }
  const existing = actor.items.find(i => i.id === item.id || (cfg.sameKind(item, i) && isSameOwnedEntry(i, dropCreateData(item))));
  if (existing) {
    await actor.update({ [field]: existing.id });
    return existing;
  }
  const data = item.type === 'buff'
    ? await withLandingRank(dropCreateData(item))
    : dropCreateData(item);
  if (!data) return null;
  const created = await create(data);
  if (created?.id) await actor.update({ [field]: created.id });
  return created;
}

/** Assign a dropped item to a hotlist / buff slot of the sheet's actor. */
function dropOnSlot(sheet, event, item, target) {
  return assignDropToSlot(sheet.actor, item, target, (data) => createDropped(sheet, item, event, data));
}

/**
 * An owned item of the same type that is the same entry (compendium source or identifier) as the dropped one. With a
 * `place` (a container id, '' for loose; containers, 12.36) only a stack in that same place counts.
 */
function ownedEntry(actor, item, place = null) {
  const data = dropCreateData(item);
  return actor.items.find(i => i.type === item.type && isSameOwnedEntry(i, data) && (place === null || (containerOf(i)?.id ?? '') === place)) ?? null;
}

/**
 * Crawler-specific handling of a dropped Item document. Returns `undefined` when the drop
 * should fall through to the base behaviour (sort an owned item, create anything else).
 * @param {COGCrawlerSheet} sheet
 * @param {DragEvent} event
 * @param {Item} item
 */
export async function dropItem(sheet, event, item) {
  const actor = sheet.actor;
  const interactive = typeof document !== 'undefined';
  // Containers (12.36): an own row dropped on a container goes in; a dropped item lands in the place it was dropped on

  // A form race an affliction embeds is the affliction's, not a race to apply (D4); one dropped from another actor is a race like any other (its flags are stripped on landing)
  if (item.type === 'race' && !(transformationOfItem(item) && isOwnedBy(item, actor))) {
    await actor.applyRace(item, { interactive });
    return item;
  }
  if (item.type === 'class') {
    await actor.applyClass(item, { interactive });
    return item;
  }
  if (item.type === 'patron' && !isOwnedBy(item, actor)) {
    await addPatronProspect(actor, item);
    return item;
  }
  if (item.type === 'deity') {
    if (!isOwnedBy(item, actor)) {
      await addKnownDeity(actor, item, { via: globalThis.game?.user?.isGM ? 'gm' : 'seen' });
      return item;
    }
  }

  const slot = dropSlot(event);
  if (slot && SLOT_DROP_TARGETS[slot.kind].accepts(item)) return dropOnSlot(sheet, event, item, slot);

  // Owned items dropped elsewhere on the sheet only re-sort.
  if (isOwnedBy(item, actor)) return dropOwnItem(sheet, event, item);

  // A container from another actor comes with everything inside it, landing where it was dropped (D6)
  const tree = await dropContainerTree(item, actor, dropPlace(actor, event));
  if (tree !== undefined) return tree;

  if (item.type === 'spell') {
    const existing = ownedEntry(actor, item);
    if (existing) {
      const incoming = Number(item.system?.rank) || 1;
      if (incoming > (Number(existing.system?.rank) || 1)) await existing.update({ 'system.rank': incoming });
      ui.notifications?.info(`${actor.name} already knows "${existing.name}".`);
      return existing;
    }
  }

  if (item.type === 'loot' && !isContainer(item)) {
    const existing = ownedEntry(actor, item, dropPlace(actor, event));
    if (existing) {
      const addQty = Number(item.system?.quantity) || 1;
      const total = (Number(existing.system?.quantity) || 1) + addQty;
      await existing.update({ 'system.quantity': total, ...mergeHistoryUpdate(existing, item) });
      ui.notifications?.info(`Added ${addQty}x "${item.name}" (total: ${total}).`);
      return existing;
    }
  }

  if (item.type === 'buff') return dropMinionAwareBuff(actor, item);

  // 10.74: a Debuff lands through `applyCondition` (immunity question, repeat rule), as a chat Apply card does.
  if (item.type === 'debuff') return dropDebuffOn(actor, item);

  if (item.type === 'sponsor') {
    const added = await confirmSponsorAdd(actor, { name: item.name });
    if (!added.ok) return null;
    const data = dropCreateData(item);
    return createDropped(sheet, item, event, added.ruleBreak ? withRuleBreak(data, added.reason) : data);
  }

  return createDropped(sheet, item, event, isInventoryItem(item) ? withPlace(dropCreateData(item), dropPlace(actor, event)) : undefined);
}

/** A Debuff dropped on an actor's sheet lands through `applyCondition`, keeping the dropped data's flags and compendium link (10.74). */
export function dropDebuffOn(actor, item) {
  return actor.applyCondition(dropCreateData(item), { keepSourceData: true });
}

/** A buff dropped on the sheet body lands in force and timed, through the one landing rule. Returns the copy, or null when declined. */
async function dropBuffOnBody(actor, item, casterUuid = '') {
  const data = withFlags(dropCreateData(item), { appliedBy: { messageId: '', sourceName: sourceLabel(item), ...(casterUuid ? { casterUuid } : {}) } });
  data.system = { ...data.system, active: true };
  const ranked = await withLandingRank(data);
  if (!ranked) return null;
  const { item: copy } = await landBuff(actor, ranked, { options: { interactive: typeof document !== 'undefined' } });
  return copy;
}

/**
 * A buff dropped on the sheet body, with a minion buff (`mob.minion`) asking who controls the minion (core book p. 233: the
 * buff's caster is its controller). A player with one crawler of their own to name is not asked; with no crawler to name the
 * buff lands with no controller (it is then never gated); Cancel lands nothing.
 * @returns {Promise<Item|null>}
 */
async function dropMinionAwareBuff(actor, item) {
  if (!getItemAllTags(item).has(MOB_SPEC_TAGS.minion)) return dropBuffOnBody(actor, item);
  const world = Array.from(globalThis.game?.actors ?? []).filter((a) => a.type === 'crawler' && a.uuid !== actor.uuid);
  if (!world.length) return dropBuffOnBody(actor, item);
  const mine = world.filter((a) => a.isOwner);
  if (!globalThis.game.user?.isGM && mine.length === 1) return dropBuffOnBody(actor, item, mine[0].uuid);
  const own = globalThis.game.user?.character?.uuid;
  const ordered = [...world.filter((a) => a.uuid === own), ...world.filter((a) => a.uuid !== own)];
  const picks = await promptChoicePicks({
    title: 'Who controls this minion?',
    entries: [{ key: 'controller', label: `Controller of ${item.name}`, candidates: ordered.map((a) => ({ value: a.uuid, label: a.name })) }]
  });
  if (!picks?.controller) return null;
  return dropBuffOnBody(actor, item, picks.controller);
}

/**
 * A dropped Actor on a crawler sheet: bond a pet or vehicle, or link a personal space. Pet and mercenary sheets
 * ignore actor drops (a pet must not bond a vehicle or another pet). Other actor types are ignored.
 * @returns {Promise<Actor|null>}
 */
export async function dropActor(sheet, event, dropped) {
  const actor = sheet.actor;
  if (actor.type !== 'crawler') return null;
  if (dropped.type === 'pet' || dropped.type === 'mount_vehicle') {
    await actor.bondCompanion(dropped);
  } else if (dropped.type === 'personal_space') {
    await actor.linkPersonalSpace(dropped);
  } else {
    return null;
  }
  await sheet.render();
  return dropped;
}
