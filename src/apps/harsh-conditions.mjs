/**
 * The GM's Harsh Conditions dialog (core p. 76), opened from the floor clock HUD: pick a hazard, how far, and which of the
 * selected tokens it happens to. A fall posts one damage card per ticked token; hunger and thirst post one card for the
 * ticked crawlers (the GM's day card). Apps glue only: the rules are in `fall-damage.mjs` and `hunger-thirst.mjs`.
 */
import { postFallDamage } from '../documents/actor/fall-damage.mjs';
import { postHungerThirstCard } from '../chat/hunger-thirst-card.mjs';
import { endPrivation, notifyPrivationEnded } from '../documents/actor/hunger-thirst.mjs';
import { dialogAnswer } from '../utils/ui/dialog-answer.mjs';
import { escapeAttr } from '../utils/escape-attr.mjs';
import { isChecked } from '../utils/roll/roll-context.mjs';
import { langText } from '../utils/lang-text.mjs';

const text = langText({
  'COG.HarshConditions.DialogTitle': 'Harsh Conditions',
  'COG.HarshConditions.Hazard': 'Hazard',
  'COG.HarshConditions.Fall': 'Fall',
  'COG.HarshConditions.Feet': 'Feet fallen',
  'COG.HarshConditions.Fallers': 'Who',
  'COG.HarshConditions.Confirm': 'Apply',
  'COG.HarshConditions.HungerThirst': 'Hunger and thirst',
  'COG.HarshConditions.Ate': 'Ate',
  'COG.HarshConditions.Drank': 'Drank',
  'COG.HarshConditions.NoCrawler': 'Select a crawler first: hunger and thirst happen to crawlers.',
  'COG.HarshConditions.GmOnly': 'Only the GM can trigger a hazard.',
  'COG.HarshConditions.SelectToken': 'Select the token or tokens first.'
});

const notify = (level, key) => globalThis.ui?.notifications?.[level]?.(`Sprinter RPG | ${text(key)}`);

/** The actors of the controlled tokens, one each by uuid. */
function controlledActors() {
  const seen = new Map();
  for (const token of globalThis.canvas?.tokens?.controlled ?? []) {
    const actor = token?.actor;
    if (actor?.uuid && !seen.has(actor.uuid)) seen.set(actor.uuid, actor);
  }
  return [...seen.values()];
}

/**
 * Ask the GM which hazard happens to which selected token. GM only.
 * @returns {Promise<ChatMessage[]|null>} the posted cards, or null (not a GM, nothing selected, cancelled)
 */
export async function openHarshConditionsDialog() {
  return openHazardsDialog();
}

/**
 * The hazards `openHazardsDialog` offers: `run(actor, answer)` posts one actor's card, `runAll(actors, answer)` one card for
 * all ticked actors; `crawlersOnly` takes only ticked crawlers.
 */
const HAZARDS = Object.freeze([
  Object.freeze({ id: 'fall', labelKey: 'COG.HarshConditions.Fall', usesFeet: true, run: (actor, answer) => postFallDamage(actor, answer.feet) }),
  Object.freeze({
    id: 'hungerThirst', labelKey: 'COG.HarshConditions.HungerThirst', crawlersOnly: true,
    runAll: (actors) => postHungerThirstCard(actors, { days: 1, endedDay: null })
  }),
  Object.freeze({ id: 'ate', labelKey: 'COG.HarshConditions.Ate', crawlersOnly: true, runAll: (actors) => endAll(actors, 'hunger') }),
  Object.freeze({ id: 'drank', labelKey: 'COG.HarshConditions.Drank', crawlersOnly: true, runAll: (actors) => endAll(actors, 'thirst') })
]);

/** End the until-fed or until-watered Fatigued of each actor and say so once; posts nothing. */
async function endAll(actors, kind) {
  let count = 0;
  for (const actor of actors) count += (await endPrivation(actor, kind)).length;
  notifyPrivationEnded(actors.map((a) => a.name).join(', '), count);
  return null;
}

/** Show the feet field only while the selected hazard uses it (a fall); the dialog's `render` wires this to the select. */
function wireFeetField(root) {
  const select = root?.querySelector?.('select[name="hazard"]');
  const feet = root?.querySelector?.('[data-hazard-field="feet"]');
  if (!select || !feet) return;
  const sync = () => { feet.hidden = !HAZARDS.find((h) => h.id === select.value)?.usesFeet; };
  select.addEventListener('change', sync);
  sync();
}

/**
 * The dialog with every hazard: pick one and which of the selected tokens it happens to. GM only.
 * @returns {Promise<ChatMessage[]|null>} the posted cards, or null (not a GM, nothing selected, cancelled, no crawler ticked)
 */
async function openHazardsDialog() {
  if (!globalThis.game?.user?.isGM) { notify('warn', 'COG.HarshConditions.GmOnly'); return null; }
  const targets = controlledActors();
  if (!targets.length) { notify('warn', 'COG.HarshConditions.SelectToken'); return null; }
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  if (typeof DialogV2?.prompt !== 'function') return null;
  const hazardOptions = HAZARDS.map((h) => `<option value="${escapeAttr(h.id)}">${escapeAttr(text(h.labelKey))}</option>`).join('');
  const targetRows = targets.map((a) => `<label class="cog-party-pick"><input type="checkbox" name="faller" value="${escapeAttr(a.uuid)}" checked> ${escapeAttr(a.name)}</label>`).join('');
  const content = `<label>${escapeAttr(text('COG.HarshConditions.Hazard'))} <select name="hazard">${hazardOptions}</select></label>
    <label data-hazard-field="feet">${escapeAttr(text('COG.HarshConditions.Feet'))} <input type="number" name="feet" min="0" step="1" value="10"></label>
    <fieldset><legend>${escapeAttr(text('COG.HarshConditions.Fallers'))}</legend>${targetRows}</fieldset>`;
  let answer;
  try {
    answer = dialogAnswer(await DialogV2.prompt({
      window: { title: text('COG.HarshConditions.DialogTitle') },
      content,
      render: (event, dialog) => wireFeetField(dialog?.element ?? event?.target?.element),
      ok: {
        label: text('COG.HarshConditions.Confirm'),
        callback: (_event, button) => ({
          hazard: button?.form?.elements?.hazard?.value ?? '',
          feet: button?.form?.elements?.feet?.value ?? '',
          uuids: [...(button?.form?.querySelectorAll?.('input[name="faller"]') ?? [])].filter(isChecked).map((el) => el.getAttribute('value'))
        })
      },
      rejectClose: false,
      modal: true
    }));
  } catch {
    return null;
  }
  const hazard = HAZARDS.find((h) => h.id === answer?.hazard);
  if (!hazard) return null;
  const ticked = targets.filter((a) => answer.uuids.includes(a.uuid));
  const chosen = hazard.crawlersOnly ? ticked.filter((a) => a.type === 'crawler') : ticked;
  if (hazard.crawlersOnly && !chosen.length) { notify('warn', 'COG.HarshConditions.NoCrawler'); return null; }
  if (hazard.runAll) {
    const message = await hazard.runAll(chosen, answer);
    return message ? [message] : [];
  }
  const posted = [];
  for (const actor of chosen) {
    const message = await hazard.run(actor, answer);
    if (message) posted.push(message);
  }
  return posted;
}
