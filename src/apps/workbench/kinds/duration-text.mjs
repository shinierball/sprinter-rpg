/**
 * src/apps/workbench/kinds/duration-text.mjs
 * The buff and debuff kinds' shared sync of the human Duration text (`system.duration`) with the structured How long
 * (`system.durationConfig`), so a bench buff set to 10 minutes reads "10 minutes", never the schema's "1 Hour" beside it.
 * The bench writes the text only while it is a draft: the later edit of the text on the Advanced sheet is the author's.
 */
import { durationConfigText } from '../../../utils/time/durations.mjs';

/**
 * The write that sets the Duration text to the length of `durationConfig`, or null when there is nothing to write: a length
 * with no text (`instant`) leaves the note as it is, and an unchanged text is not written again.
 * @param {object} system the draft's `system`
 * @returns {object|null} `{ 'system.duration': text }` for `host.update`
 */
function textWrite(system) {
  const text = durationConfigText(system?.durationConfig);
  return text && text !== system?.duration ? { 'system.duration': text } : null;
}

/**
 * The controls hooks of the two kinds. `onDraftChange` follows a change of How long; `beforeCreate` covers a How long left as
 * the kind's seed, but only while the text is still the schema's initial (or blank): an edit made on Advanced stays.
 * @returns {{ onDraftChange: Function, beforeCreate: Function }}
 */
export function durationTextHooks() {
  return {
    /** A change of How long (the config's text differs from what it was) writes the new text. */
    async onDraftChange(app, before) {
      if (durationConfigText(before?.durationConfig) === durationConfigText(app.host.system?.durationConfig)) return false;
      const write = textWrite(app.host.system);
      if (!write) return false;
      await app.host.update(write);
      return true;
    },
    /** Create with the text still the schema's own initial writes the How long's text. */
    async beforeCreate(app) {
      const initial = app.host.document.system.constructor.schema?.fields?.duration?.initial;
      const current = String(app.host.system?.duration ?? '').trim();
      if (current && current !== initial) return;
      const write = textWrite(app.host.system);
      if (write) await app.host.update(write);
    }
  };
}
