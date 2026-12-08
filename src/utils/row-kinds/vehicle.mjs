/** Core kinds of `vehicleModifiers`, registered at import. */
import { registerCoreKind, appraisal, pricedAs } from './registry.mjs';
import { moveBonus, tierLevel } from '../../data/rules/value-rules.mjs';
import { FLIGHT_LIMITED_TAG } from '../../data/tag-vocabulary.mjs';

/**
 * The Moves a creature may have (`CONFIG.COG.moveModes`): `move` is the ground Move; the rest are the extra modes of a pet's
 * special abilities (core book p. 232). A mode a `moveSet` row names is one of these ids.
 * `stored` is the schema field under `attributes.speed` the mode's stored feet live in (`jump` has none).
 * @type {Record<string, { id: string, label: string, stored: string|null }>}
 */
export const MOVE_MODES = {
  move: { id: 'move', label: 'COG.Rows.Kind.Vehicle.moveSet.Option.move', stored: 'move' },
  swim: { id: 'swim', label: 'COG.Rows.Kind.Vehicle.moveSet.Option.swim', stored: 'swim' },
  fly: { id: 'fly', label: 'COG.Rows.Kind.Vehicle.moveSet.Option.fly', stored: 'fly' },
  burrow: { id: 'burrow', label: 'COG.Rows.Kind.Vehicle.moveSet.Option.burrow', stored: 'burrow' },
  climb: { id: 'climb', label: 'COG.Rows.Kind.Vehicle.moveSet.Option.climb', stored: 'climb' },
  jump: { id: 'jump', label: 'COG.Rows.Kind.Vehicle.moveSet.Option.jump', stored: null }
};

/** The ids a `moveSet` row's option select offers. */
const MOVE_MODE_CHOICES = Object.keys(MOVE_MODES);
const MOVE_MODE_LABELS = Object.fromEntries(Object.values(MOVE_MODES).map((m) => [m.id, m.label]));

/** The modes a `moveMode` row can give at the creature's own Move: every extra mode a Move can be in (not the ground Move or a jump). */
const MOVE_MODE_TRAVEL = Object.freeze(['climb', 'swim', 'fly', 'burrow']);

/**
 * The price of having a Move mode: ground Move above the baseline is Table 46's extra Move; the other modes are class-builder
 * benefits (core pp. 159-160). Shared by `moveSet` (at its feet) and `moveMode` (at the creature's Move).
 */
function modePrice(mode, feet, ctx) {
  if (mode === 'move') return pricedAs(moveBonus(Math.max(0, feet - ctx.prices.baselineMoveFeet)), 'other');
  if (mode === 'fly') return pricedAs(ctx.item?.system?.tags?.includes(FLIGHT_LIMITED_TAG) ? 0 : tierLevel('epic', ctx.prices), 'other');
  return pricedAs(tierLevel(mode === 'jump' ? 'minor' : 'moderate', ctx.prices), 'other');
}

/** The mode a `moveMode` row names; an unknown or blank option reads as climb (the option's default). */
const travelModeOf = (row) => (MOVE_MODE_TRAVEL.includes(row?.option) ? row.option : 'climb');

