/**
 * The two buttons of the Backlot offer card: both open Foundry's own Adventure importer, which is the GM's confirm step;
 * "Import and start here" also asks for the Backlot to become the active scene in place of the untouched Earth: Surface.
 */
import { openBacklotImporter } from '../../documents/world/backlot-offer.mjs';
import { localiseKey } from '../../utils/lang-text.mjs';

async function open(startHere) {
  if (!globalThis.game?.user?.isGM) {
    globalThis.ui?.notifications?.warn?.(localiseKey('COG.BacklotOffer.GmOnly'));
    return;
  }
  await openBacklotImporter({ startHere });
}

/** "Import". */
export const handleBacklotImport = () => open(false);

/** "Import and start here". */
export const handleBacklotImportHere = () => open(true);
