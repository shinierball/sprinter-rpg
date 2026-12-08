import { describeScale, resolveScalar, scaledNumber } from '../roll/scalars.mjs';

/**
 * A buff's Mana per firing after its `manaScaleBy`: the rolled `manaPerRound` times the scalar the spec names (the Int Mod
 * for `stat` int, the score for `statValue`), the scalar engine's own rule (`raw x (base + per x n)`, whole, rounded down).
 * A buff with no scale, or one whose scalar cannot be resolved (the engine already warned), gives the rolled amount unchanged.
 * @param {object} buff a buff item, or a buff-shaped entry (`system.manaScaleBy`)
 * @param {number} rolled the amount the formula gave for one firing
 * @param {object} actor the bearer the scalar reads
 * @returns {{ amount: number, note: string }} `note` says what the amount was scaled by ('' when it was not)
 */
export function scaledMana(buff, rolled, actor) {
  const spec = buff?.system?.manaScaleBy;
  if (!spec || !String(spec.source ?? '').trim()) return { amount: rolled, note: '' };
  const resolved = resolveScalar(spec, { actor, source: buff, carrier: buff, phase: 'use', context: { phase: 'use' } });
  if (!resolved.ok) return { amount: rolled, note: '' };
  return { amount: scaledNumber(rolled, spec, resolved.n, 'whole'), note: describeScale(spec, resolved.n) };
}
