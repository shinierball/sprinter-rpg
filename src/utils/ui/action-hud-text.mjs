import { langText } from '../lang-text.mjs';

/** English fallbacks of the `COG.ActionHud.*` lang keys (lang/en.json holds the same text). */
const ACTION_HUD_TEXT = Object.freeze({
  'COG.ActionHud.Incoming': 'Incoming ({count})',
  'COG.ActionHud.EvadeAll': 'Evade all ({count})',
  'COG.ActionHud.Evade': 'Evade',
  'COG.ActionHud.Retry': 'Retry Evade',
  'COG.ActionHud.Covered': 'Evade Action spent this round',
  'COG.ActionHud.OutOfRange': 'Out of range',
  'COG.ActionHud.EvadeAllStopped': 'Evaded {done} of {count}; the rest were not rolled.',
  'COG.ActionHud.NoEvadeOnCard': 'This attack\'s card offers no Evade.',
  'COG.ActionHud.Declare': 'Declare',
  'COG.ActionHud.DeclareTip': 'Declare {name}: hits automatically; targets answer in Step 2',
  'COG.ActionHud.Spells': 'Spells ({count})',
  'COG.ActionHud.Cast': 'Cast'
});

/** Localized text with a built-in English fallback (the test harness has no i18n). */
export const actionHudText = langText(ACTION_HUD_TEXT);
