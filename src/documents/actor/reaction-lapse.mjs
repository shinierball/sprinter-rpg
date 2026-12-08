/**
 * Lasting hostility (core p. 217: once the wearer removes the bracelet or it is destroyed, that Race's Mobs and NPCs turn
 * hostile until the Floor ends). A worn item may hold reaction rows marked `lapse: 'hostileFloor'`. Taking such an item
 * off, or losing it, asks the acting user first (Directive 2); on a yes the change goes through and the holder gets a
 * "Spurned" debuff: one Opposed attitude row per lapsing row, the same condition, lasting until the Floor changes (the
 * duration engine stamps and ends it like any floor-long debuff). A no leaves the item worn.
 */
import { confirmRuleBreak } from '../../utils/rule-break.mjs';
import { registerRelayAction, dispatchRelay } from '../../utils/gm-relay.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { getCurrentFloor } from '../../utils/floor/current-floor.mjs';
import { rowWaitsForPick } from '../../models/items/grant-validation.mjs';
import { langText } from '../../utils/lang-text.mjs';
import { raceNameForCondition } from '../../data/race-tags.mjs';

/** The option a re-issued update or delete carries: the user already answered yes, so the pre-hook lets it through. */
export const LAPSE_CONFIRMED_OPTION = 'reactionLapseConfirmed';

const HOSTILE_FLOOR = 'hostileFloor';
const SPURNED_RELAY = 'createSpurnedDebuff';
const FLOOR_UNIT = 'floor';

const text = langText({
  'COG.Reactions.Lapse.Title': 'Hostile for the rest of the Floor',
  'COG.Reactions.Lapse.Message': 'Taking off {item} makes {groups} hostile for the rest of the Floor. Continue?',
  'COG.Reactions.Lapse.Spurned': 'Spurned: {item}'
});

/**
 * The lapsing rows of a worn item: those the others react by (`reactor: 'other'`) and the item says turn hostile when it
 * is gone. Empty for anything not worn, so an item the holder never wore costs nothing to lose.
 * @param {Item|null|undefined} item
 * @returns {object[]} plain copies
 */
export function lapsingRowsOf(item) {
  if (item?.type !== 'gear' || item.system?.equipped !== true || !item.parent?.items) return [];
  const rows = Array.isArray(item.system.reactions) ? item.system.reactions : [];
  return rows
    .filter((row) => row?.lapse === HOSTILE_FLOOR && row.disabled !== true && !rowWaitsForPick(row) && (row.reactor || 'bearer') === 'other')
    .map((row) => foundry.utils.deepClone(row));
}

/** The debuff the lapse leaves behind. `floorStamp` is the Floor it begins on, which is how the engine knows when to end it. */
function spurnedData(itemName, rows) {
  return {
    type: 'debuff',
    name: text('COG.Reactions.Lapse.Spurned', { item: itemName }),
    system: {
      reactions: rows.map((row) => ({
        label: row.label || itemName,
        kind: 'attitude',
        reactor: 'other',
        option: 'opposed',
        notoriety: row.notoriety ?? 0,
        condition: foundry.utils.deepClone(row.condition)
      })),
      durationConfig: { type: FLOOR_UNIT, value: 1, floorStamp: getCurrentFloor() }
    }
  };
}

async function createSpurned(actor, itemName, rows) {
  await actor.createEmbeddedDocuments('Item', [spurnedData(itemName, rows)]);
  return true;
}

registerRelayAction(SPURNED_RELAY, {
  authorize(payload, user) {
    const actor = resolveActorByUuid(payload?.actorUuid);
    if (!actor || !Array.isArray(payload?.rows) || typeof payload?.itemName !== 'string') return false;
    return Boolean(user?.isGM || actor.testUserPermission?.(user, 'OWNER'));
  },
  async apply(payload) {
    const actor = resolveActorByUuid(payload.actorUuid);
    if (!actor) throw new Error('Spurned debuff: the actor no longer exists.');
    return createSpurned(actor, payload.itemName, payload.rows);
  }
});

/**
 * Ask whether the item may come off, and when it may, let `reissue` make the change and leave the debuff. The owner writes
 * the debuff; anyone else asks the GM through the relay.
 * @param {Item} item a worn item whose `lapsingRowsOf` is not empty
 * @param {object[]} rows `lapsingRowsOf(item)`
 * @param {() => Promise<unknown>} reissue the same update or delete, marked with `LAPSE_CONFIRMED_OPTION`
 * @returns {Promise<boolean>} true when the change went ahead
 */
export async function settleLapse(item, rows, reissue) {
  const actor = item.parent;
  const itemName = item.name;
  // 12.43m (Question 4979 a): the group is the race the row's condition names; the row's label only when it names none
  const nameOf = (row) => raceNameForCondition(row.condition) || row.label || itemName;
  const groups = [...new Set(rows.map(nameOf))].join(', ');
  const answer = await confirmRuleBreak({
    title: text('COG.Reactions.Lapse.Title'),
    message: text('COG.Reactions.Lapse.Message', { item: itemName, groups })
  });
  if (!answer.confirmed) return false;
  await reissue();
  if (actor.isOwner === true) await createSpurned(actor, itemName, rows);
  else await dispatchRelay(SPURNED_RELAY, { actorUuid: actor.uuid, itemName, rows }, { direct: false });
  return true;
}
