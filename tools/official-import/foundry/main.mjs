/**
 * tools/official-import/foundry/main.mjs
 * PLAN 18.5 (design D1 a). The importer's entry script: a load guard and nothing else. It imports no file of the system; the
 * importer itself (`importer.mjs`: window, sidebar button, `api`, text source) is imported only when the running system is the
 * release this build was made for (see `loader.mjs`).
 */
import { BUILT_FOR } from './built-for.mjs';
import { startLoader } from './loader.mjs';

startLoader(BUILT_FOR, {
  hooks: Hooks,
  getGame: () => globalThis.game,
  importBody: () => import('./importer.mjs'),
  notify: (message) => ui.notifications?.warn(message, { permanent: true }),
  warn: (message) => console.error(`sprinter-official-import | ${message}`),
});
