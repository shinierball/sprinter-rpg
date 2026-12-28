/**
 * AI Imbalance stage wording: a stage's name and its one-line effect.
 */
import { langText } from '../lang-text.mjs';

const effectText = langText({
  'COG.Imbalance.Effect.LootNone': 'No loot shift',
  'COG.Imbalance.Effect.LootOne': 'Loot +{n} tier',
  'COG.Imbalance.Effect.LootMany': 'Loot +{n} tiers',
  'COG.Imbalance.Effect.MobsNone': 'mobs at the Floor',
  'COG.Imbalance.Effect.MobsBonus': 'mobs Floor +{n}'
});

/**
 * A stage's name: its lang key when the catalogue has one, else its own label (a homebrew stage).
 * @param {{ id: string, label: string, labelKey?: string }} stage
 */
export function imbalanceStageLabel(stage) {
  const key = stage.labelKey || `COG.Imbalance.Stage.${stage.id}`;
  return globalThis.game?.i18n?.has?.(key) ? globalThis.game.i18n.localize(key) : stage.label;
}

/**
 * The one-line effect of a stage: "Loot +1 tier, mobs Floor +1".
 * @param {{ lootTierSteps: number, mobFloorBonus: number }} stage
 */
export function imbalanceEffectLine(stage) {
  const loot = stage.lootTierSteps > 0
    ? effectText(stage.lootTierSteps === 1 ? 'COG.Imbalance.Effect.LootOne' : 'COG.Imbalance.Effect.LootMany', { n: stage.lootTierSteps })
    : effectText('COG.Imbalance.Effect.LootNone');
  const mobs = stage.mobFloorBonus > 0
    ? effectText('COG.Imbalance.Effect.MobsBonus', { n: stage.mobFloorBonus })
    : effectText('COG.Imbalance.Effect.MobsNone');
  return `${loot}, ${mobs}`;
}
