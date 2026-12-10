/**
 * The seam that opens the Gear Sets window from an item sheet: `hooks/ready.mjs` sets the function. The window reaches the
 * buff library, which reaches the item sheets, so the sheet's button cannot import the window.
 */
let opener = null;

/** Set the function that opens the Gear Sets window (`hooks/ready.mjs`). Null clears it. */
export function setGearSetsOpener(fn) {
  opener = typeof fn === 'function' ? fn : null;
}

/** Open the Gear Sets window; with no opener set (headless) nothing happens. */
export async function openGearSetsWindow() {
  if (opener) await opener();
}
