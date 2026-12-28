/**
 * Using an item because something happened (10.99m, D7.5): a Contingency's `use` row firing, and (10.99e) a generator disarm slip
 * setting off Self Destruct. The one dispatcher: it calls `COGItem#roll` with options built here and nowhere else, so nothing of
 * the use that fired it (its `ruleBreak`, `freeCast`, `triggeredBy`) reaches this one (review S1).
 *
 * - Not an Action (Question 6299 a): the existing `actionBlockChecked: true` skips the action block and its ledger lines.
 * - The hold does not ask for its own use (`triggeredBy`, read by 10.99n's gates).
 * - A spell whose Mana was paid at set-up (D7.14) casts free and standard (`freeCast`, `castOption: ''`), and its set-up entry is
 *   cleared once the cast posts.
 * - Aimed by `triggeredAimOf` (Question 6331 a): `targets` is always an array, so `game.user.targets` of whoever runs it is never read.
 */
import { contingencyNeedsSetUp, setUpEntryOf, clearSetUp } from '../../utils/contingency/contingency-item.mjs';
import { triggeredAimOf } from '../../utils/contingency/triggered-aim.mjs';
import { findActorToken } from '../../utils/combat/interrupts.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';

/** The holder's or attacker's token on the canvas, else the actor itself (attack targets accept either). */
const tokenOrActor = (actor) => findActorToken(actor) ?? actor;

/** The aim's options (Question 6331 a; D7.5's table). */
function aimOptionsOf(actor, item, trigger) {
  const aim = triggeredAimOf(item, trigger);
  const attacker = trigger.event === 'hit' && trigger.attackerUuid ? resolveActorByUuid(trigger.attackerUuid) : null;
  if (aim === 'holder-recipient') return { recipient: actor, targets: attacker ? [tokenOrActor(attacker)] : [] };
  if (aim === 'holder') return { target: 'self', targets: [tokenOrActor(actor)] };
  if (aim === 'attacker' && attacker) return { targets: [tokenOrActor(attacker)] };
  return { targets: [] };
}

/** Whether a roll's result is a use that happened: a card or result, not a refusal (`null`) or `useItem`'s `{ error }`. */
export function wasUsed(result) {
  return Boolean(result) && !(typeof result === 'object' && 'error' in result && result.error);
}

/**
 * Use `item` because of `trigger`.
 * @param {Actor} actor the holder
 * @param {Item} item one of the holder's own items
 * @param {object} [opts]
 * @param {{ event?: string, key?: string, label?: string, attackerUuid?: string, sourceId?: string, index?: number }} [opts.trigger]
 *   the firing: its event, row key and label, who hit (a `hit`), and the carrier and row index (the set-up entry)
 * @param {{ interactive?: boolean, rng?: object }} [opts.run] from the client that runs it; nothing else of a parent use
 * @returns {Promise<*>} what `item.roll` returned
 */
export async function useTriggeredItem(actor, item, { trigger = {}, run = {} } = {}) {
  if (!actor || !item) return null;
  const source = trigger.sourceId ? actor.items.get(trigger.sourceId) : null;
  const entry = source && contingencyNeedsSetUp(item) ? setUpEntryOf(actor, source, trigger.index) : null;
  const options = {
    ...(run.interactive !== undefined ? { interactive: run.interactive } : {}),
    ...(run.rng ? { rng: run.rng } : {}),
    triggeredBy: { event: trigger.event ?? '', key: trigger.key ?? '' },
    actionBlockChecked: true,
    ...(entry ? { freeCast: true, castOption: '' } : {}),
    ...aimOptionsOf(actor, item, trigger)
  };
  const result = await item.roll('cast', options);
  if (entry && wasUsed(result)) await clearSetUp(actor, entry);
  return result;
}
