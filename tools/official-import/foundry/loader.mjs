/**
 * tools/official-import/foundry/loader.mjs
 * PLAN 18.5 (design D1 a). The importer's load guard. It imports nothing from the system, statically or through a file that does,
 * so it loads however the system's files moved. Once the game exists (`init`) it compares the running system's id and version
 * with the version this build was made for; only when they match does it import the importer (`importer.mjs`, whose own
 * imports name system files). On a mismatch it registers nothing (no button, no `api`, no text source) and tells the GM once.
 * Pure of the module's own files: every global it needs is passed in, so a test runs it with fakes.
 */

/** The system this importer works in, spelled here because the loader may not import the system's constants. */
const SYSTEM_ID = 'sprinter-rpg';
/** The build's placeholder, assembled so the build's replacement of the stamp line does not touch it. */
const UNSTAMPED = `@@${'BUILT_FOR'}@@`;

/** The one line a GM sees when the importer and the system are different releases. */
export const mismatchMessage = (builtFor, runs) => `This importer was built for Sprinter RPG ${builtFor}; this world runs ${runs}. Update both to the same release.`;
/** The line for a build that carries no version stamp. */
export const UNSTAMPED_MESSAGE = 'This importer was not stamped with a version when it was built. Install it again from a release of Sprinter RPG.';

/**
 * What to do with this world: `{ ok: true }` to import the body, or `{ ok: false, message }` to refuse.
 * @param {string} builtFor the stamped version
 * @param {{ id?: string, version?: string, title?: string }} system `game.system`
 */
export function checkBuiltFor(builtFor, system) {
  if (typeof builtFor !== 'string' || !builtFor || builtFor === UNSTAMPED) return { ok: false, message: UNSTAMPED_MESSAGE };
  const version = String(system?.version ?? '');
  if (system?.id === SYSTEM_ID && version === builtFor) return { ok: true };
  const runs = system?.id === SYSTEM_ID ? version || 'an unknown release' : `${system?.title || system?.id || 'another system'} ${version}`.trim();
  return { ok: false, message: mismatchMessage(builtFor, runs) };
}

/**
 * Start the guard. `game` does not exist when a module's script is evaluated, so the comparison runs in `init` (at once when the
 * game is already there). The body is imported only on a match; the GM's notice waits for `ready`, when `ui.notifications` exists.
 * @param {string} builtFor
 * @param {{ hooks: { once: Function }, getGame: () => any, importBody: () => Promise<any>, notify: (message: string) => void, warn?: (message: string) => void }} env
 * @returns {Promise<{ ok: boolean, message?: string }>} resolves when the decision is made and, on a match, the body is imported
 */
export function startLoader(builtFor, { hooks, getGame, importBody, notify, warn = () => {} }) {
  return new Promise((resolve) => {
    const decide = async () => {
      const verdict = checkBuiltFor(builtFor, getGame()?.system);
      if (verdict.ok) {
        try { await importBody(); } catch (err) { warn(`importer failed to load: ${err?.message ?? err}`); resolve({ ok: false, message: 'import failed' }); return; }
        resolve(verdict);
        return;
      }
      warn(verdict.message);
      const tell = () => { if (getGame()?.user?.isGM) notify(verdict.message); };
      if (getGame()?.ready) tell(); else hooks.once('ready', tell);
      resolve(verdict);
    };
    if (getGame()?.system) decide(); else hooks.once('init', decide);
  });
}
