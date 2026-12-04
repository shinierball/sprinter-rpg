/**
 * Haggling with a merchant (core book p. 195, Negotiation; Toolkit p. 91). A crawler spends 5 minutes on an Int-Opposed
 * Negotiation check against the merchant; the active GM's client settles the card into the merchant's `haggles`, one entry
 * per haggler. The percentage a trader gets is read from those entries when a deal is quoted (`haggleFor`). A haggle holds
 * until the GM ends the visit or the same crawler haggles again. The kind is an obstacle check kind: that registry is generic
 * (a card carrying an `obstacle` reference, settled on the GM), and a haggle uses it for the trust check, the degree after a
 * reroll and the GM's copy.
 */
import { langText } from '../../utils/lang-text.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { confirmRuleBreak } from '../../utils/rule-break.mjs';
import { sameParty } from '../../utils/combat/party.mjs';
import { SECONDS_PER_MINUTE } from '../../utils/time/day-clock.mjs';
import { registerObstacleCheckKind } from '../../data/rules/obstacle-rules.mjs';
import { checkSkillIdentifier } from '../../data/rules/detect-rules.mjs';
import { HAGGLE_MINUTES, HAGGLE_SIDES, NEGOTIATION_QUERY, merchantConfig, hagglePercent, haggleSharesWithParty, withHaggle } from '../../data/rules/merchant-rules.mjs';
import { isSuccessOutcome } from '../../utils/roll/check-assists.mjs';
import { foeEntryFor } from '../../chat/actions/check-difficulty.mjs';
import { storefrontProfile } from './merchant-trade.mjs';
import { isShopOwner, profileHaggleTarget } from './trade-profile.mjs';
import { ownedSkillsByQuery, skillByQuery } from './skill-by-query.mjs';
import { advanceDungeonTime } from './actor-environment.mjs';
import { retireButtons } from '../obstacle/trap-spring.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';

const text = langText({
  'COG.Merchant.Haggle.Title': 'Haggle',
  'COG.Merchant.Haggle.Ask': 'This haggle breaks a rule. Haggle anyway as a Rule Break?',
  'COG.Merchant.Haggle.noHaggling': 'This merchant does not haggle.',
  'COG.Merchant.Haggle.ownParty': 'This merchant is in your party; Negotiation does not work on your own party.',
  'COG.Merchant.Haggle.Won': '{percent}% in {name}\'s favour.',
  'COG.Merchant.Haggle.Lost': 'No deal: the price stands.',
  'COG.Merchant.Haggle.Rank': '{name} has Negotiation Rank {rank}.',
  'COG.Merchant.Haggle.Shares': 'Party members trade at this price.',
  'COG.Merchant.Haggle.Earlier': '{name} haggled earlier this visit: {percent}%.',
  'COG.Merchant.Haggle.RuleBreak': 'Haggled as a Rule Break.',
  'COG.Merchant.Haggle.Advance': 'Advance time {minutes} min',
  'COG.Merchant.Haggle.Advanced': 'The clock ran on {minutes} minutes.',
  'COG.Merchant.Haggle.SideAsk': 'Which side of the deal are you haggling over? A haggle moves one side and covers one deal.',
  'COG.Merchant.Haggle.SideBuy': 'Buying',
  'COG.Merchant.Haggle.SideSell': 'Selling',
  'COG.Merchant.Haggle.SideCancel': 'Cancel',
  'COG.Merchant.Haggle.SideNote': 'Moves {side} lines, for one deal.',
  'COG.Storefront.Trade.HaggleDisadvantage': 'Haggling at another crawler\'s shop (house rule)'
});

const HAGGLE_KIND = 'haggle';
const NEGOTIATION_IDENTIFIER = checkSkillIdentifier({ query: NEGOTIATION_QUERY });

/**
 * The pre-roll problems of a haggle, as codes: a merchant that does not haggle, a merchant in the haggler's own party. At a
 * storefront the settings are the storefront's and the party test is against its owner (`opponent`).
 */
