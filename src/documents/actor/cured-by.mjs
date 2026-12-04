/**
 * Cured by a condition: a debuff whose `curedBy` tag query matches the tags of another debuff on the same carrier ends
 * when that other debuff is in force (a lycanthropy that ends while its carrier is Dying). It is checked when a debuff
 * lands, both ways: the new debuff cures the ones already there, and a new debuff that is cured by one already in force
 * ends at once. A secret record the GM holds for the carrier is dropped too, through the GM relay.
 *
 * `COGItem#_onCreate` calls `onDebuffLanded` for every debuff create (engine creates included). It lives apart from the
 * landing seam so that file need not import the cure engine.
 */
import { publicDebuffName } from '../../utils/effects/debuff-mask.mjs';
import { cleanTagQuery, matchesTagQuery } from '../../utils/tag/tag-query.mjs';
import { debuffInForce } from '../../utils/effects/debuff-force.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { transformText } from '../../utils/character/transform-text.mjs';
import { registerRelayAction, dispatchRelay } from '../../utils/gm-relay.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { isMigrationWrite } from '../migrations/world-migration.mjs';
import { listPending, cure } from '../pending-secrets.mjs';
import { cureByWindow } from './transformations.mjs';
import { heldCureHtml } from './transform-cues.mjs';
import { carrierOf } from './debuff-landing.mjs';
import { gmWhisper } from '../../utils/owner-recipients.mjs';

const DROP_CURED_RELAY = 'dropCuredSecrets';

const idOf = (doc) => doc?.id ?? doc?._id ?? '';

/** A debuff's `curedBy` query, or null when it names nothing (an empty query is never "everything"). */
function curedByOf(source) {
  const query = cleanTagQuery(source?.system?.curedBy);
  return query.all.length || query.any.length || query.none.length ? query : null;
}

/** The tags of a debuff item. */
const tagsOf = (item) => (item?.allTags instanceof Set ? item.allTags : new Set(item?.system?.tags ?? []));

/** The GMs and the carrier's owners: who sees the cure card. */
function recipients(actor) {
  const owners = Array.from(globalThis.game?.users ?? []).filter((u) => !u.isGM && actor?.testUserPermission?.(u, 'OWNER')).map((u) => u.id);
  return [...new Set([...gmWhisper(), ...owners])];
}

async function post(actor, content, whisper) {
  const ChatMessage = globalThis.ChatMessage;
  if (typeof ChatMessage?.create !== 'function') return null;
  const data = { speaker: ChatMessage.getSpeaker?.({ actor }), content };
  if (whisper?.length) data.whisper = whisper;
  return (await ChatMessage.create(data)) ?? null;
}

const paragraphs = (lines) => lines.map((line) => `<p>${escapeAttr(line)}</p>`).join('');

/** The card: one line per debuff that ended, and the Rule Break revert button for a changed affliction a closed window kept. */
const curedCard = (actor, lines, held) => `<div class="cog-chat-card cog-transform-card" data-transform-card="cured-by">${paragraphs(lines)}${heldCureHtml(actor, held)}</div>`;

/** The GM's whisper naming held secrets that ended; the carrier is told nothing. */
async function whisperDropped(actor, names, causeName) {
  const me = globalThis.game?.user;
  const gms = gmWhisper();
  const whisper = gms.length ? gms : (me?.isGM ? [me.id] : []);
  if (!whisper.length) return;
  const lines = names.map((name) => transformText('COG.CuredBy.HeldEnded', { actor: actor.name, affliction: name, cause: causeName }));
  await post(actor, `<div class="cog-chat-card cog-transform-card" data-transform-card="cured-by-held">${paragraphs(lines)}</div>`, whisper);
}

/** The held records of a carrier whose `curedBy` the landed debuff's tags match. */
function heldCuredBy(actor, tags) {
  return listPending().filter((record) => {
    if (record.actorUuid !== actor.uuid) return false;
    const query = curedByOf(record.debuffData);
    return Boolean(query) && matchesTagQuery(tags, query);
  });
}

// The GM's client drops the records: it re-derives the landed debuff from the carrier, so a request carries only ids.
registerRelayAction(DROP_CURED_RELAY, {
  authorize: (payload, user) => {
    const actor = resolveActorByUuid(payload?.actorUuid);
    if (!actor || !actor.items?.get(payload?.itemId)) return false;
    return Boolean(user?.isGM || actor.testUserPermission?.(user, 'OWNER'));
  },
  apply: async (payload) => {
    const actor = resolveActorByUuid(payload.actorUuid);
    const cause = actor?.items?.get(payload.itemId);
    if (!actor || !cause) return false;
    const names = [];
    for (const record of heldCuredBy(actor, tagsOf(cause))) if (await cure(record.id)) names.push(record.name);
    if (names.length) await whisperDropped(actor, names, cause.name);
    return true;
  }
});

/**
 * COGItem#_onCreate: end what the landed debuff cures, or the landed debuff itself when one in force cures it. Runs on
 * the client that created the item. Never throws.
 * @param {Item} item the debuff that landed
 * @param {object} options the create operation's options
 * @param {string} userId the creating user
 */
export async function onDebuffLanded(item, options, userId) {
  try {
    if (item?.type !== 'debuff') return;
    if (isMigrationWrite(options) || userId !== globalThis.game?.user?.id) return;
    const carrier = carrierOf(item);
    if (!carrier) return;
    const tags = tagsOf(item);

    // Both ways: the landed debuff ends what it cures, and ends itself when a debuff in force cures it.
    const others = Array.from(carrier.items ?? []).filter((d) => d.type === 'debuff' && idOf(d) !== idOf(item) && debuffInForce(d));
    const causes = new Map();
    const own = curedByOf(item);
    const curer = own ? others.find((d) => matchesTagQuery(tagsOf(d), own)) : null;
    if (curer) causes.set(idOf(item), { debuff: item, by: curer });
    for (const other of others) {
      const query = curedByOf(other);
      if (query && matchesTagQuery(tags, query)) causes.set(idOf(other), { debuff: other, by: item });
    }

    if (causes.size) {
      const { plain, reverted, held } = await cureByWindow(carrier, [...causes.values()].map((c) => c.debuff), { interactive: false });
      const plainIds = plain.map(idOf).filter((id) => carrier.items.get(id));
      if (plainIds.length) await carrier.deleteEmbeddedDocuments('Item', plainIds);
      const fallback = [...causes.values()][0].by;
      const lines = [...plain, ...reverted].map((cured) => transformText('COG.CuredBy.Ended', {
        actor: carrier.name, affliction: publicDebuffName(cured), cause: publicDebuffName(causes.get(idOf(cured))?.by ?? fallback)
      }));
      if (lines.length || held.length) await post(carrier, curedCard(carrier, lines, held), recipients(carrier));
    }

    // A held secret of this carrier that the landed debuff cures (p. 383): only the GM may write the store.
    if (heldCuredBy(carrier, tags).length) await dispatchRelay(DROP_CURED_RELAY, { actorUuid: carrier.uuid, itemId: idOf(item) });
  } catch (err) {
    console.warn('Sprinter RPG | The cured-by check failed:', err);
  }
}
