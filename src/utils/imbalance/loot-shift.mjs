/**
 * The AI Imbalance loot shift (house rule): a loot box's generated loot is rolled some tiers above the
 * box's own tier. Pure: it walks the registered tiers in rank order (homebrew tiers included; no tier name in the code).
 */
import { lootBoxTiersInOrder, resolveLootBoxTier } from '../../data/loot-box-tiers.mjs';

/**
 * The tier `steps` places above `tierId`, held at the last tier.
 * @param {string} tierId a tier id; one not in the registry reads as the default tier (Bronze) first
 * @param {number} steps whole places up (0 or a bad number = none)
 * @param {{ id: string }[]} [tiers] the tiers in rank order
 * @returns {{ id: string, from: string, steps: number, clamped: boolean }} `clamped` when the walk hit the top tier
 */
export function shiftedLootTier(tierId, steps, tiers = lootBoxTiersInOrder()) {
  const from = resolveLootBoxTier(tierId);
  const wanted = Number.isInteger(steps) && steps > 0 ? steps : 0;
  const at = Math.max(0, tiers.findIndex((t) => t.id === from));
  const top = tiers.length - 1;
  const to = Math.min(top, at + wanted);
  return { id: tiers[to]?.id ?? from, from, steps: wanted, clamped: at + wanted > top && wanted > 0 };
}
