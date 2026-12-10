/**
 * The describer's gear-set wording. Its defaults are identical to the `COG.GearSets.Tier` / `COG.GearSets.Badge` entries
 * of lang/en.json (a test checks it), so a headless test reads the same text as the language file. `PercentFromFlats`
 * is the stat table's "after flat bonuses" wording, which the stat lines share.
 */
import { gearSetTag } from '../../data/tag-vocabulary.mjs';
import { getTagDefinition } from '../../data/tag-definitions.mjs';
import { langText } from '../lang-text.mjs';

const GEAR_SET_TEMPLATES = Object.freeze({
  'COG.GearSheet.StatBonuses.PercentFromFlats': '{value} {stat} (after flat bonuses)',
  'COG.GearSets.Tier.With': 'With {pieces} pieces of {set}: {text}',
  'COG.GearSets.Tier.Until': '{text} (until {pieces} pieces)',
  'COG.GearSets.Tier.SetLine': 'Set: {set} ({size} pieces)',
  'COG.GearSets.Tier.SetLineWorn': 'Set: {set} ({worn} of {size} equipped)',
  'COG.GearSets.Tier.SetLineOpen': 'Set: {set}',
  'COG.GearSets.Tier.FullSet': 'Full set: {buff}',
  'COG.GearSets.Badge.InForce': 'IN FORCE'
});

/** A gear-set key with `{name}` data: Foundry's i18n when it has the key, else the bundled default. */
export const gearSetText = langText(GEAR_SET_TEMPLATES);

/** The set's name as the tag system labels it (a registered or world set's label, else the id made readable). */
export function gearSetLabel(setId) {
  return getTagDefinition(gearSetTag(setId))?.label || setId;
}
