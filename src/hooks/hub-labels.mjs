/**
 * src/hooks/hub-labels.mjs
 * Keeps the hub name map (`utils/hub/labels.mjs`) in step with the world's and the packs' journals (10.78 D3): rebuilt at
 * `ready`, and when a JournalEntry is created, renamed or deleted, so a `neighborhood.*` or `quest.*` tag reads as the
 * hub's name.
 */
import { refreshHubLabels } from '../documents/hub/find.mjs';

/** `updateJournalEntry` handler: only a rename can change a label. */
function onJournalEntryUpdate(journal, changes) {
  if (changes && Object.hasOwn(changes, 'name')) return refreshHubLabels();
  return undefined;
}

export function registerHubLabelHooks() {
  Hooks.once('ready', refreshHubLabels);
  Hooks.on('createJournalEntry', refreshHubLabels);
  Hooks.on('updateJournalEntry', onJournalEntryUpdate);
  Hooks.on('deleteJournalEntry', refreshHubLabels);
}
