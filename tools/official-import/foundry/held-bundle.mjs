/**
 * tools/official-import/foundry/held-bundle.mjs
 * PLAN 18.4b (Question 6795 a). The bundle the GM read from a file in the importer window, kept in memory for this page session so the
 * text source (the system's Sourcery importer window) can use it on a plain-http server, where no sealed upload or ticket exists.
 * Only a bundle that passed the installed-modules check of `readBundleFile`, and only once the window that read it has loaded in full, is held. Nothing is written to storage, a setting, a flag or the
 * server: a reload forgets it, as does the window's Discard.
 */

let held = null;

/** Keep the bundle the window just read from a file (`null` clears). Callers pass only what `readBundleFile` accepted. */
export const holdBundle = (bundle) => { held = bundle ?? null; };

/** The held bundle, or null. */
export const heldBundle = () => held;

/** The refusals of `fetchBundle` that only mean "there is no usable ticket here"; every other problem stays a refusal. */
const NO_TICKET_PROBLEM = /^(no-ticket|fetch-failed):/;

/**
 * The text source's open: the ticket path first; the held file-read bundle only when the ticket path found no ticket or its file
 * could not be fetched. A refused path, a refusal of the installed-modules check, an unsealed file on the server or a failed unseal return as they are.
 * @param {() => Promise<{ bundle: object|null, problems?: string[] }>} openTicket
 */
export async function openTicketOrHeld(openTicket) {
  const opened = await openTicket();
  if (opened.bundle || !held || !NO_TICKET_PROBLEM.test(opened.problems?.[0] ?? '')) return opened;
  return { bundle: held, ticket: null, unsealed: false, problems: [] };
}
