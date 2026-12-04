/**
 * The achievement a crawler earns for crafting an enchantment with no item to enchant: the time and the materials went
 * on nothing (Question 2925 c). One trophy with the lowest box tier. Awards are the GM's call, so a player's client asks
 * the active GM through the relay, as a craft takes materials out of a space's stash.
 */
import { registerRelayAction, requestRelay } from '../../utils/gm-relay.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { craftText } from '../../utils/crafting/craft-text.mjs';
import { awardAchievement } from './achievement-award.mjs';
import { crawlerDoc, crawlerRef, userOwnsActor } from './personal-space-links.mjs';

const RELAY_ACTION_CRAFT_WASTE = 'craftWasteAchievement';

/** The trophy data: a Bronze trophy and the lowest tier of box. */
const wasteTrophy = () => ({
  name: craftText('COG.CraftWarn.wasteName'),
  system: {
    tier: 'bronze',
    quote: craftText('COG.CraftWarn.wasteQuote'),
    reward: craftText('COG.CraftWarn.wasteReward'),
    rewardBoxes: [{ tier: 'bronze', quantity: 1 }]
  }
});

registerRelayAction(RELAY_ACTION_CRAFT_WASTE, {
  authorize: (payload, requester) => {
    const crawler = crawlerDoc(resolveActorByUuid(payload?.crawlerUuid));
    return Boolean(requester && crawler?.type === 'crawler' && (requester.isGM === true || userOwnsActor(crawler, requester)));
  },
  apply: async (payload) => {
    const crawler = crawlerDoc(resolveActorByUuid(payload?.crawlerUuid));
    if (crawler?.type !== 'crawler') return { ok: false, reason: 'invalid' };
    await awardAchievement(crawler, wasteTrophy(), { repeatable: true });
    return { ok: true };
  }
});

/** Award the wasted-resources trophy to a crawler (through the GM relay from a player's client). */
export async function awardCraftWaste(actor) {
  await requestRelay(RELAY_ACTION_CRAFT_WASTE, { crawlerUuid: crawlerRef(actor) });
}
