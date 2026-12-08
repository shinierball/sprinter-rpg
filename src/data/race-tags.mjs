/**
 * The tag a Mob or NPC of a race carries, for a row that reads "this race" (the Friendship Bracelet's reaction, core p. 217).
 * One resolver for the Floor Simulator's bracelet and for a bracelet's race pick (`item-picks.mjs`).
 */
import { identityTag } from './tag-vocabulary.mjs';
import { COGRaceClassApplier } from './race-class-applier.mjs';

/**
 * The bracelet's race word (the d10 on p. 217; a singular noun too) to the `creature.*` tag Mobs and NPCs carry. A race
 * the word table leaves out is an installed race, so it falls through to its identity tag.
 */
const BRACELET_RACE_TAGS = Object.freeze({
  dwarven: 'creature.dwarf', dwarf: 'creature.dwarf', elven: 'creature.elf', elf: 'creature.elf',
  fairy: 'creature.fairy', orc: 'creature.orc'
});

/**
 * The tag an NPC or Mob of a race carries: the book's word maps to its `creature.*` tag; any other race that is installed
 * is the identity tag its race item gives the actor (`id.race.<identifier>`); else ''.
 * @param {string} race a race word, identifier or id (lower case for a word)
 * @returns {string}
 */
export function raceTagFor(race) {
  if (Object.hasOwn(BRACELET_RACE_TAGS, race)) return BRACELET_RACE_TAGS[race];
  const def = COGRaceClassApplier.findRace(race);
  return def ? identityTag('race', def.system?.identifier ?? race) : '';
}

const IDENTITY_RACE_PREFIX = identityTag('race', 'x').slice(0, -1);
const CREATURE_PREFIX = 'creature.';

/**
 * The name of the race a row's condition reads (`subject.id.race.<id>` or a bracelet word's `subject.creature.<word>`):
 * an installed race's own name, else the word capitalised. '' for a condition that names no race (the caller keeps its label).
 * @param {{ all?: string[], any?: string[] }|null|undefined} condition
 * @returns {string}
 */
export function raceNameForCondition(condition) {
  for (const raw of [...(condition?.all ?? []), ...(condition?.any ?? [])]) {
    const tag = String(raw ?? '').replace(/^subject\./, '');
    if (tag.startsWith(IDENTITY_RACE_PREFIX)) {
      const found = COGRaceClassApplier.findRace(tag.slice(IDENTITY_RACE_PREFIX.length));
      if (found?.name) return found.name;
    } else if (tag.startsWith(CREATURE_PREFIX)) {
      const word = tag.slice(CREATURE_PREFIX.length);
      const found = COGRaceClassApplier.findRace(word);
      if (found?.name) return found.name;
      if (word) return word.charAt(0).toUpperCase() + word.slice(1);
    }
  }
  return '';
}

/**
 * The display name of a race given as a word, identifier or id (a pick table's value): the installed race's name, else the
 * value capitalised, as `raceNameForCondition` names a bare word (so the options, the roll card and the lapse confirm agree).
 * @param {string} race
 * @returns {string}
 */
export function raceDisplayName(race) {
  const value = String(race ?? '').trim();
  return COGRaceClassApplier.findRace(value)?.name || value.charAt(0).toUpperCase() + value.slice(1);
}
