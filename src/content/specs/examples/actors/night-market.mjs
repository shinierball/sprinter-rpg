/**
 * src/content/specs/examples/actors/night-market.mjs
 * Unreleased set "Night Market", actors: the stallkeeper `exampleId('nm', 'a', 1)`, an `npc` the neighborhood and the quest
 * both list (the neighborhood as a helper with a boon, the quest as its giver). A plain NPC, no merchant row.
 * Original text, written for this system.
 */
import { exampleId } from '../ids.mjs';

const stat = (value) => ({ value });

export const SPECS = Object.freeze([
  {
    type: 'npc',
    _id: exampleId('nm', 'a', 1),
    name: 'Marigold Tallow',
    img: 'icons/svg/mystery-man.svg',
    system: {
      abilities: { str: stat(3), dex: stat(5), con: stat(5), int: stat(7), cha: stat(8) },
      details: { level: 2, notes: 'Runs the noodle cart at the head of the first row and knows who owes whom. Smiles at every customer and writes down the ones who do not pay.' }
    }
  }
]);
