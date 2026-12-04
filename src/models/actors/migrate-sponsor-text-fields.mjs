/**
 * Stored-data migration for crawlers and NPCs: the three free-text sponsor boxes (`details.sponsor1..3`) leave the actor
 * schema. A crawler's `sponsor` items are the one record of its sponsors; any text a world kept in the old boxes is
 * appended to the actor's notes under a "Sponsors:" line so nothing is lost. Registered at import (the base actor model
 * imports this file).
 */
import { registerMigration } from '../../utils/migrations/registry.mjs';

/** The removed fields, in the order their text is listed. */
const REMOVED_DETAILS = ['sponsor1', 'sponsor2', 'sponsor3'];
const ACTOR_TYPES = ['crawler', 'npc'];
const HEADING = 'Sponsors:';

registerMigration({
  id: 'sponsor-text-fields',
  release: '8.5.0',
  covers: [
    'field:Actor.crawler:details.sponsor1',
    'field:Actor.crawler:details.sponsor2',
    'field:Actor.crawler:details.sponsor3',
    'field:Actor.npc:details.sponsor1',
    'field:Actor.npc:details.sponsor2',
    'field:Actor.npc:details.sponsor3'
  ],
  documents: {
    Actor(source, ctx) {
      if (!ACTOR_TYPES.includes(ctx?.actorType)) return source;
      const details = source?.system?.details;
      if (!details || typeof details !== 'object') return source;
      const present = REMOVED_DETAILS.filter((key) => key in details);
      if (!present.length) return source;
      const kept = present.map((key) => (typeof details[key] === 'string' ? details[key].trim() : '')).filter(Boolean);
      if (kept.length) {
        const notes = typeof details.notes === 'string' ? details.notes : '';
        details.notes = [notes.trim() ? notes : '', [HEADING, ...kept].join('\n')].join('\n\n').trim();
      }
      for (const key of present) delete details[key];
      return source;
    }
  }
});
