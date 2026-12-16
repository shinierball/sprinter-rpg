/**
 * src/utils/hub/enrich.mjs
 * Foundry's enrichment of one stored HTML field of a hub page (`summary`, `pitch`, a `note`, a clue `text`): it cleans the
 * markup and resolves links. Shared by the page sheet and the Neighborhoods & Quests window.
 */

/**
 * Callers pass only values of fields `HubPageModel` declares as `HTMLField` (rail 14 lists this function in
 * `HTML_FIELD_ENRICHERS`, `scripts/lib/html-escaping.mjs`).
 * @param {string} html a stored HTML field
 * @param {object} document the hub page the links are relative to; its owners see secrets
 * @returns {Promise<string>}
 */
export function enrichHubHtml(html, document) {
  return globalThis.foundry.applications.ux.TextEditor.implementation.enrichHTML(html, { relativeTo: document, secrets: document?.isOwner });
}