registerCoreKind('vehicleModifiers', {
  id: 'moveAdd',
  label: 'COG.Rows.Kind.Vehicle.moveAdd.Label',
  hint: 'COG.Rows.Kind.Vehicle.moveAdd.Hint',
  fields: ['value'],
  // Extra Move is Table 46's: +5 ft level 3, then 2 more a 5 ft; a loss of Move mirrors it.
  appraise(row) { const feet = Number(row.value) || 0; return appraisal(Math.sign(feet) * moveBonus(Math.abs(feet)), 'other'); },
  apply: {
    // acc: { adds: number[], multipliers: number[], breakdown }; the rated Move adds every matching row, then multiplies
    move(acc, row, ctx) {
      const n = Number(row.value);
      if (!Number.isFinite(n) || n === 0) return false;
      acc.adds.push(n);
      acc.breakdown.push(`${ctx.label} (${n > 0 ? '+' : ''}${n} ft)`);
    }
  },
  summarize(row) { const n = Number(row.value) || 0; return `Move ${n >= 0 ? '+' : ''}${n} ft`; }
});
registerCoreKind('vehicleModifiers', {
  id: 'moveMultiply',
  label: 'COG.Rows.Kind.Vehicle.moveMultiply.Label',
  hint: 'COG.Rows.Kind.Vehicle.moveMultiply.Hint',
  fields: ['multiplier'],
  // A Move that grows by a factor gains (m - 1) times the baseline Move (Table 46's feet scale); one that shrinks loses it.
  appraise(row, ctx) {
    const feet = (Number(row.multiplier) - 1) * ctx.prices.baselineMoveFeet;
    return pricedAs(Math.sign(feet) * moveBonus(Math.abs(feet)), 'other');
  },
  apply: {
    move(acc, row, ctx) {
      const m = Number(row.multiplier);
      if (!Number.isFinite(m) || m < 0 || m === 1) return false;
      acc.multipliers.push(m);
      acc.breakdown.push(`${ctx.label} (Move x${m})`);
    }
  },
  summarize(row) { return `Move x${Number(row.multiplier)}`; }
});
registerCoreKind('vehicleModifiers', {
  id: 'moveSet',
  label: 'COG.Rows.Kind.Vehicle.moveSet.Label',
  hint: 'COG.Rows.Kind.Vehicle.moveSet.Hint',
  fields: ['value', 'option'],
  // Ground Move set above the baseline is Table 46's extra Move; the other modes are class-builder benefits (core pp. 159-160).
  appraise(row, ctx) {
    const mode = (typeof row.option === 'string' && row.option.trim()) || 'move';
    return modePrice(mode, Number(row.value) || 0, ctx);
  },
  option: { label: 'COG.Rows.Kind.Vehicle.moveSet.OptionLabel', choices: MOVE_MODE_CHOICES, default: 'move', labels: MOVE_MODE_LABELS },
  apply: {
    // acc.sets: { [mode]: feet }; the creature's Move in that mode is at least the highest matching row (before the adds)
    move(acc, row, ctx) {
      const n = Math.floor(Number(row.value));
      const mode = (typeof row.option === 'string' && row.option.trim()) || 'move';
      if (!Number.isFinite(n) || n <= 0 || !Object.hasOwn(MOVE_MODES, mode)) return false;
      acc.sets ??= {};
      acc.sets[mode] = Math.max(acc.sets[mode] ?? 0, n);
      acc.breakdown.push(`${ctx.label} (${mode === 'move' ? 'Move' : mode} ${n} ft)`);
    }
  },
  summarize(row) {
    const mode = (typeof row.option === 'string' && row.option.trim()) || 'move';
    return `${mode === 'move' ? 'Move' : `Move: ${mode}`} at least ${Number(row.value) || 0} ft`;
  }
});

// "A Climb Move" (Sticky Feet): the creature has the mode at its own rated Move, so the Move changes (a halved Move) carry over.
// acc.atMove maps the mode to the labels of the rows that give it; `creatureMoveOf` reads it (behind the live flag).
registerCoreKind('vehicleModifiers', {
  id: 'moveMode',
  label: 'COG.Rows.Kind.Vehicle.moveMode.Label',
  hint: 'COG.Rows.Kind.Vehicle.moveMode.Hint',
  fields: ['option'],
  appraise(row, ctx) { return modePrice(travelModeOf(row), 0, ctx); },
  option: { label: 'COG.Rows.Kind.Vehicle.moveSet.OptionLabel', choices: [...MOVE_MODE_TRAVEL], default: 'climb', labels: MOVE_MODE_LABELS },
  apply: {
    move(acc, row, ctx) {
      const mode = travelModeOf(row);
      (acc.atMove ??= new Map()).set(mode, [...(acc.atMove.get(mode) ?? []), ctx.label]);
      acc.breakdown.push(`${ctx.label} (${mode} at Move)`);
    }
  },
  summarize(row) { return `Move: ${travelModeOf(row)} at Move`; }
});
