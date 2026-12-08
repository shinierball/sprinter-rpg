/**
 * The Safe Fall button of a fall card (core book p. 76; `safeFall` rows of `defenseModifiers`): the faller's player chooses to use
 * it. The row is judged again from the faller as it is now (never from the button); the buff that carries it is Used when it has
 * an activation (its cooldown asks the usual Rule Break, and a cancel does nothing); then the card records the choice. Nothing is
 * applied to the faller: no damage and no prone. The GM can still press Apply (Directive 2). The card is the GM's to write, so
 * the record goes through the chat relay like any other card write; `render/safe-fall-record.mjs` draws it.
 */
import { langText } from '../../utils/lang-text.mjs';
import { useBuffActivation } from '../../documents/actor/buff-activation.mjs';
import { SAFE_FALL_ACTION, safeFallFor } from '../../documents/actor/fall-damage.mjs';
import { getSafeFall, safeFallUpdate } from '../safe-fall-record.mjs';
import { applyCardEffect, registerChatApplier, parseMessageContent } from '../chat-relay.mjs';
import { boundTargetActors } from './targets.mjs';

const text = langText({
  'COG.HarshConditions.SafeFallNotOwner': 'Only the GM or the owner of {name} can use Safe Fall.',
  'COG.HarshConditions.SafeFallGone': '{name} has no Safe Fall that covers this fall now.'
});

function parseSafeFall(button) {
  return { feet: Math.max(0, Math.trunc(Number(button.dataset?.fallFeet)) || 0), label: String(button.dataset?.rowLabel ?? '') };
}

/**
 * The GM-side write: the card records `{ label, by }` (the render hook draws the resolved line and drops the button). A card
 * already resolved, or one not bound to this target, is left alone.
 */
async function recordSafeFall(target, params, ctx) {
  const base = { targetUuid: target.uuid, targetName: target.name };
  const message = ctx?.message;
  if (!message || getSafeFall(message)) return base;
  const doc = parseMessageContent(message.content);
  if (doc.querySelector('.cog-chat-card')?.dataset?.boundTargetUuid !== target.uuid) return base;
  await message.update(safeFallUpdate({ label: params.label, by: ctx?.requester?.name }));
  return base;
}

registerChatApplier(SAFE_FALL_ACTION, {
  parse: parseSafeFall,
  apply: recordSafeFall,
  // The GM's client writes the card; with no GM connected nobody can, and the fall is still resolved (the choice just goes unrecorded)
  canApplyLocally: () => Boolean(globalThis.game?.user?.isGM)
});

/**
 * @param {Event} event
 * @param {HTMLElement} button
 * @param {ChatMessage} message the fall card
 * @returns {Promise<boolean>} true when the fall was resolved by Safe Fall
 */
export async function handleSafeFall(event, button, message) {
  if (typeof event?.stopPropagation === 'function') event.stopPropagation();
  const faller = boundTargetActors(button.closest('.cog-chat-card'))?.[0];
  if (!faller || getSafeFall(message)) return false;
  if (!globalThis.game?.user?.isGM && faller.isOwner === false) {
    globalThis.ui?.notifications?.warn?.(text('COG.HarshConditions.SafeFallNotOwner', { name: faller.name }));
    return false;
  }
  const params = parseSafeFall(button);
  const row = safeFallFor(faller, params.feet);
  if (!row) {
    globalThis.ui?.notifications?.warn?.(text('COG.HarshConditions.SafeFallGone', { name: faller.name }));
    return false;
  }
  const buff = faller.items.get(row.sourceId);
  if (buff?.type === 'buff' && buff.system?.activation?.enabled) {
    const used = await useBuffActivation(faller, buff);
    if (!used.ok && used.reason !== 'not-activatable') return false;
  }
  await applyCardEffect(SAFE_FALL_ACTION, { message, button, params: { ...params, label: row.label }, targets: [faller] });
  return true;
}
