/**
 * tools/official-import/foundry/journals-part.mjs
 * PLAN 17.10 (design D11). The "Journals" part of the importer window: preview (what each of the seven
 * entries would become, links and pictures counted), write, report. Its own file and template partial; importer-app.mjs
 * registers the actions, spreads the context and includes the partial. GM only. Nothing is written until the GM presses Write.
 */
import { IMPORTER_MODULE_ID } from '../engine/ids.mjs';
import { buildLinkTargets, journalPathsToCheck, journalSummary, planOfficialJournals, writeOfficialJournals } from '../engine/journals.mjs';
import { missingArtPaths } from './scenes-io.mjs';
import { loadExistence, loadJournalWorld, officialJournalsIO } from './journals-io.mjs';

export const JOURNALS_TEMPLATE = `modules/${IMPORTER_MODULE_ID}/foundry/templates/journals.hbs`;

/** Register the partial the window includes (idempotent). */
export const loadJournalPartial = () => globalThis.foundry.applications.handlebars.loadTemplates([JOURNALS_TEMPLATE]);

/** The plan against the world as it is now. `missing`: the picture paths the server did not serve. */
async function planNow(app, loadMatches, missing) {
  const [{ entries: matches, problems }, unmatched] = await Promise.all([loadMatches('journals'), loadMatches('unmatched')]);
  app.problems.push(...problems);
  const args = { matches, bundle: app.bundle, documentMatches: app.documentMatches, unmatched: unmatched.entries, sceneMatches: app.sceneMatches, missing, clean: (html) => globalThis.foundry.utils.cleanHTML(html) };
  const exists = await loadExistence(buildLinkTargets(args).values());
  return planOfficialJournals({ ...args, world: await loadJournalWorld(), exists });
}

/** The plan against the world as it is now, with the picture paths the server did not serve checked first. */
async function planChecked(app, loadMatches) {
  const first = await planNow(app, loadMatches, new Set());
  const missing = await missingArtPaths(journalPathsToCheck(first));
  return { plan: await planNow(app, loadMatches, missing), missing };
}

/** The Import press's journals step (17.23): plan against the world now, write, keep the rows and the report for the window. Throws on a read failure. */
export async function writeJournalsNow(app, loadMatches) {
  const { plan, missing } = await planChecked(app, loadMatches);
  const done = await writeOfficialJournals(plan, officialJournalsIO());
  app.journals = { plan: done.rows, missing, report: { written: done.written, failed: done.failed, adopted: done.adopted } };
  return done;
}

/** The actions of the part, given the window's recipe reader: only the read-only preview; the write is part of "Import". */
export function journalActions(loadMatches) {
  return {
    async previewJournals() {
      if (!this.bundle) return;
      this.journals = { plan: null, missing: new Set(), report: null };
      this.problems = [];
      try {
        this.journals = { ...(await planChecked(this, loadMatches)), report: null };
      } catch (err) {
        console.error(err);
        this.problems.push(`journals preview failed: ${err?.message ?? err}`);
      }
      return this.render();
    },
  };
}

/** The part's share of the window's render context. */
export function journalContext(app) {
  return { journals: app.journals?.plan ? journalSummary(app.journals.plan) : null, journalReport: app.journals?.report ?? null };
}
