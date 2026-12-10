/**
 * src/apps/workbench/kinds/achievement.mjs
 * The achievement's side of its Workbench kind: the strip's tier select (the sheet's own input over the draft) and "how it is earned"
 * (a textarea writing the description, as the retired setup page converted it). Everything else of the sheet (category, floor, quote, reward
 * prose) stays in Advanced.
 */
import { SYSTEM_PATH } from '../../../constants.mjs';
import { paragraphsHtml } from '../../../sourcery/text.mjs';
import { registerWorkbenchControls } from '../kinds.mjs';

/**
 * The "how it is earned" box: editable while the description is empty or is what this window wrote from it; any other description (a
 * start from a written one, a hand-back from Advanced) is edited in Advanced, so the box never overwrites rich text.
 * @param {string} description the draft's description (HTML)
 * @param {string} written what the box last wrote, as typed
 * @returns {{ editable: boolean, text: string }}
 */
function earnedByView(description, written) {
  const html = String(description ?? '');
  return { editable: html === '' || html === paragraphsHtml(written), text: written };
}

registerWorkbenchControls('achievement', {
  partials: [`${SYSTEM_PATH}/templates/items/parts/workbench-achievement-control.hbs`],
  /** The sheet's context already holds `achievementTierOptions` (`prepareItemContext`); the box's view is added. */
  context(context, host, app) {
    context.earnedBy = earnedByView(host.system?.description, String(app.kindState.earnedBy ?? ''));
  },
  actions: {
    /** The box changed: the description is the typed paragraphs. */
    async setEarnedBy(app, event, target) {
      const text = String(target.value ?? '');
      app.kindState.earnedBy = text;
      await app.host.update({ 'system.description': paragraphsHtml(text) });
    }
  }
});
