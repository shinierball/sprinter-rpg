/**
 * Chat message render hook handler. Button clicks go through one delegated
 * `data-action` listener (see dispatch.mjs); render-time work lives in ./render/.
 */
import { bindChatActions } from './dispatch.mjs';
import { hideForeignDamageButtons, hideForeignInterruptButtons, hideGmOnlyButtons } from './render/interrupt-visibility.mjs';
import { renderCatcherGate } from './render/catcher-gate.mjs';
import { addSenderBadges } from './render/sender-badges.mjs';
import { renderCameraAward, renderCameraPrompt } from './render/cameras.mjs';
import { renderDamageApplications } from './render/damage-applications.mjs';
import { renderForcedMoves } from './render/forced-move-records.mjs';
import { renderSafeFall } from './render/safe-fall-record.mjs';
import { renderCheckAssists } from './render/check-assists.mjs';
import { renderGradedHealLabel } from './render/graded-heal.mjs';
import { renderHubRunBand } from './render/hub-run-band.mjs';
import { renderCheckDifficulty } from './render/check-difficulty.mjs';
import { renderCheckOffers, renderCheckRerollApply } from './render/check-offers.mjs';
import { renderEvadeAftermath } from './render/evade-aftermath.mjs';
import { renderVehicleCheck } from './render/vehicle-check.mjs';
import { renderPetCheck } from './render/pet-check.mjs';
import { renderObstacleCheck } from './render/obstacle-check.mjs';
import { renderPatronCheck } from './render/patron-check.mjs';
import { hideForeignContestButtons, renderContestDifficulty } from './render/contest.mjs';
import { hideForeignPartyCheckButtons } from './render/party-check.mjs';
import { refreshApplyButtons } from './render/apply-button-targets.mjs';
import { hideSpentInflictButtons } from './render/spell-condition-buttons.mjs';
import { hideForeignItemBuffButtons, renderItemBuffApplied } from './render/item-buff-buttons.mjs';
import { renderDefinitionLinks } from './render/definition-links.mjs';
import { hideGmRuleBreakBadges } from '../utils/rule-break-visibility.mjs';

/**
 * Hook handler for Chat Message rendering.
 * @param {ChatMessage} message
 * @param {HTMLElement} root the rendered message element
 * @param {object} data
 */
export function onRenderChatMessage(message, root, data) {
  if (!root) return;
  bindChatActions(root, message);
  renderDefinitionLinks(root, message);
  renderCheckAssists(root, message);
  renderCheckDifficulty(root, message);
  renderGradedHealLabel(root, message);
  renderCheckOffers(root, message);
  renderEvadeAftermath(root, message);
  renderCheckRerollApply(root, message);
  renderVehicleCheck(root, message);
  renderPetCheck(root, message);
  renderObstacleCheck(root, message);
  renderPatronCheck(root, message);
  renderCameraAward(root, message);
  renderCameraPrompt(root, message);
  renderDamageApplications(root, message);
  renderForcedMoves(root, message);
  renderSafeFall(root, message);
  renderCatcherGate(root, message);
  hideForeignInterruptButtons(root);
  hideForeignDamageButtons(root);
  hideForeignContestButtons(root);
  renderContestDifficulty(root, message);
  hideForeignPartyCheckButtons(root);
  renderHubRunBand(root, message);
  hideGmOnlyButtons(root);
  addSenderBadges(root, message);
  hideGmRuleBreakBadges(root, message);
  hideSpentInflictButtons(root, message);
  renderItemBuffApplied(root, message);
  hideForeignItemBuffButtons(root, message);
  refreshApplyButtons(root, message);
}
