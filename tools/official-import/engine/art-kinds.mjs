/**
 * tools/official-import/engine/art-kinds.mjs
 * PLAN 17.22 (art design D2). The kinds of our documents that can carry art, in a file of their own so that
 * `match.mjs` (the recipe reader) and `art.mjs` (the plan) both import it and neither imports the other.
 */

/** Each matched kind that can carry art: the canon pack of ours it lives in, and whether it is an Actor (a token texture too). */
export const ART_KINDS = Object.freeze({
  mob: { pack: 'mobs', actor: true },
  pregen: { pack: 'characters', actor: true },
  gear: { pack: 'items', actor: false },
  skill: { pack: 'skills', actor: false },
  spell: { pack: 'spells', actor: false },
  race: { pack: 'races', actor: false },
  class: { pack: 'classes', actor: false },
  condition: { pack: 'buffs', actor: false },
  achievement: { pack: 'achievements', actor: false },
});
