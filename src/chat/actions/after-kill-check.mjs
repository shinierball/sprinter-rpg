/**
 * The button of a kill trigger's `check` offer (`crawlerAfterKillCheck`). The card is posted by `fireEventTriggers` and names the
 * holder and the skill identifier; the click rolls that skill for the holder (an untrained skill at Rank 0, as any skill) with
 * `situation.after_kill` ticked, against the Unopposed Difficulty (10 + 2 x Floor), so the card is born with its degree and an
 * Amazing Success can pay Popularity at once. Only the holder's owner or the GM may click; a card is used once.
 */
import { AFTER_KILL_SITUATION } from '../../data/tag-vocabulary.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { readFlag } from '../../utils/flags.mjs';
import { skillStandIn } from '../../utils/skill/skill-stand-in.mjs';
import { runKeyed } from '../../utils/keyed-queue.mjs';
import { cardUseOf, confirmCardReuse, recordCardUse } from '../card-use.mjs';

/** The flag an offer card carries: `{ actorUuid, skill, used }`. */
export const AFTER_KILL_CHECK_FLAG = 'afterKillCheck';

/** The Difficulty an after-kill check is born with: the book's Unopposed formula, 10 + 2 x Floor. */
const AFTER_KILL_DIFFICULTY = Object.freeze({ mode: 'unopposed' });

/** The offer on a card, sanitized, or null when the message is not one. */
function readAfterKillCheck(message) {
  const r = readFlag(message, AFTER_KILL_CHECK_FLAG);
  if (!r || typeof r !== 'object' || typeof r.actorUuid !== 'string' || !r.actorUuid) return null;
  const skill = typeof r.skill === 'string' ? r.skill.trim() : '';
  return skill ? { actorUuid: r.actorUuid, skill, used: r.used === true } : null;
}

/** The record key of an after-kill offer on `flags.cardUsed` (one per card). */
const AFTER_KILL_USE_KEY = 'after-kill';

const warn = (text) => globalThis.ui?.notifications?.warn?.(`Sprinter RPG | ${text}`);

/** `crawlerAfterKillCheck`: roll the offered skill for the holder. */
export async function handleAfterKillCheck(event, button, message) {
  return runKeyed(`card-use:${message?.id ?? ''}:${AFTER_KILL_USE_KEY}`, () => rollAfterKillOnce(button, message));
}

/**
 * Roll the offered skill for the holder, recorded on the card where the clicker cannot write it (through the GM), and a card already rolled asks a
 * Rule Break instead of rolling for nothing or refusing. Runs one press at a time per card.
 */
async function rollAfterKillOnce(button, message) {
  const offer = readAfterKillCheck(message);
  if (!offer) return null;
  const actor = resolveActorByUuid(offer.actorUuid);
  const user = globalThis.game?.user;
  if (!actor || !(user?.isGM || actor.testUserPermission?.(user, 'OWNER') || actor.isOwner)) {
    warn('Only the GM or the owner of the crawler can roll this check.');
    return null;
  }
  const skill = skillStandIn(actor, offer.skill);
  if (!skill) return null;
  const again = offer.used || cardUseOf(message, AFTER_KILL_USE_KEY) !== null;
  if (again && !(await confirmCardReuse('roll'))) return null;
  await recordCardUse(message, AFTER_KILL_USE_KEY, { actorUuid: offer.actorUuid, ruleBreak: again });
  return actor.rollSkill(skill, { situations: [AFTER_KILL_SITUATION], difficulty: { ...AFTER_KILL_DIFFICULTY } });
}