function preRollProblems(trader, merchant, cfg = merchantConfig(merchant), opponent = merchant) {
  const problems = [];
  if (!cfg?.acceptsHaggling) problems.push('noHaggling');
  if (sameParty(opponent, trader)) problems.push('ownParty');
  return problems;
}

/**
 * Ask which side a haggle moves (Question 2952 c): the lines the crawler buys or the lines it sells.
 * @param {string} [preset] a side already chosen
 * @returns {Promise<'buy'|'sell'|null>} null when the dialog is closed or cancelled
 */
async function askHaggleSide(preset) {
  if (HAGGLE_SIDES.includes(preset)) return preset;
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  if (typeof DialogV2?.wait !== 'function') return null;
  const picked = await DialogV2.wait({
    window: { title: text('COG.Merchant.Haggle.Title') },
    content: `<p>${escapeAttr(text('COG.Merchant.Haggle.SideAsk'))}</p>`,
    buttons: [
      { action: 'buy', label: text('COG.Merchant.Haggle.SideBuy'), default: true },
      { action: 'sell', label: text('COG.Merchant.Haggle.SideSell') },
      { action: 'cancel', label: text('COG.Merchant.Haggle.SideCancel') }
    ],
    rejectClose: false,
    modal: true
  });
  return HAGGLE_SIDES.includes(picked) ? picked : null;
}

/**
 * Roll a haggle for a crawler against a merchant: Negotiation, Int-Opposed against the merchant (Difficulty `10 + Int Mod +
 * Floor`, worked out on the roll path). A problem the book names (the merchant does not haggle, or is in the crawler's party)
 * is asked as a Rule Break confirm first; declining rolls nothing.
 * @param {Actor} trader a crawler
 * At a storefront the foe is the shop's owner, so the Difficulty is static and the owner need not
 * be online; a haggler outside the owner's party rolls with one Disadvantage (core p. 195, "other entities"; a house rule
 * here); the side is always asked; the owner cannot haggle at their own shop.
 * @param {Actor} merchant an enabled merchant NPC, or a space with a Storefront
 * @param {{ tokenUuid?: string, interactive?: boolean, side?: 'buy'|'sell' }} [options] `side`: the side the haggle moves (asked when absent)
 * @returns {Promise<ChatMessage|null>} the card; null for a non-merchant, on a declined confirm, a cancelled side or with no Negotiation to roll
 */
export async function rollHaggle(trader, merchant, { tokenUuid = '', interactive, side } = {}) {
  const profile = storefrontProfile(merchant);
  const cfg = profile ? profile.cfg : merchantConfig(merchant);
  if (trader?.type !== 'crawler' || !cfg || (profile && isShopOwner(profile, trader))) return null;
  const foe = profile ? profile.opponent : merchant;
  const problems = preRollProblems(trader, merchant, cfg, foe);
  let ruleBreak = false;
  if (problems.length) {
    const verdict = await confirmRuleBreak({
      title: text('COG.Merchant.Haggle.Title'),
      message: text('COG.Merchant.Haggle.Ask'),
      detailLines: problems.map((code) => text(`COG.Merchant.Haggle.${code}`)),
      options: { interactive }
    });
    if (!verdict.confirmed) return null;
    ruleBreak = verdict.ruleBreak;
  }
  const skill = skillByQuery(trader, NEGOTIATION_QUERY);
  if (!skill) return null;
  // The side rides on the obstacle reference's `checkId` (a haggle has no other check id).
  const named = await askHaggleSide(side);
  if (named === null) return null;
  const outsider = profile && !sameParty(foe, trader) ? { disadvantages: [text('COG.Storefront.Trade.HaggleDisadvantage')] } : {};
  return trader.rollSkill(skill, {
    obstacle: { kind: HAGGLE_KIND, targetUuid: merchant.uuid, tokenUuid, ruleBreak, ...(named ? { checkId: named } : {}) },
    difficulty: { mode: 'opposed', stat: 'int', foe: foeEntryFor(foe, 'int', trader) },
    ...outsider
  });
}

