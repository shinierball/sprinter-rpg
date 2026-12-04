/**
 * Stored-data migration for skill specialties: a confirmed change or clear of a set specialty stamped a private
 * `specialtyRuleBreak` flag that nothing read. It now stamps the `ruleBreak` flag every badge and tally reads, so a skill
 * a world marked the old way becomes a `ruleBreak` skill (an existing `ruleBreak` value wins). Registered at import
 * (`actions-specialty.mjs` imports this file).
 */
import { registerMigration } from '../../utils/migrations/registry.mjs';
import { readFlag, withoutFlags } from '../../utils/flags.mjs';
import { isRuleBreak, withRuleBreak } from '../../utils/rule-break.mjs';

const OLD_FLAG = 'specialtyRuleBreak';

registerMigration({
  id: 'specialty-rule-break',
  release: '8.5.0',
  covers: ['flag:specialtyRuleBreak'],
  documents: {
    Item(source) {
      const old = readFlag(source, OLD_FLAG);
      if (old === undefined) return source;
      const dropped = withoutFlags(source, [OLD_FLAG]);
      return old === true && !isRuleBreak(dropped) ? withRuleBreak(dropped) : dropped;
    }
  }
});
