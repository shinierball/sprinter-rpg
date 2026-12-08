/**
 * Text of the five-step combat round: Rule Break prompts and the tracker's declarations list.
 * The phase is called "Interrupt" in every new string.
 */
import { langText } from '../lang-text.mjs';

/** English fallbacks of the `COG.Combat.*` lang keys (lang/en.json holds the same text). */
export const COMBAT_ROUND_TEXT = Object.freeze({
  'COG.AuraPulse.Title': 'Aura Pulses: Round {round}',
  'COG.AuraPulse.Damage': '{amount} HP ({type})',
  'COG.AuraPulse.NoBarLost': 'no Health Bar lost ({type})',
  'COG.AuraPulse.DamageRoll': '{aura}: {formula} = {total} {type}',
  'COG.AuraPulse.Debuff': '+{debuff}',
  'COG.AuraPulse.Heal': '+{bars} bars',
  'COG.AuraPulse.Cleanse': 'cleansed {debuff}',
  'COG.AuraPulse.Failed': '{aura} failed on {name}: {message}',
  'COG.ZonePulse.Title': 'Zone Pulses: Round {round}',
  'COG.ZonePulse.Condition': '+{condition}',
  'COG.ZonePulse.Ended': '{zone} fades',
  'COG.ZonePulse.Placed': 'Area placed: {name}',
  'COG.ZonePulse.LineLengthRolled': 'Line length {formula}: rolled {feet} ft.',
  'COG.ZonePulse.PlacedRounds': 'Lasts {rounds} round(s); it pulses at each Clean Up.',
  'COG.ZonePulse.PlacedUntilDismissed': 'Lasts until dismissed; it pulses at each Clean Up.',
  'COG.ZonePulse.PlacedMarker': 'Marks the area; it clears at the end of the round.',
  'COG.ZonePulse.PlacedClearsIn': 'Marks the area; it clears in {time}.',
  'COG.ZonePulse.Dismiss': 'Dismiss Zone',
  'COG.Combat.RuleBreakTitle': 'Rule Break',
  'COG.Combat.SkipStep': 'Jumping from {from} to {to} skips a step of the round. Jump ahead as a Rule Break?',
  'COG.Combat.BonusActionClaimed': '{name} has already claimed their AI Favor Bonus Action this round.',
  'COG.Combat.BonusActionNoFavor': '{name} does not have enough AI Favor ({favor} available, 1 required).',
  'COG.Combat.BonusActionAnyway': 'Spend it anyway as a Rule Break?',
  'COG.Combat.BonusActionLedger': 'Bonus Action ({name})',
  'COG.Combat.AdversaryPower.Title': 'Adversary Power',
  'COG.Combat.AdversaryPower.Crawlers': 'Crawlers only: {band} ({mobs}, {party} crawlers)',
  'COG.Combat.AdversaryPower.Allies': 'All crawler-side allies: {band} ({mobs}, party of {party})',
  'COG.Combat.AdversaryPower.Party': 'Party of {party}: {band} ({mobs})',
  'COG.Combat.AdversaryPower.MobCountOne': '{count} Mob',
  'COG.Combat.AdversaryPower.MobCount': '{count} Mobs',
  'COG.Combat.AdversaryPower.NoMobs': 'No Mobs yet',
  'COG.Combat.AdversaryPower.Weak': 'Weak',
  'COG.Combat.AdversaryPower.Moderate': 'Moderate',
  'COG.Combat.AdversaryPower.Strong': 'Strong',
  'COG.Combat.AdversaryPower.Overwhelming': 'Overwhelming',
  'COG.Combat.AdversaryPower.OrMore': '{count}+',
  'COG.Combat.AdversaryPower.Tip': "Table 49: a starting point for the number of Mobs; adjust it to the table. Pets and other allies count toward a boss's actions, so both party counts are shown.",
  'COG.Combat.EndRoundOpenDeclarations': '{count} declared mob attack(s) are still unresolved. End the round anyway as a Rule Break?',
  'COG.Combat.Declarations': 'Declared Attacks',
  'COG.Combat.NoDeclarations': 'No mob attacks declared this round.',
  'COG.Combat.EvadeDC': 'Evade DC {dc}',
  'COG.Combat.AreaShort': 'Area',
  'COG.Combat.ResolveDeclared': 'Resolve now (Step 3)',
  'COG.Combat.StepPrev': 'Previous Combat Step',
  'COG.Combat.StepNext': 'Next Combat Step',
  'COG.Combat.EndRoundReset': 'End Round & Reset',
  'COG.Combat.EndRoundResetTip': 'Clean Up is done: end the round, reset every action and start the next round at Step 1.',
  'COG.Combat.StepsReadOnly': 'The GM moves the round along.',
  'COG.Combat.Resolved': 'Resolved',
  'COG.Combat.Redirected': 'Taunted',
  'COG.Combat.Intercepted': 'Caught',
  'COG.Combat.TargetStatus.declared': 'Awaiting Interrupt',
  'COG.Combat.TargetStatus.evaded': 'Evaded',
  'COG.Combat.TargetStatus.evaded-half': 'Evaded (half damage)',
  'COG.Combat.TargetStatus.hit': 'Evade failed',
  'COG.Combat.TargetStatus.missed': 'Missed',
  'COG.Combat.TargetStatus.resolved': 'Hit'
});

/** Localized text with a built-in English fallback (the test harness has no i18n). */
export const combatText = langText(COMBAT_ROUND_TEXT);
