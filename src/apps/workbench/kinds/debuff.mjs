/**
 * src/apps/workbench/kinds/debuff.mjs
 * The debuff's side of its Workbench kind: the strip (how bad, how long, and the condition it lands as) and the lists its parts
 * read (its parts take the world's debuffs from the window's base catalogs, and the two select lists from `blank-options.mjs`). The rest of the sheet's timing, the Skill-free escape settings and the suppresses editors stay in Advanced.
 *
 * The condition readout is what Create will store: `condition.<slug>` of the typed name, else the suggested one (the identifier
 * `buildPayload` fills in). Because the identifier is filled in only then, the check's `debuff.no-condition` fires on every draft;
 * while a name gives a slug the glue drops that one finding from the notes (10.60 section 5; it writes nothing to the draft).
 */
import { SYSTEM_PATH } from '../../../constants.mjs';
import { conditionTagId, slugifyIdentifier } from '../../../utils/identifier.mjs';
import { registerWorkbenchControls } from '../kinds.mjs';
import { durationTextHooks } from './duration-text.mjs';

/** The finding the readout answers. */
const NO_CONDITION = 'debuff.no-condition';

/**
 * The condition the draft lands as: the identifier it has (carried back from Advanced), else the slug of its typed or suggested name.
 * @param {object} host the draft
 * @param {string} suggestion the suggested name
 * @returns {string} `condition.<slug>`, or '' when nothing gives a slug
 */
function conditionOf(host, suggestion) {
  const stored = conditionTagId(host.system?.identifier);
  return stored || conditionTagId(slugifyIdentifier(host.name.trim() || suggestion));
}

registerWorkbenchControls('debuff', {
  ...durationTextHooks(),
  partials: [`${SYSTEM_PATH}/templates/items/parts/workbench-debuff-control.hbs`],
  /** The sheet's context already holds `severityOptions` and `durationEditor`; the readout and the notes are added. */
  context(context, host) {
    const condition = conditionOf(host, context.suggestedName);
    context.conditionReadout = condition;
    if (condition && Array.isArray(context.findings)) {
      context.findings = context.findings.filter((finding) => finding.code !== NO_CONDITION);
      context.hasFindings = context.findings.length > 0;
    }
  }
});
