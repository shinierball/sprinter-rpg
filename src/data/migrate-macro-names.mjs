/**
 * Stored-data migration: the six macros the system makes in a world are named by their window's title.
 * A world macro is renamed only when it carries a shipped `macroKey` flag AND still has that
 * key's old name: a macro the GM renamed, or one of the GM's own without the flag, keeps its name. Names are frozen here:
 * a later rename is a later migration. Registered at import (`macros.mjs` imports this file).
 */
import { registerMigration } from '../utils/migrations/registry.mjs';
import { macroKeyOf } from './macro-key.mjs';

const RENAMES = Object.freeze({
  'crawler-creator': Object.freeze({ from: 'Character Creator', to: 'Crawler Induction Terminal' }),
  'combat-metrics': Object.freeze({ from: 'Open Combat Metrics', to: 'Combat Metrics' }),
  'session-manager': Object.freeze({ from: 'Party Progression and Session Hub', to: 'Session Manager' }),
  'grind-hub': Object.freeze({ from: 'Start Party Grinding & Downtime', to: 'Grind Manager' }),
  'class-creator': Object.freeze({ from: 'Class Creator Studio', to: 'Class Studio' }),
  'race-creator': Object.freeze({ from: 'Race Creator Studio', to: 'Race Studio' })
});

registerMigration({
  id: 'macro-names',
  release: '8.10.0',
  covers: [],
  documents: {
    Macro(source) {
      const key = macroKeyOf(source);
      const rename = typeof key === 'string' && Object.hasOwn(RENAMES, key) ? RENAMES[key] : null;
      if (rename && source.name === rename.from) source.name = rename.to;
      return source;
    }
  }
});
