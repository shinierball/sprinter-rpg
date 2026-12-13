/**
 * The seam that opens the item library (`COGItemManager`) from an item sheet in pick mode (13.2: a blueprint's output):
 * `hooks/ready.mjs` sets the function. The library reaches the item sheets, so a sheet's button cannot import it.
 */
let opener = null;

/** Set the function that opens the item library with the options given and returns its window (`hooks/ready.mjs`). Null clears it. */
export function setItemLibraryOpener(fn) {
  opener = typeof fn === 'function' ? fn : null;
}

/**
 * Open the item library; with no opener set (headless) nothing happens.
 * @param {{ activeCategory?: string, onPick?: (data: object, row: object) => unknown }} options the library's options
 * @returns {Promise<object|null>} the window, or null
 */
export async function openItemLibrary(options) {
  return opener ? opener(options) : null;
}
