/**
 * A size (an area's or aura's radius, a Range) that adds a Stat of the one who holds the item (core p. 57): a short name
 * ("Int") is the Stat's Mod, a full name ("Intelligence") is its score. `{ stat, form }` is the stored shape; `stat: ''`
 * (the default) adds nothing. The feet are read where the holder is known: `resolveReachedRankBreaks` for the Rank
 * breaks' sizes and `resolveAreaGeometry` / `auraRadius` for the base radius, so every reader agrees.
 */
import { STAT_KEYS, ABILITIES } from '../ui/field-options.mjs';

/** The two ways a Stat counts: its Mod or its score. */
export const STAT_SIZE_FORMS = Object.freeze({ MOD: 'mod', SCORE: 'score' });

/**
 * The `{ stat, form }` schema field. `stat` is a Stat key or '' (adds nothing); `form` is 'mod' or 'score'.
 * @param {object} fields foundry.data.fields
 */
export function statSizeField(fields) {
  return new fields.SchemaField({
    stat: new fields.StringField({ initial: '', blank: true, choices: ['', ...STAT_KEYS] }),
    form: new fields.StringField({ initial: STAT_SIZE_FORMS.MOD, choices: Object.values(STAT_SIZE_FORMS) })
  });
}

/** @param {*} plus a stored `{ stat, form }` @returns {{ stat: string, form: string }|null} null when it names no Stat */
function normalized(plus) {
  const stat = String(plus?.stat ?? '').trim().toLowerCase();
  if (!STAT_KEYS.includes(stat)) return null;
  return { stat, form: plus?.form === STAT_SIZE_FORMS.SCORE ? STAT_SIZE_FORMS.SCORE : STAT_SIZE_FORMS.MOD };
}

/**
 * The feet a `{ stat, form }` adds for a holder: the Stat's Mod or score. 0 with no Stat named or no holder.
 * @param {object|null} actor the holder (reads `system.abilities[stat].mod` / `.value`)
 * @param {*} plus a stored `{ stat, form }`
 * @returns {number}
 */
export function statSizeFeet(actor, plus) {
  const n = normalized(plus);
  if (!n || !actor) return 0;
  const ability = actor.system?.abilities?.[n.stat];
  return Number(n.form === STAT_SIZE_FORMS.SCORE ? ability?.value : ability?.mod) || 0;
}

/** Whether a stored `{ stat, form }` names a Stat. */
export function hasStatSize(plus) {
  return normalized(plus) !== null;
}

/**
 * How the size reads in text: "Int" for a Mod, "Intelligence" for a score.
 * @param {*} plus
 * @returns {string} '' when no Stat is named
 */
export function statSizeLabel(plus) {
  const n = normalized(plus);
  if (!n) return '';
  return n.form === STAT_SIZE_FORMS.SCORE ? ABILITIES[n.stat] : n.stat[0].toUpperCase() + n.stat.slice(1);
}

/**
 * The actor holding an item, for a Stat read: the explicit `owner`, else the item's actor, else the actor behind a bare
 * `system` (through its item). Null for a world item.
 * @param {object} itemOrSystem
 * @param {object|null} [owner]
 * @returns {object|null}
 */
export function statSizeHolder(itemOrSystem, owner = null) {
  if (owner) return owner;
  const near = itemOrSystem?.actor ?? itemOrSystem?.parent;
  if (near?.system?.abilities) return near;
  const far = near?.actor ?? near?.parent;
  return far?.system?.abilities ? far : null;
}
