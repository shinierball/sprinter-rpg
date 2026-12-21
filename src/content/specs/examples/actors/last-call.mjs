/**
 * src/content/specs/examples/actors/last-call.mjs
 * Unreleased set "Last Call", actors: the regular `exampleId('lc', 'a', 3)`, an `npc` the neighborhood lists in its People tab
 * and a fight names as an entry group (placed Neutral). Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';

const stat = (value) => ({ value });

export const SPECS = Object.freeze([
  {
    type: 'npc',
    _id: exampleId('lc', 'a', 3),
    name: 'Dorian Tuck',
    img: 'icons/svg/mystery-man.svg',
    system: {
      abilities: { str: stat(4), dex: stat(3), con: stat(6), int: stat(5), cha: stat(6) },
      details: { level: 1, notes: 'Has sat on the same stool since before the bar was built around it. Has never been seen to order, to pay or to leave.' }
    }
  }
]);
