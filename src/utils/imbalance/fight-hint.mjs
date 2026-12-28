/**
 * The fight hint line (house rule): while the AI Imbalance gives mobs a Floor bonus, the GM's run dialog and hub fight
 * card say what Floor the mobs fight at. GM only; the dial never changes Table 49's counts.
 */
import { getCurrentFloor } from '../floor/current-floor.mjs';
import { currentImbalance } from './imbalance-setting.mjs';
import { imbalanceStageLabel } from './stage-text.mjs';
import { langText } from '../lang-text.mjs';

const hintText = langText({ 'COG.Imbalance.FightHint': 'AI Imbalance ({stage}): mobs fight at Floor {floor} + {bonus}.' });

/** @returns {string} the line, or '' when the user is a player or the stage gives mobs nothing */
export function imbalanceFightHint() {
  if (!globalThis.game?.user?.isGM) return '';
  const { stage } = currentImbalance();
  if (!(stage.mobFloorBonus > 0)) return '';
  return hintText('COG.Imbalance.FightHint', { stage: imbalanceStageLabel(stage), floor: getCurrentFloor(), bonus: stage.mobFloorBonus });
}
