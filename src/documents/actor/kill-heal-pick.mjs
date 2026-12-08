/**
 * The pick a `target.one` heal asks when nobody it could reach is a party member (12.44, Questions 4942 b and 4978 a): a
 * kill heal resolves with the killed Mob as the user's target, so "heals a party member" finds no one. The holder's owner
 * is asked to name a party member in a dialog on their own client. The kill may resolve on the GM's client (the damage
 * card's Apply goes through the relay), so the GM asks the owner (`askUser`); a GM's own dialog serves only a crawler no
 * player owns. An owner who is away, closes the dialog or does not answer leaves today's result ("no healing") with a notice.
 */
import { askUser, playerOwnersOf, connectedOwnerOf, registerUserQuery } from '../../utils/gm-relay.mjs';
import { partyMembers } from '../../utils/combat/party.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { langText } from '../../utils/lang-text.mjs';

/** How long a GM waits for the owner's pick before the heal stands as "no healing". */
const KILL_HEAL_PICK_TIMEOUT_MS = 60_000;

const KILL_HEAL_PICK_QUERY = 'killHealPick';

const TEXT = Object.freeze({
  'COG.EventTrigger.PickTitle': '{holder}: who is healed?',
  'COG.EventTrigger.PickMessage': '{label}: pick the party member who heals {slots} {slotWord}.',
  'COG.EventTrigger.PickNone': 'Nobody',
  'COG.EventTrigger.PickOffline': '{label}: {holder}\'s player is not connected to pick who is healed, so nobody was.',
  'COG.EventTrigger.PickDeclined': '{label}: nobody was picked, so nobody was healed.'
});
const text = langText(TEXT);

/**
 * The pick dialog. With no dialog available (headless runs) the first member is taken.
 * @param {{ holder: string, label: string, slots: number, slotWord: string, members: Array<{ uuid: string, name: string }> }} ask
 * @returns {Promise<string>} the member's uuid, or 'none' (Nobody, a closed dialog)
 */
async function askPick({ holder, label, slots, slotWord, members }) {
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  if (typeof DialogV2?.wait !== 'function') return members[0]?.uuid ?? 'none';
  const answer = await DialogV2.wait({
    window: { title: text('COG.EventTrigger.PickTitle', { holder }) },
    content: `<p>${escapeAttr(text('COG.EventTrigger.PickMessage', { label, slots, slotWord }))}</p>`,
    modal: true,
    buttons: [
      ...members.map((m, i) => ({ action: `member-${i}`, label: m.name, callback: () => m.uuid })),
      { action: 'none', label: text('COG.EventTrigger.PickNone'), callback: () => 'none' }
    ],
    rejectClose: false
  });
  return members.some(m => m.uuid === answer) ? answer : 'none';
}

// The owning player's client answers the GM's question with the same dialog.
registerUserQuery(KILL_HEAL_PICK_QUERY, (ask) => askPick({
  holder: String(ask?.holder ?? ''), label: String(ask?.label ?? ''), slots: Number(ask?.slots) || 0, slotWord: String(ask?.slotWord ?? ''),
  members: Array.isArray(ask?.members) ? ask.members.map(m => ({ uuid: String(m?.uuid ?? ''), name: String(m?.name ?? '') })) : []
}));

/**
 * Ask who a heal goes to among the holder's party. Who is asked: the user running this when they are the holder's player
 * owner; for a GM, the connected player who owns the holder, else (no player owns it) the GM's own dialog.
 * @param {Actor} holder the actor whose row heals
 * @param {{ label: string, slots: number }} effect
 * @param {{ slotWord: string, interactive?: boolean }} ask `slotWord` is "slot" or "slots"; `interactive: false` asks no one
 * @returns {Promise<{ actor: Actor|null, notice: string }>} the member picked, or none and the notice that says why
 */
export async function pickHealRecipient(holder, effect, { slotWord, interactive = true } = {}) {
  const none = (notice = '') => ({ actor: null, notice });
  if (interactive === false) return none();
  const pool = partyMembers(holder).filter(m => m?.uuid);
  const members = pool.map(m => ({ uuid: m.uuid, name: m.name }));
  if (members.length === 0) return none();
  const ask = { holder: holder.name, label: effect.label, slots: effect.slots, slotWord, members };
  const user = globalThis.game?.user;
  let answer;
  if (!user?.isGM) {
    if (!holder.isOwner) return none();
    answer = await askPick(ask);
  } else if (playerOwnersOf(holder).length === 0) {
    answer = await askPick(ask);
  } else {
    const owner = connectedOwnerOf(holder);
    if (!owner) return none(text('COG.EventTrigger.PickOffline', { label: effect.label, holder: holder.name }));
    const reply = await askUser(owner.id, KILL_HEAL_PICK_QUERY, ask, { timeoutMs: KILL_HEAL_PICK_TIMEOUT_MS });
    if (!reply.ok) return none(text('COG.EventTrigger.PickOffline', { label: effect.label, holder: holder.name }));
    answer = reply.result;
  }
  const picked = pool.find(m => m.uuid === answer) ?? null;
  return picked ? { actor: picked, notice: '' } : none(text('COG.EventTrigger.PickDeclined', { label: effect.label }));
}
