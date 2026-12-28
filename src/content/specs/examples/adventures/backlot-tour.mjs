/**
 * src/content/specs/examples/adventures/backlot-tour.mjs
 * Unreleased set "The Backlot Tour", the Adventure (10.100c): `exampleId('bt', 'v', 1)`, the one document of the `examples-backlot` pack.
 * It holds the two scenes, the guide journal, the "The Backlot" hub and the actors the scenes' tokens name; importing it keeps every `_id`, so tokens and Notes resolve.
 */
import { exampleId } from '../ids.mjs';
import { SPECS as SCENES } from '../scenes/backlot-tour.mjs';
import { GUIDE_JOURNAL_ID, HUB_JOURNAL_ID } from '../guides/backlot-tour.mjs';

export const SPECS = Object.freeze([
  {
    type: 'adventure',
    _id: exampleId('bt', 'v', 1),
    name: 'The Backlot Tour',
    img: 'icons/svg/city.svg',
    caption: 'A lot of nine stations and a green room, with a guide.',
    description: '<p>A default scene for a new world: traps, caches, a shop, a vehicle, a zero zone, a stage, a generator and a safe room, laid out so a Game Master can try each one. Import it to get two scenes, the guide and everything they use.</p>',
    actorFolder: { _id: exampleId('bt', 'f', 1), name: 'Backlot Tour' },
    scenes: SCENES,
    journals: [GUIDE_JOURNAL_ID, HUB_JOURNAL_ID]
  }
]);