/**
 * Settle a haggle card (the active GM's client): the haggler's entry on the merchant takes the card's percentage, replaced
 * by a reroll of the same card or a later card and untouched by an older one settled again.
 */
async function settleHaggle(message, { record, ref, outcome }) {
  if (record.skillIdentifier !== NEGOTIATION_IDENTIFIER) return null;
  const merchant = resolveActorByUuid(ref.targetUuid);
  const roller = resolveActorByUuid(record.rollerUuid);
  const profile = storefrontProfile(merchant);
  const cfg = profile ? profile.cfg : merchantConfig(merchant);
  if (!cfg || roller?.type !== 'crawler') return null;
  const rank = ownedSkillsByQuery(roller, NEGOTIATION_QUERY)[0]?.rank ?? 0;
  const percent = hagglePercent({ rank, success: isSuccessOutcome(outcome) });
  const earlier = cfg.haggles.find((h) => h.actorUuid === roller.uuid);
  const side = HAGGLE_SIDES.includes(ref.checkId) ? ref.checkId : '';
  const entry = {
    actorUuid: roller.uuid, percent, rank, messageId: String(message.id ?? ''), cardTime: Math.max(0, Math.trunc(Number(message.timestamp)) || 0),
    ...(side ? { side } : {})
  };
  const next = withHaggle(cfg.haggles, entry);
  const target = profile ? profileHaggleTarget(profile) : { doc: merchant, path: 'system.merchant.haggles' };
  if (next !== cfg.haggles) await target.doc.update({ [target.path]: next });

  const lines = [percent > 0
    ? { text: text('COG.Merchant.Haggle.Won', { percent, name: roller.name }), tone: 'good' }
    : { text: text('COG.Merchant.Haggle.Lost'), tone: 'neutral' }];
  const notes = [text('COG.Merchant.Haggle.Rank', { name: roller.name, rank })];
  if (side && percent > 0) notes.push(text('COG.Merchant.Haggle.SideNote', { side: text(`COG.Merchant.Haggle.Side${side === 'buy' ? 'Buy' : 'Sell'}`).toLowerCase() }));
  if (haggleSharesWithParty(rank)) notes.push(text('COG.Merchant.Haggle.Shares'));
  if (earlier && earlier.messageId !== entry.messageId) notes.push(text('COG.Merchant.Haggle.Earlier', { name: roller.name, percent: earlier.percent }));
  if (ref.ruleBreak) notes.push(text('COG.Merchant.Haggle.RuleBreak'));
  const buttons = [{ kind: HAGGLE_KIND, button: 'advance', label: text('COG.Merchant.Haggle.Advance', { minutes: HAGGLE_MINUTES }), data: { actorUuid: roller.uuid } }];
  return { result: { lines }, gmCopy: { lines: [], notes, buttons } };
}

const buttons = {
  /** The GM runs the world clock on by one haggle's minutes, for the haggler. */
  async advance(message, data) {
    await advanceDungeonTime(HAGGLE_MINUTES * SECONDS_PER_MINUTE, { actorUuid: data.actorUuid });
    await retireButtons(message, (b) => b.button !== 'advance', text('COG.Merchant.Haggle.Advanced', { minutes: HAGGLE_MINUTES }));
    return HAGGLE_MINUTES;
  }
};

/** Register the `haggle` check kind (always). Called from `init`. */
export function registerHaggle() {
  registerObstacleCheckKind({ id: HAGGLE_KIND, settle: settleHaggle, queueKey: (ref) => `merchant:${ref.targetUuid}`, buttons });
}

/**
 * End the visit: every haggle on the merchant ends (the GM's call).
 * @param {Actor} merchant
 * @returns {Promise<boolean>} whether the haggles were cleared
 */
export async function endVisit(merchant) {
  if (!globalThis.game?.user?.isGM) return false;
  const profile = storefrontProfile(merchant);
  if (!profile && !merchantConfig(merchant)) return false;
  const target = profile ? profileHaggleTarget(profile) : { doc: merchant, path: 'system.merchant.haggles' };
  await target.doc.update({ [target.path]: [] });
  return true;
}
