/**
 * src/content/specs/examples/actors/costume-change.mjs
 * Unreleased set "Costume Change": the Mascot Parrot, `exampleId('ch', 'a', 2)`, a pet carrying the Wardrobe Curse
 * already pending, so the GM can Change it into the Prop Shark (a pet takes a form race as a crawler does). The
 * embedded copy has no `_id` of its own; the pack gives it one. Original text, written for this system.
 */
import '../../../../data/pet-builder.mjs'; // registers the `pet` payload delegate (pure)
import { withPendingStamp } from '../../../../utils/character/overlay-state.mjs';
import { exampleId } from '../ids.mjs';
import { SPECS as ITEMS } from '../items/costume-change.mjs';

/** A copy of the curse, stamped pending as the pack's build time leaves it (landed on Floor 1 at world time 0). */
function pendingCurse() {
  const spec = ITEMS.find((s) => s._id === exampleId('ch', 'i', 2));
  const { _id, ...rest } = structuredClone(spec);
  return withPendingStamp(rest, { landedAt: 0, landedFloor: 1 });
}

export const SPECS = Object.freeze([
  {
    type: 'pet',
    _id: exampleId('ch', 'a', 2),
    name: 'Mascot Parrot',
    img: 'icons/svg/pawprint.svg',
    size: 'small',
    creatureType: 'Beast',
    tags: ['creature.beast'],
    attitude: 'friendly',
    origin: 'earth',
    items: [pendingCurse()],
    notes: 'Repeats the last thing it heard, and has heard the clause. The GM may change it into a Prop Shark; it will not be consulted.'
  }
]);
