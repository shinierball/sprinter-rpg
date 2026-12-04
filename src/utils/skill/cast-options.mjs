/**
 * A spell's cast options (12.19, core pp. 205, 208, 212): a reached Rank break can offer the caster a choice at the cast,
 * a different Mana cost for a damage change (Magic Missile's 3, 4 or 6 Mana) or a debuff instead of the damage (Shock
 * Treatment's Stun). The options live in a tier's `castOptions` list (`resolveReachedRankBreaks` unions the reached ones);
 * the chosen id rides the cast card to the attack and damage rolls as the cast Rank does (`data-cast-option`).
 */
import { escapeAttr } from '../escape-attr.mjs';
import { firstScalar } from '../first-scalar.mjs';
import { askOptions, confirmRuleBreak } from '../rule-break.mjs';
import { resolveReachedRankBreaks } from './rank-breaks.mjs';
import { castRankOf } from './rank-source.mjs';
import { castOptionLabel, castOptionText } from './cast-option-label.mjs';

/** The id an option or a button names: trimmed text, '' when it is none. */
const idOf = (raw) => {
  const id = firstScalar(raw, '');
  return typeof id === 'string' || typeof id === 'number' ? String(id).trim() : '';
};

/**
 * The options a cast at `rank` is offered: those of every reached break, a later break's entry with the same id winning.
 * A free cast (a scroll, a gear-granted spell, an item effect) is not offered an option that has a Mana cost: its trade
 * is Mana (Question 3705 a).
 * @param {object} spell a spell item
 * @param {number} rank the cast Rank
 * @param {{ freeCast?: boolean }} [flags]
 * @returns {object[]}
 */
export function castOptionsOffered(spell, rank, { freeCast = false } = {}) {
  const reached = resolveReachedRankBreaks(spell, rank).castOptions;
  return freeCast ? reached.filter((o) => o.manaCost == null) : reached;
}

/**
 * The option a cast names (`opts.castOption`, an id; '' or none = a standard cast), with whether the cast's Rank reaches
 * its break. An id no break of the spell lists reads as none.
 * @param {object} spell
 * @param {{ castOption?: string, castRank?: number|string }} [opts]
 * @returns {{ option: object, reached: boolean }|null}
 */
export function castOptionOf(spell, opts = {}) {
  const id = idOf(opts?.castOption);
  if (!id) return null;
  const rank = castRankOf(spell, opts);
  const reached = resolveReachedRankBreaks(spell, rank).castOptions.find((o) => o.id === id);
  if (reached) return { option: reached, reached: true };
  // Not reached: look through every break (the highest listing the id wins, as for a reached one)
  const tiers = Object.values(spell?.system?.rankBreaks ?? {})
    .filter((tier) => tier && typeof tier === 'object' && Array.isArray(tier.castOptions))
    .sort((a, b) => (Number(a.rank) || 0) - (Number(b.rank) || 0));
  let found = null;
  for (const tier of tiers) {
    const entry = tier.castOptions.find((o) => idOf(o?.id) === id);
    if (entry) found = { ...entry, id, rank: Math.floor(Number(tier.rank)) || 0 };
  }
  return found ? { option: found, reached: false } : null;
}

/**
 * Ask which option to cast with: one button per offered option and a "Standard cast" (the pattern of `chooseOneDebuff`).
 * @param {object} spell
 * @param {object[]} offered the options `castOptionsOffered` listed
 * @param {{ labelOf?: (ref: string) => string }} [ctx] names a debuff reference
 * @returns {Promise<string|null>} the chosen id, '' for the standard cast, or null when the dialog was closed (cancel the cast)
 */
export async function askCastOption(spell, offered, { labelOf } = {}) {
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  if (typeof DialogV2?.wait !== 'function') return '';
  const picked = await DialogV2.wait({
    window: { title: castOptionText('COG.CastOption.Title', { spell: spell?.name ?? '' }) },
    content: '',
    buttons: [
      { action: 'standard', label: castOptionText('COG.CastOption.Standard'), default: true },
      ...offered.map((o, i) => ({ action: `option${i}`, label: castOptionLabel(o, labelOf) }))
    ],
    rejectClose: false
  });
  if (picked === 'standard') return '';
  const match = typeof picked === 'string' ? /^option(\d+)$/.exec(picked) : null;
  return match && offered[Number(match[1])] ? offered[Number(match[1])].id : null;
}

/**
 * The Rule Break a macro's option needs when the cast's Rank has not reached its break (Directive 2).
 * @param {object} spell
 * @param {{ option: object, reached: boolean }} found `castOptionOf`'s result
 * @param {object} [opts] the cast's options (`ruleBreak`, `interactive`)
 * @param {{ labelOf?: (ref: string) => string }} [ctx]
 * @returns {Promise<{ confirmed: boolean, ruleBreak: boolean }>} reached: confirmed with no Rule Break
 */
export async function confirmCastOptionRank(spell, found, opts = {}, { labelOf } = {}) {
  if (found.reached) return { confirmed: true, ruleBreak: false };
  const res = await confirmRuleBreak({
    title: 'Cast Option',
    message: castOptionText('COG.CastOption.NeedsRank', {
      label: castOptionLabel(found.option, labelOf), rank: found.option.rank ?? '', spell: spell?.name ?? '', current: castRankOf(spell, opts)
    }),
    options: askOptions(opts)
  });
  return { confirmed: res.confirmed, ruleBreak: res.confirmed };
}

/** The `data-cast-option` attribute (with its leading space) a card's follow-up button carries; '' for a standard cast. */
export function castOptionDataAttr(opts = {}) {
  const id = idOf(opts?.castOption);
  return id ? ` data-cast-option="${escapeAttr(id)}"` : '';
}

/** The option a card button names, as a cast option: `{ castOption }` from its `data-cast-option`, or `{}`. */
export function castOptionFromButton(button) {
  const id = idOf(button?.dataset?.castOption);
  return id ? { castOption: id } : {};
}
