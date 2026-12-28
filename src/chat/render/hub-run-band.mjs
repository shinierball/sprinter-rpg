/**
 * Render-time difficulty select on a hub fight card's run button (10.95 D4a). The posted `content` is untouched: the GM's client draws a select before each "Start the fight" button, and the button's handler
 * reads it at click time (`chat/actions/hub-run-scenario.mjs`). The select has no `name` and no `data-action`. Built with DOM
 * properties and `textContent`, so no typed text is read as markup.
 */
import { isGmAuthored } from '../chat-relay.mjs';
import { HUB_RUN_SCENARIO_ACTION } from '../hub-card.mjs';
import { parseHubTag } from '../../data/tag-vocabulary.mjs';
import { findHub } from '../../documents/hub/find.mjs';
import { partySizeNow } from '../../documents/hub/run-scenario.mjs';
import { bandOptions } from '../../utils/hub/band-options.mjs';
import { referenceBandOf } from '../../utils/hub/scenario-scale.mjs';
import { localiseKey } from '../../utils/lang-text.mjs';
import { imbalanceFightHint } from '../../utils/imbalance/fight-hint.mjs';
import { el } from './element.mjs';

/** The select's marker attribute (`data-hub-run-band`) as a selector; the handler finds the select beside its button by it. */
export const HUB_RUN_BAND_SELECTOR = 'select[data-hub-run-band]';

function bandSelect(doc, options) {
  const label = localiseKey('COG.Hub.Fight.Band');
  const select = el(doc, 'select', 'cog-hub-run-band');
  select.setAttribute('data-hub-run-band', '');
  select.dataset.gmOnly = 'true';
  select.setAttribute('aria-label', label);
  select.dataset.tooltipText = label;
  for (const o of options) {
    const option = el(doc, 'option', '', o.label);
    option.value = o.value;
    if (o.selected) { option.selected = true; option.setAttribute('selected', ''); }
    select.append(option);
  }
  return select;
}

/**
 * Draw a difficulty select before each run button of a GM's hub fight card. Idempotent; a button whose hub or scenario is gone gets none.
 * @param {HTMLElement} root the rendered message element
 * @param {ChatMessage} message
 */
export function renderHubRunBand(root, message) {
  if (!root?.querySelectorAll || !globalThis.game?.user?.isGM || !isGmAuthored(message)) return;
  const doc = root.ownerDocument;
  for (const button of root.querySelectorAll(`button[data-action="${HUB_RUN_SCENARIO_ACTION}"]`)) {
    if (button.previousElementSibling?.matches?.(HUB_RUN_BAND_SELECTOR)) continue;
    const parsed = parseHubTag(String(button.dataset.hub ?? ''));
    const found = parsed ? findHub(parsed.kind, parsed.key) : null;
    const scenario = (found?.page?.system?.scenarios ?? []).find((row) => row?.id === button.dataset.scenario) ?? null;
    if (!scenario) continue;
    const hint = imbalanceFightHint();
    if (hint) {
      const line = el(doc, 'span', 'cog-label-hint cog-hub-run-imbalance', hint);
      line.dataset.gmOnly = 'true';
      button.before(line);
    }
    button.before(bandSelect(doc, bandOptions(partySizeNow(), referenceBandOf(scenario))));
  }
}
