/**
 * Stored-data migration for pets: the free-text "Special Trait / Attack" (`details.special`) and the two attack lines no
 * sheet ever offered (`details.attack1`, `details.attack2`) leave the pet schema. The role and Special Ability pickers are
 * the one structured control; any text a world kept in the old fields is appended to the pet's notes so nothing is lost.
 * Registered at import (the pet model imports this file).
 */
import { registerMigration } from '../../utils/migrations/registry.mjs';

/** The removed fields, in the order their text is appended to the notes. */
const REMOVED_DETAILS = ['special', 'attack1', 'attack2'];

registerMigration({
  id: 'pet-special-to-notes',
  release: '8.5.0',
  covers: ['field:Actor.pet:details.special', 'field:Actor.pet:details.attack1', 'field:Actor.pet:details.attack2'],
  documents: {
    Actor(source, ctx) {
      if (ctx?.actorType !== 'pet') return source;
      const details = source?.system?.details;
      if (!details || typeof details !== 'object') return source;
      const present = REMOVED_DETAILS.filter((key) => key in details);
      if (!present.length) return source;
      const kept = present.map((key) => (typeof details[key] === 'string' ? details[key].trim() : '')).filter(Boolean);
      if (kept.length) {
        const notes = typeof details.notes === 'string' ? details.notes : '';
        details.notes = [notes.trim() ? notes : '', ...kept].join('\n\n').trim();
      }
      for (const key of present) delete details[key];
      return source;
    }
  }
});
