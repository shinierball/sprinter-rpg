/**
 * The GM's ruling when a further injury of a grade lands on an actor that already carries its Long-Term form. The rulebook
 * is silent past the second injury, so this is a ruling, not a Rule Break: the world's `ruleBreakMode` does not answer it.
 * A GM's client opens the dialog; any other client asks the active GM through the relay and waits for the answer.
 */
import { registerRelayAction, requestRelay, isNoGmReason } from '../../utils/gm-relay.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { REPEAT_RULINGS } from './condition-repeat.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { langText } from '../../utils/lang-text.mjs';
import { debuffView } from '../../utils/effects/debuff-mask.mjs';

/** Relay action: ask a GM what a further injury does. Payload: ids and plain text only. */
const REPEAT_RULING_RELAY = 'conditionRepeatRuling';

const KEY = 'COG.Effects.RepeatRuling.';

const lang = langText({
  [`${KEY}Title`]: 'Another injury',
  [`${KEY}Message`]: '{actor} already has {existing}, and {incoming} would land again. The rulebook does not say what happens. What does?',
  [`${KEY}None`]: 'Nothing more',
  [`${KEY}Beside`]: 'Add {incoming}',
  [`${KEY}Cancel`]: 'Cancel',
  [`${KEY}Asking`]: 'Asking the GM what happens to {actor}...',
  [`${KEY}NotAsked`]: 'The GM could not be asked about {actor}. Nothing was applied.'
});
const text = (name, data) => lang(`${KEY}${name}`, data);


function notify(level, message) {
  globalThis.ui?.notifications?.[level]?.(message);
}

/** The ruling dialog, on this client. Resolves to a `REPEAT_RULINGS` value, or null for Cancel or a closed window. */
async function askOnThisClient(actorName, existingName, incomingName) {
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  if (typeof DialogV2?.wait !== 'function') return null;
  // The title and button labels are plain text in Foundry; only the message is HTML, so only it is escaped (the whole sentence).
  const data = { actor: actorName, existing: existingName, incoming: incomingName };
  const answer = await DialogV2.wait({
    window: { title: text('Title', data) },
    content: `<p>${escapeAttr(text('Message', data))}</p>`,
    buttons: [
      { action: REPEAT_RULINGS.NONE, label: text('None', data), default: true },
      { action: REPEAT_RULINGS.BESIDE, label: text('Beside', data) },
      { action: 'cancel', label: text('Cancel', data) }
    ],
    rejectClose: false
  });
  return Object.values(REPEAT_RULINGS).includes(answer) ? answer : null;
}

registerRelayAction(REPEAT_RULING_RELAY, {
  authorize(payload, user) {
    const actor = resolveActorByUuid(payload?.actorUuid);
    return Boolean(actor?.testUserPermission?.(user, 'OWNER'));
  },
  async apply(payload) {
    const actor = resolveActorByUuid(payload?.actorUuid);
    const existing = actor ? actor.items.get(payload?.existingId) : null;
    if (!actor || !existing) return null;
    // The name is what this client's user is shown: a debuff hidden from them is named by its stand-in
    return askOnThisClient(actor.name, debuffView(existing, globalThis.game?.user).name, String(payload?.incomingName ?? ''));
  }
});

/**
 * The ruling for an `ask` verdict.
 * @param {object} actor the bearer
 * @param {{ existing: object, incoming: object, options?: object }} ctx `existing` is the Long-Term debuff, `incoming` the
 *   plain one's item data; `options.repeatRuling` answers in advance, `options.interactive === false` means nobody to ask
 * @returns {Promise<'none'|'beside'|null>} null: cancelled, no GM could be asked, or nobody to ask (nothing is applied)
 */
export async function askRepeatRuling(actor, { existing, incoming, options = {} }) {
  const given = options?.repeatRuling;
  if (Object.values(REPEAT_RULINGS).includes(given)) return given;
  if (options?.interactive === false) return null;
  if (!globalThis.game?.user?.isGM) notify('info', text('Asking', { actor: actor.name }));
  const res = await requestRelay(REPEAT_RULING_RELAY, { actorUuid: actor.uuid, existingId: existing.id, incomingName: incoming?.name ?? '' });
  if (res.ok) return Object.values(REPEAT_RULINGS).includes(res.result) ? res.result : null;
  if (!isNoGmReason(res.reason)) notify('warn', text('NotAsked', { actor: actor.name }));
  return null;
}
