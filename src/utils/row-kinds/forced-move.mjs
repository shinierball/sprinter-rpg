/** The `forcedMove` kind of `damageModifiers`, registered at import. */
import { registerCoreKind, appraisal, pricedAs } from './registry.mjs';

/** The ways a hit can move its target (core book pp. 69-70): away from the source, toward it, or any way the source says. */
export const FORCED_MOVE_KINDS = Object.freeze({ push: 'push', pull: 'pull', slide: 'slide' });

const CHOICES = Object.values(FORCED_MOVE_KINDS);

/** Feet in one step of a push's price. */
const FEET_PER_PUSH_STEP = 5;

const feetOf = (row) => {
  const n = Math.floor(Number(row?.value));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

// Moves the hit target by `value` feet, `option` the way. Read only by the damage card's forced-move line
// (`collectForcedMoves`); the damage total never sees it. When two rows of one way match, the farthest wins (the book
// restates a distance at a higher Rank; it does not add).
registerCoreKind('damageModifiers', {
  id: 'forcedMove',
  label: 'COG.Rows.Kind.Damage.forcedMove.Label',
  hint: 'COG.Rows.Kind.Damage.forcedMove.Hint',
  fields: ['value', 'option'],
  option: {
    label: 'COG.Rows.Kind.Damage.forcedMove.OptionLabel',
    hint: 'COG.Rows.Kind.Damage.forcedMove.OptionHint',
    choices: CHOICES,
    default: FORCED_MOVE_KINDS.push,
    labels: { push: 'COG.Rows.Kind.Damage.forcedMove.Option.push', pull: 'COG.Rows.Kind.Damage.forcedMove.Option.pull', slide: 'COG.Rows.Kind.Damage.forcedMove.Option.slide' }
  },
  apply: {
    // acc: { moves: Record<kind, { kind, feet, label }> }
    forced(acc, row, ctx) {
      const feet = feetOf(row);
      if (!feet) return false;
      const kind = CHOICES.includes(row.option) ? row.option : FORCED_MOVE_KINDS.push;
      if ((acc.moves[kind]?.feet ?? 0) >= feet) return false;
      acc.moves[kind] = { kind, feet, label: ctx.label || '' };
    }
  },
  // A 5 ft push is the proposed level 1 (a 10 ft push is Table 26's weapon upgrade).
  appraise(row, ctx) { return appraisal((feetOf(row) / FEET_PER_PUSH_STEP) * ctx.prices.pushPer5ft, 'other'); },
  summarize(row) {
    const kind = CHOICES.includes(row.option) ? row.option : FORCED_MOVE_KINDS.push;
    return `${kind[0].toUpperCase()}${kind.slice(1)} the target ${feetOf(row)} ft`;
  }
});

const wholeFeet = (row) => {
  const n = Math.floor(Number(row?.value));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

// Cuts forced movement against the holder by `value` feet (one foot per Rank of the skill that carries it, when the row
// scales by `rank`). Read only by the damage card's forced-move line; the damage total never sees it. When two rows
// match, the largest reduction counts: the book names one source, and a second row is most likely the same reduction twice.
registerCoreKind('defenseModifiers', {
  id: 'forcedMoveResist',
  label: 'COG.Rows.Kind.Defense.forcedMoveResist.Label',
  hint: 'COG.Rows.Kind.Defense.forcedMoveResist.Hint',
  fields: ['value'],
  // Forced movement cut by F ft is a push of F ft turned back (a 5 ft push is the proposed level 1).
  appraise(row, ctx) { return pricedAs((wholeFeet(row) / FEET_PER_PUSH_STEP) * ctx.prices.pushPer5ft, 'other'); },
  scaled: { value: 'whole' },
  static: 'never',
  apply: {
    // acc: { feet, labels }; `value` is already worked out by the row's scaleBy
    forcedResist(acc, row, ctx) {
      const feet = wholeFeet(row);
      if (!feet || feet < acc.feet) return false;
      const label = ctx.label || '';
      if (feet === acc.feet) { if (label) acc.labels.push(label); return; }
      acc.feet = feet;
      acc.labels = label ? [label] : [];
    }
  },
  summarize(row) { return `Forced movement -${wholeFeet(row)} ft`; }
});
