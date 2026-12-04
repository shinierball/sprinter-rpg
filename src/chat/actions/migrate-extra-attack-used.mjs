/**
 * Stored-data migration: an Attack card's spent extra free Attack was marked by its own flag (`extraAttackUsed`); it is the
 * card's use record now (`cardUsed['extra-attack']`, the one every card button's use is recorded on). Registered at import
 * (`extra-attack.mjs` imports this file).
 */
import { registerMigration } from '../../utils/migrations/registry.mjs';
import { readFlag, withFlags, withoutFlags } from '../../utils/flags.mjs';
import { CARD_USED_FLAG } from '../card-use.mjs';

const OLD_FLAG = 'extraAttackUsed';
const USE_KEY = 'extra-attack';

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

registerMigration({
  id: 'extra-attack-used-onto-card-use',
  release: '8.5.0',
  covers: ['flag:extraAttackUsed'],
  documents: {
    ChatMessage(source) {
      const old = readFlag(source, OLD_FLAG);
      if (old === undefined) return source;
      const bare = withoutFlags(source, [OLD_FLAG]);
      if (old !== true) return bare;
      const uses = readFlag(source, CARD_USED_FLAG);
      const kept = isRecord(uses) ? uses : {};
      // the new key wins when both exist
      if (isRecord(kept[USE_KEY])) return bare;
      return withFlags(bare, { [CARD_USED_FLAG]: { ...kept, [USE_KEY]: { ruleBreak: false } } });
    }
  }
});
