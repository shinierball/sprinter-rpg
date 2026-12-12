/**
 * The class-companion offer card: a whispered chat card, one Create button per companion
 * entry a race or class gave. Kept apart from `class-companions.mjs` (the create and its relay) so the applier can post it
 * without importing the pet bond and its ownership relay.
 */
import { ownerAndGmIds } from '../../utils/owner-recipients.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { withFlags } from '../../utils/flags.mjs';
import { baseActorOf } from './token-base-actor.mjs';

export const CLASS_COMPANION_FLAG = 'classCompanion';
const CLASS_COMPANION_ACTION = 'crawlerCreateClassCompanion';

/**
 * The card that offers a source's companions: one Create button per entry. The button names no actor and no entry text:
 * the card's flag does (`{ actorUuid, sourceKey, sourceName, entries: [{ index, label, kind }] }`).
 * @param {Actor} crawler
 * @param {{ sourceKey: string, sourceName?: string, entries: Array<{ index: number, label: string, kind: string }> }} offer
 * @returns {Promise<ChatMessage|null>} null when there is nothing to offer
 */
export async function offerClassCompanions(crawler, { sourceKey, sourceName = '', entries } = {}) {
  const actor = baseActorOf(crawler);
  const list = (Array.isArray(entries) ? entries : []).map((e) => ({ index: Number(e.index), label: String(e.label ?? ''), kind: e.kind === 'mount' ? 'mount' : 'pet' }));
  if (!actor || !sourceKey || !list.length) return null;
  const rows = list.map((e) => `<li>${escapeAttr(e.label)} <button type="button" class="cog-btn cog-btn-primary" data-action="${CLASS_COMPANION_ACTION}" data-index="${Number(e.index)}"><i class="fa-solid fa-paw"></i> Create</button></li>`).join('');
  const content = `<div class="cog-chat-card cog-class-companion-card">
    <header class="cog-card-header"><h3><i class="fa-solid fa-paw"></i> ${escapeAttr(sourceName || 'Class')} gives a companion</h3></header>
    <div class="cog-card-body"><p>${escapeAttr(actor.name)} may create:</p><ul>${rows}</ul></div>
  </div>`;
  return globalThis.ChatMessage?.create?.(withFlags({
    speaker: globalThis.ChatMessage?.getSpeaker?.({ actor }),
    whisper: ownerAndGmIds([actor]),
    content
  }, { [CLASS_COMPANION_FLAG]: { actorUuid: actor.uuid, sourceKey, sourceName: String(sourceName), entries: list } })) ?? null;
}

/**
 * The line that follows a Create (design D5): "Created: <name>", whispered to the same readers as the offer card, so the card's
 * Create button is answered where the players look. The card itself is not rewritten: a player may not update a GM's message.
 * @param {Actor} crawler
 * @param {{ sourceName?: string, label?: string, name: string }} made `name` is the new pet's name, `label` the entry's
 * @returns {Promise<ChatMessage|null>}
 */
export async function postCompanionCreated(crawler, { sourceName = '', label = '', name } = {}) {
  const actor = baseActorOf(crawler);
  if (!actor || !name) return null;
  const content = `<div class="cog-chat-card cog-class-companion-card">
    <header class="cog-card-header"><h3><i class="fa-solid fa-paw"></i> ${escapeAttr(label || sourceName || 'Companion')}</h3></header>
    <div class="cog-card-body"><p>Created: <strong>${escapeAttr(name)}</strong></p></div>
  </div>`;
  return globalThis.ChatMessage?.create?.({
    speaker: globalThis.ChatMessage?.getSpeaker?.({ actor }),
    whisper: ownerAndGmIds([actor]),
    content
  }) ?? null;
}
