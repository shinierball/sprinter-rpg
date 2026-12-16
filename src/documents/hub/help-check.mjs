/**
 * src/documents/hub/help-check.mjs
 * "Call for the check" on an NPC row (10.78 D6): posts the party-check card for the row's Skill or Stat with the row's
 * Difficulty. The card never sets the NPC's status; the GM does.
 */
import { postPartyCheckCard, partyStatId, partyStatLabel } from '../../chat/party-check-card.mjs';
import { difficultyFor } from '../../utils/roll/check-difficulty.mjs';
import { suggestedHelpDifficulty, hubFloor } from '../../data/rules/neighborhood-rules.mjs';
import { hasPlayerOwner } from '../../utils/owner-recipients.mjs';
import { findConditionEntry } from '../../content/catalog-lookup.mjs';
import { MAX_PARTY_PARTICIPANTS } from '../../data/rules/party-check-rules.mjs';

/** The Difficulty the row offers: its own number, else the book's suggestion for the floor, else none. */
function helpDifficulty(row, floor) {
  const own = Number(row?.help?.difficulty);
  if (row?.help?.difficulty !== null && row?.help?.difficulty !== undefined && row?.help?.difficulty !== '' && Number.isFinite(own)) return own;
  return suggestedHelpDifficulty(floor);
}

/** Post the party card for a row's `{ check, difficulty }` (an NPC's `help`, a mob's `sway`); null when the row names no check. */
function postRowCheck(page, source, actors) {
  const identifier = String(source?.check ?? '').trim();
  if (!identifier) return null;
  const difficulty = helpDifficulty({ help: source }, hubFloor(page.system));
  const crawlers = actors ?? Array.from(globalThis.game?.actors ?? []).filter((a) => a.type === 'crawler' && hasPlayerOwner(a));
  const stat = partyStatId(identifier);
  const name = stat ? partyStatLabel(stat) : findConditionEntry('skills', identifier)?.name ?? identifier;
  return postPartyCheckCard({
    stat,
    skill: { identifier: stat || identifier, name },
    difficulty: difficulty === null ? null : difficultyFor({ mode: 'typed', value: difficulty }, { floor: hubFloor(page.system) }),
    participants: crawlers.slice(0, MAX_PARTY_PARTICIPANTS).map((a) => ({ actorUuid: a.uuid, name: a.name }))
  });
}

/**
 * @param {object} page the hub page
 * @param {string} npcId
 * @param {{ actors?: Actor[] }} [options] the crawlers on the card; default every crawler a player owns
 * @returns {Promise<object|null>} the card's message; null when there is no check or the user is not a GM
 */
export async function callForCheck(page, npcId, { actors } = {}) {
  const row = (Array.isArray(page?.system?.npcs) ? page.system.npcs : []).find((r) => r?.id === npcId);
  return postRowCheck(page, row?.help, actors);
}

/**
 * "Call for the check" on a pinned mob row (10.78g, D7): the party card for the row's `sway` check and Difficulty. It never
 * changes a side; the GM sets that per group when the fight is run.
 * @param {object} page the hub page
 * @param {string} rowId the `mobs.rows[]` row's id
 * @returns {Promise<object|null>} the card's message; null when the row has no check
 */
export async function callForMobCheck(page, rowId, { actors } = {}) {
  const row = (Array.isArray(page?.system?.mobs?.rows) ? page.system.mobs.rows : []).find((r) => r?.id === rowId);
  return postRowCheck(page, row?.sway, actors);
}
