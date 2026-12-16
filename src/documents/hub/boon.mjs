/**
 * src/documents/hub/boon.mjs
 * An NPC's boon (10.78 D6, 6.7): one buff the GM hands to the crawlers the NPC has won over. The row holds a buff
 * identifier (`boon.buff`); giving it lands one copy per crawler through `landBuff` (the second-copy confirm and the repeat
 * rule apply) stamped with `appliedBy { sourceUuid: <hub page>, sourceName: <NPC>, boon: <row id> }`, so "End boon" finds
 * exactly those copies and no others. GM only. Nothing here changes the NPC's status.
 */
import { boonLineHtml } from '../../chat/hub-card.mjs';
import { findWorldBuff } from '../../content/catalog-lookup.mjs';
import { resolveTargetActors } from '../../chat/actions/targets.mjs';
import { landBuff } from '../actor/item-buffs.mjs';
import { appliedByOf, buffCopyData } from '../../utils/effects/applied-buff.mjs';
import { withFlags } from '../../utils/flags.mjs';
import { hasPlayerOwner } from '../../utils/owner-recipients.mjs';
import { npcNameOf } from './roster.mjs';

const isGM = () => globalThis.game?.user?.isGM === true;
const npcRow = (page, npcId) => (Array.isArray(page?.system?.npcs) ? page.system.npcs : []).find((r) => r?.id === npcId) ?? null;
const boonIdentifier = (row) => String(row?.boon?.buff ?? '').trim();

/** Who the GM is likely to mean: the targeted or selected tokens' actors, else every crawler a player owns. @returns {Actor[]} */
export function boonCandidates() {
  const picked = resolveTargetActors();
  if (picked.length) return picked;
  return Array.from(globalThis.game?.actors ?? []).filter((a) => a.type === 'crawler' && hasPlayerOwner(a));
}

/** Item data of a world buff Item, in force. */
function worldBuffData(item) {
  const data = structuredClone(item.toObject?.() ?? item);
  delete data._id;
  data.system = { ...(data.system ?? {}), active: true };
  return data;
}

/**
 * The buff item data an NPC's boon lands as: a world buff by identifier, else the catalog's, else a plain buff named for the
 * identifier; stamped with where it came from.
 * @returns {object|null} null when the row has no boon
 */
export function boonData(page, row, npcName = String(row?.name ?? '')) {
  const identifier = boonIdentifier(row);
  if (!identifier) return null;
  const world = findWorldBuff(identifier);
  const data = world ? worldBuffData(world) : buffCopyData(identifier, { fallbackName: identifier });
  data.system = { ...data.system, identifier: data.system?.identifier || identifier };
  return withFlags(data, { appliedBy: { messageId: '', sourceUuid: String(page.uuid ?? ''), sourceName: npcName, boon: String(row.id ?? '') } });
}

/**
 * Land the boon on each actor and post one line.
 * @param {object} page the hub page
 * @param {string} npcId
 * @param {Actor[]} actors
 * @returns {Promise<{ given: Actor[], declined: Actor[] }>}
 */
export async function giveBoon(page, npcId, actors) {
  const out = { given: [], declined: [] };
  const row = npcRow(page, npcId);
  const npc = row ? await npcNameOf(row) : '';
  const data = isGM() && row ? boonData(page, row, npc) : null;
  if (!data) return out;
  for (const actor of actors ?? []) {
    const landed = await landBuff(actor, structuredClone(data));
    (landed.action === 'declined' ? out.declined : out.given).push(actor);
  }
  if (out.given.length) {
    await globalThis.ChatMessage.create({ content: boonLineHtml({ event: 'give', npc, buff: String(data.name ?? ''), names: out.given.map((a) => a.name) }) });
  }
  return out;
}

/** The world's actors and the viewed scene's token actors, each once. */
function actorsToSearch() {
  const seen = new Set();
  const list = [...Array.from(globalThis.game?.actors ?? []), ...Array.from(globalThis.canvas?.scene?.tokens ?? []).map((t) => t?.actor)];
  return list.filter((a) => {
    const key = a?.uuid ?? a?.id;
    if (!a || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** The buff copies this page and this NPC row handed out. @returns {Array<{ actor: Actor, item: Item }>} */
export function boonHolders(page, npcId) {
  const out = [];
  for (const actor of actorsToSearch()) {
    for (const item of actor.items ?? []) {
      const by = item.type === 'buff' ? appliedByOf(item) : null;
      if (by && by.sourceUuid === page?.uuid && by.boon === npcId) out.push({ actor, item });
    }
  }
  return out;
}

/** Delete every copy of this NPC's boon and post one line. @returns {Promise<number>} how many were deleted */
export async function endBoon(page, npcId) {
  if (!isGM()) return 0;
  const holders = boonHolders(page, npcId);
  if (!holders.length) return 0;
  for (const { item } of holders) await item.delete();
  const row = npcRow(page, npcId);
  const npc = row ? await npcNameOf(row) : '';
  await globalThis.ChatMessage.create({
    content: boonLineHtml({ event: 'end', npc, buff: String(holders[0].item.name ?? ''), names: [...new Set(holders.map((h) => h.actor.name))] })
  });
  return holders.length;
}
