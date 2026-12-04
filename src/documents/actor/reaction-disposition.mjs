/**
 * Attitude sets the token disposition: with exactly one player crawler on a scene, each mob and NPC token there takes the
 * disposition its attitude to that crawler calls for. The active GM's client writes it, and a `reactionDisposition` mark
 * on the token keeps the GM's own choice and restores the disposition the system replaced (`dispositionUpdate`).
 */
import { attitudeBetween } from '../../utils/reactions/reactions.mjs';
import { dispositionUpdate } from '../../utils/reactions/disposition.mjs';
import { isPlayerCrawler } from '../../utils/combat/combat-sides.mjs';
import { isActiveGM } from '../../utils/gm-relay.mjs';
import { flagPath, readFlag } from '../../utils/flags.mjs';

/** Question 2601 (a): the token disposition (a `CONST.TOKEN_DISPOSITIONS` key) each attitude calls for. */
const ATTITUDE_DISPOSITION = Object.freeze({ opposed: 'HOSTILE', reluctant: 'NEUTRAL', willing: 'FRIENDLY', enthusiastic: 'FRIENDLY' });

/** The token flag holding `{ set, base }`. */
const MARK_KEY = 'reactionDisposition';

const OBSERVER_TYPES = ['mob', 'npc'];

/** The one player crawler on the scene (hidden tokens count, two tokens of one crawler count once), else null. */
function soleCrawler(tokens) {
  const crawlers = new Map();
  for (const token of tokens) if (isPlayerCrawler(token.actor)) crawlers.set(token.actor.id ?? token.actor.uuid, token.actor);
  return crawlers.size === 1 ? [...crawlers.values()][0] : null;
}

/**
 * Bring every mob and NPC token of a scene in line with its attitude to the scene's one player crawler, in one write.
 * Does nothing unless this is the active GM's client.
 * @param {object} scene
 */
export async function syncSceneDispositions(scene) {
  if (!isActiveGM() || !scene) return;
  try {
    const dispositions = globalThis.CONST.TOKEN_DISPOSITIONS;
    const tokens = Array.from(scene.tokens ?? []);
    const crawler = soleCrawler(tokens);
    const updates = [];
    for (const token of tokens) {
      if (!OBSERVER_TYPES.includes(token.actor?.type)) continue;
      const rung = crawler ? attitudeBetween(token.actor, crawler) : null;
      const want = rung ? dispositions[ATTITUDE_DISPOSITION[rung]] : null;
      const result = dispositionUpdate({ disposition: token.disposition, mark: readFlag(token, MARK_KEY) }, want, dispositions);
      if (!result) continue;
      const update = { _id: token.id, [flagPath(MARK_KEY)]: result.mark };
      if (result.disposition !== undefined) update.disposition = result.disposition;
      updates.push(update);
    }
    if (updates.length) await scene.updateEmbeddedDocuments('Token', updates);
  } catch (err) {
    console.warn('Sprinter RPG | Could not set token dispositions from reactions:', err);
  }
}
