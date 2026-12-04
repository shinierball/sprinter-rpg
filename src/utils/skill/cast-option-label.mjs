/**
 * The words for a spell's cast option, composed from its fields (12.19). Kept apart from `cast-options.mjs` because
 * `rank-breaks.mjs` (which `cast-options.mjs` reads) lists an option in a tier's summary.
 * Strings live under `COG.CastOption` in lang/en.json.
 */
import { langText } from '../lang-text.mjs';

const KEY = 'COG.CastOption';

export const castOptionText = langText({
  [`${KEY}.Title`]: 'Cast {spell}',
  [`${KEY}.Standard`]: 'Standard cast',
  [`${KEY}.Mana`]: '{n} Mana',
  [`${KEY}.Damage`]: '{n} Damage',
  [`${KEY}.RankDie`]: '+1 Rank Die',
  [`${KEY}.RankDice`]: '+{n} Rank Dice',
  [`${KEY}.Instead`]: '{list} instead of damage',
  [`${KEY}.Line`]: 'Cast option: {label}',
  [`${KEY}.NeedsRank`]: '{label} needs Rank {rank} ({spell} is Rank {current}). Cast anyway as a Rule Break?',
  [`${KEY}.RoundEnd`]: 'At the end of the round: {n} {type}',
  [`${KEY}.RoundEndNow`]: 'At the end of the round: {n} {type} (no round running: dealt now)',
  [`${KEY}.RoundEndCard`]: '{source}: {n} {type} (round end)'
});

/**
 * The label of one option: its own `label` when set, else composed from what it changes ("3 Mana · -4 Damage").
 * @param {{ label?: string, manaCost?: number|null, damageBonus?: number, rankDamageDice?: number, replacesDamage?: boolean, debuffs?: string[] }} option
 * @param {(ref: string) => string} [labelOf] names a debuff reference
 * @returns {string}
 */
export function castOptionLabel(option, labelOf = (ref) => ref) {
  const own = String(option?.label ?? '').trim();
  if (own) return own;
  const parts = [];
  if (option?.manaCost != null) parts.push(castOptionText(`${KEY}.Mana`, { n: Number(option.manaCost) }));
  const bonus = Math.trunc(Number(option?.damageBonus) || 0);
  if (bonus) parts.push(castOptionText(`${KEY}.Damage`, { n: bonus > 0 ? `+${bonus}` : String(bonus) }));
  const dice = Math.trunc(Number(option?.rankDamageDice) || 0);
  if (dice === 1) parts.push(castOptionText(`${KEY}.RankDie`));
  else if (dice > 1) parts.push(castOptionText(`${KEY}.RankDice`, { n: dice }));
  const debuffs = (Array.isArray(option?.debuffs) ? option.debuffs : []).map((ref) => labelOf(ref)).join(', ');
  if (option?.replacesDamage) parts.push(castOptionText(`${KEY}.Instead`, { list: debuffs || '?' }));
  else if (debuffs) parts.push(debuffs);
  return parts.join(' · ') || String(option?.id ?? '');
}
