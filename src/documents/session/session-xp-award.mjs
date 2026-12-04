/**
 * Award Session XP: a GM-typed amount for each tracked crawler, paid through the one XP award path
 * (`COGActor#awardExperience`, which gives the Levels, Stat points and pet Levels the total crosses). The rules give no
 * session XP pool (the core book's advancement chapter uses no experience points), so nothing here computes one.
 *
 * Each paid award is recorded on the session (`session.xpAwards`, one entry per award); a second award for one
 * session asks a Rule Break (Directive 2) and records `ruleBreak: true` on its entry.
 */

import { confirmRuleBreak } from '../../utils/rule-break.mjs';
import { enqueueSessionWrite } from './session-queue.mjs';

/** Session ids being paid on this client right now: a second press while one pays does nothing. */
const paying = new Set();

/** The awards already recorded on a session (absent in a session saved before any award). */
const awardsOf = (session) => (Array.isArray(session?.xpAwards) ? session.xpAwards : []);

/** The typed amount as a whole number above 0, or 0. */
function wholeAmount(raw) {
  const n = Math.trunc(Number(raw));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Pay `amount` XP to every tracked crawler of a session, once. GM-side (the engine method is in `GM_ONLY_METHODS`).
 * @param {object} engine `COGSessionEngine`
 * @param {string} sessionId
 * @param {object} [options]
 * @param {number} [options.amount] XP for each tracked crawler
 * @param {boolean} [options.ruleBreak] a second award already confirmed by the caller
 * @param {boolean} [options.interactive] false refuses a second award instead of asking
 * @returns {Promise<{ paid: boolean, amount: number, crawlers: object[], ruleBreak: boolean, busy?: boolean, declined?: boolean, empty?: boolean }>}
 */
export async function awardSessionXP(engine, sessionId, { amount, ruleBreak = false, interactive } = {}) {
  const each = wholeAmount(amount);
  const none = (extra) => ({ paid: false, amount: each, crawlers: [], ruleBreak: false, ...extra });
  if (paying.has(sessionId)) return none({ busy: true });
  paying.add(sessionId);
  try {
    const session = engine.getAllSessions().find((s) => s.id === sessionId);
    if (!session || !each) return none({ empty: true });
    const tracked = Object.values(session.crawlers || {}).filter((c) => engine.isCrawlerTracked(session, c.actorId));
    if (!tracked.length) return none({ empty: true });

    const previous = awardsOf(session);
    let brokeRule = false;
    if (previous.length) {
      const last = previous[previous.length - 1];
      const label = session.title || `Session ${session.number ?? ''}`.trim();
      const res = await confirmRuleBreak({
        title: 'Session XP Already Awarded',
        message: `${label} already paid ${last.amount} XP to each crawler (${new Date(last.at).toLocaleString()}). Pay ${each} XP each again as a Rule Break?`,
        options: { ruleBreak, interactive }
      });
      if (!res.confirmed) return none({ declined: true });
      brokeRule = true;
    }

    const crawlers = [];
    for (const c of tracked) {
      const actor = engine._getActor(c.actorId);
      if (typeof actor?.awardExperience !== 'function') continue;
      const res = await actor.awardExperience(each, { notify: true });
      if (!res) continue;
      crawlers.push({
        actorId: c.actorId,
        name: actor.name,
        awardedXP: each,
        oldXP: res.oldXP,
        newXP: res.newXP,
        oldLevel: res.oldLevel,
        newLevel: res.newLevel,
        levelsGained: Math.max(0, res.newLevel - res.oldLevel),
        pointsGained: res.pointsGained
      });
    }

    // Read the sessions again: a recorder may have saved while the awards were written.
    const record = async () => {
      const sessions = engine.getAllSessions();
      const fresh = sessions.find((s) => s.id === sessionId);
      if (fresh) {
        fresh.xpAwards = [...awardsOf(fresh), { at: Date.now(), amount: each, ruleBreak: brokeRule, crawlers }];
        await engine.saveAllSessions(sessions);
      }
    };
    // The read and the save are one queued job (the awards above need no queue: they write actors).
    await enqueueSessionWrite(record);
    return { paid: true, amount: each, crawlers, ruleBreak: brokeRule };
  } finally {
    paying.delete(sessionId);
  }
}
