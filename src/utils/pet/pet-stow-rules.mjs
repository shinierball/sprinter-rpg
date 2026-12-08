/**
 * Pet Stow / Release, the pure part (core book pp. 98, 232): what a stowed pet's state looks like, which gear is a pet
 * carrier, why a stow is owed a Rule Break, where a released pet is placed and which tokens a stow removes. Nothing here
 * writes (Directive 2); the engine is `documents/actor/pet-stow.mjs`.
 */
import { PET_TAGS } from '../../data/tag-vocabulary.mjs';
import { getItemAllTags } from '../../documents/active-tags.mjs';

/** `details.stow` of a pet that is not carried. */
export const PET_STOW_DEFAULT = Object.freeze({ stowed: false, carrierUuid: '', holderUuid: '', ruleBreak: false });

/** Whether the pet is carried in a pet carrier right now. */
export function isStowed(pet) {
  return pet?.system?.details?.stow?.stowed === true;
}

/** The items of a holder, in sort order, that carry the pet carrier tag (a name never makes one, Principle 2). */
export function carriersOf(holderItems) {
  const items = Array.from(holderItems?.values?.() ?? holderItems ?? []);
  return items
    .filter((item) => getItemAllTags(item).has(PET_TAGS.carrier))
    .sort((a, b) => (Number(a.sort) || 0) - (Number(b.sort) || 0));
}

/**
 * The first carrier whose uuid no other stowed pet names.
 * @param {Iterable<object>|object[]} holderItems
 * @param {Iterable<string>} [takenUuids]
 * @returns {object|null}
 */
export function freeCarrier(holderItems, takenUuids = []) {
  const taken = new Set(takenUuids);
  return carriersOf(holderItems).find((item) => !taken.has(item.uuid)) ?? null;
}

/**
 * Why stowing is owed a Rule Break, as plain sentences (none when a free carrier is at hand).
 * @param {{ petName?: string, holder: object|null, carrier: object|null, carriersHeld: number }} p
 * @returns {string[]}
 */
export function stowProblems({ petName, holder, carrier, carriersHeld }) {
  const pet = petName || 'The pet';
  if (!holder) return [`${pet} has no one to carry it.`];
  if (carrier) return [];
  const name = holder.name || 'The holder';
  if (!(carriersHeld > 0)) return [`${name} has no pet carrier, and a living creature put into the Inventory without one dies (p. 98).`];
  return [`Every pet carrier ${name} has already holds a pet.`];
}

/** The token position one holder-width to the right of the holder's token, same y. */
export function releasePoint(holderToken, gridSize) {
  return { x: (Number(holderToken?.x) || 0) + (Number(holderToken?.width) || 1) * gridSize, y: Number(holderToken?.y) || 0 };
}

/**
 * The pet's linked tokens, grouped by scene (an unlinked copy is its own synthetic actor and is left alone).
 * @param {Iterable<object>|object[]} scenes
 * @param {string} petId
 * @returns {{ scene: object, ids: string[] }[]}
 */
export function stowedPetTokens(scenes, petId) {
  const out = [];
  for (const scene of Array.from(scenes?.values?.() ?? scenes ?? [])) {
    const tokens = Array.from(scene?.tokens?.values?.() ?? scene?.tokens ?? []);
    const ids = tokens.filter((t) => t.actorId === petId && t.actorLink !== false).map((t) => t.id);
    if (ids.length) out.push({ scene, ids });
  }
  return out;
}
