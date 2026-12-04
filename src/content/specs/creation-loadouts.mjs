/**
 * src/content/specs/creation-loadouts.mjs
 * The book's Level 1 starter spells, unarmed packages and mana potion.
 * Entries reference bundled catalog documents by identifier or `_id` (looked up once in specs/skills.mjs, spells.mjs and
 * items.mjs); the provider registers them under the `cog` theme as the `creationLoadouts` catalog. The 18 starter
 * weapons are system data (src/data/creation-loadouts.mjs). The book's four sample kits are redacted (book-kits.mjs).
 */
import { COG_BOOK_KITS } from './book-kits.mjs';

// A spell entry carries no name: `loadoutLabel` shows the name of the catalog spell it references.
const spell = (id) => ({ id, slot: 'spell', spellIdentifier: id });

// A weaponSkill entry names the book Skill a starter weapon's Skill stands for where the book Skill's identifier is not the
// weapon's `skillIdentifier`: `importedWeaponName` shows that Skill's imported name for the weapon.
const weaponSkill = (skillIdentifier, bookSkillId) => ({ id: `weapon-skill:${skillIdentifier}`, slot: 'weaponSkill', skillIdentifier, bookSkillId });

export const COG_CREATION_LOADOUTS = Object.freeze([
  weaponSkill('herding-tools', 'dccskl0000000030'),
  spell('dccspl0000000007'),
  spell('dccspl0000000011'),
  spell('dccspl0000000013'),
  spell('dccspl0000000027'),
  spell('dccspl0000000040'),
  spell('dccspl0000000042'),
  spell('dccspl0000000049'),
  {
    id: 'pugilism', slot: 'unarmed', name: 'Pugilism', skillIdentifier: 'pugilism', effectIdentifier: 'dccskl0000000018',
    label: ''
  },
  {
    id: 'foot_soldier', slot: 'unarmed', name: 'Foot Soldier', skillIdentifier: 'foot-soldier', effectIdentifier: 'dccskl0000000021',
    label: ''
  },
  {
    id: 'dccskl0000000012', slot: 'unarmed', name: '', skillIdentifier: 'dccskl0000000012', effectIdentifier: 'dccskl0000000020',
    label: ''
  },
  {
    id: 'dccskl0000000015', slot: 'unarmed', name: '', skillIdentifier: 'dccskl0000000015', effectIdentifier: 'toss',
    label: ''
  },
  // The book's Mana Potion (core p. 217, list position 27): no name and no fallback, like a spell entry, so it is offered once an
  // import restored the item and is labelled with the imported name (`loadoutLabel`).
  { id: 'normal-mana-potion', slot: 'potion', name: '', itemRef: 'dccitm1000000027' },
  // The book's sample kits, words emptied: offered only once an import restores them (`loadoutResolves`).
  ...COG_BOOK_KITS
]);
